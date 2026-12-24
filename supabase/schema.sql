-- ============================================================
-- aCloud MSS Banking — Supabase Free Schema (Idempotent SQL)
-- Cách dùng: Dán toàn bộ file này vào Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

create extension if not exists pgcrypto;

-- 1. TABLES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  account_number text not null unique,
  balance bigint not null default 100000 check (balance >= 0),
  avatar_color text not null default '#6366f1',
  title_badge text not null default 'Tân binh Đám Mây',
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  tx_code text not null unique,
  type text not null check (type in ('WELCOME', 'TRANSFER', 'CASH_WITHDRAW', 'CASH_DEPOSIT', 'FAUCET_TOPUP')),
  from_user_id uuid references public.profiles(id) on delete set null,
  to_user_id uuid references public.profiles(id) on delete set null,
  amount bigint not null check (amount > 0),
  message text not null default '',
  email_sent_to text,
  webhook_status text,
  created_at timestamptz not null default now()
);

create table if not exists public.banknotes (
  id bigint generated always as identity primary key,
  serial text not null unique,
  amount bigint not null check (amount > 0),
  issuer_user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'UNREDEEMED' check (status in ('UNREDEEMED', 'REDEEMED')),
  redeemed_by_user_id uuid references public.profiles(id) on delete set null,
  issued_at timestamptz not null default now(),
  redeemed_at timestamptz,
  signature text not null,
  image_sha256 text
);

create table if not exists public.captchas (
  id uuid primary key default gen_random_uuid(),
  answer_hash text not null,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.webhook_logs (
  id bigint generated always as identity primary key,
  tx_code text not null,
  to_email text not null,
  status_code int,
  success boolean not null default false,
  response_body text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_tx_from_user on public.transactions(from_user_id);
create index if not exists idx_tx_to_user on public.transactions(to_user_id);
create index if not exists idx_tx_created_at on public.transactions(created_at desc);
create index if not exists idx_banknotes_issuer on public.banknotes(issuer_user_id);
create index if not exists idx_banknotes_redeemer on public.banknotes(redeemed_by_user_id);
create index if not exists idx_webhook_logs_created_at on public.webhook_logs(created_at desc);

-- 2. ENABLE RLS
alter table public.profiles enable row level security;
alter table public.transactions enable row level security;
alter table public.banknotes enable row level security;
alter table public.captchas enable row level security;
alter table public.app_settings enable row level security;
alter table public.webhook_logs enable row level security;

-- Drop old policies if re-running script
drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_update_own_display_name" on public.profiles;
drop policy if exists "transactions_select_own" on public.transactions;
drop policy if exists "banknotes_select_own" on public.banknotes;
drop policy if exists "app_settings_select_auth" on public.app_settings;
drop policy if exists "app_settings_insert_auth" on public.app_settings;
drop policy if exists "app_settings_update_auth" on public.app_settings;
drop policy if exists "webhook_logs_select_auth" on public.webhook_logs;
drop policy if exists "webhook_logs_insert_auth" on public.webhook_logs;

-- Policies
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles_update_own_display_name"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Prevent authenticated users from directly changing their balance/account_number via REST API
revoke update on public.profiles from authenticated;
grant update (display_name, avatar_color, title_badge) on public.profiles to authenticated;

create policy "transactions_select_own"
  on public.transactions for select
  to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

create policy "banknotes_select_own"
  on public.banknotes for select
  to authenticated
  using (issuer_user_id = (select auth.uid()) or redeemed_by_user_id = (select auth.uid()));

create policy "app_settings_select_auth"
  on public.app_settings for select
  to authenticated
  using (true);

create policy "app_settings_insert_auth"
  on public.app_settings for insert
  to authenticated
  with check (true);

create policy "app_settings_update_auth"
  on public.app_settings for update
  to authenticated
  using (true)
  with check (true);

create policy "webhook_logs_select_auth"
  on public.webhook_logs for select
  to authenticated
  using (true);

create policy "webhook_logs_insert_auth"
  on public.webhook_logs for insert
  to authenticated
  with check (true);

-- Note: public.captchas has NO policies -> direct REST access denied, RPC-only.

-- 3. HELPER FUNCTIONS
create or replace function public.generate_account_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_acc text;
  v_try int := 0;
begin
  loop
    v_try := v_try + 1;
    v_acc := '8888-' ||
      lpad((1000 + floor(random() * 9000))::int::text, 4, '0') || '-' ||
      lpad((1000 + floor(random() * 9000))::int::text, 4, '0');
    exit when not exists (select 1 from public.profiles where account_number = v_acc);
    if v_try > 50 then
      v_acc := '8888-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4) || '-' ||
               substr(replace(gen_random_uuid()::text, '-', ''), 5, 4);
      exit;
    end if;
  end loop;
  return v_acc;
end;
$$;

create or replace function public.generate_tx_code(p_prefix text default 'TX')
returns text
language sql
set search_path = public
as $$
  select 'MSS-' || upper(coalesce(p_prefix, 'TX')) || '-' ||
         upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;

-- 4. AUTO-CREATE PROFILE + 100,000 aCloud Credits WELCOME BONUS ON SIGNUP
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_account text;
  v_colors text[] := array['#6366f1','#06b6d4','#10b981','#f59e0b','#ec4899','#8b5cf6','#14b8a6','#f97316'];
  v_badges text[] := array['Tân binh Đám Mây','Thánh săn Trà Sữa','Dev Không Có Bug','Triệu phú aCloud','Chiến thần Deadline','Nhà đầu tư Vui Vẻ'];
  v_idx int;
  v_color text;
  v_badge text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    split_part(new.email, '@', 1)
  );
  v_account := public.generate_account_number();
  v_idx := (abs(hashtext(new.email)) % array_length(v_colors, 1)) + 1;
  v_color := v_colors[v_idx];
  v_idx := (abs(hashtext(new.email)) % array_length(v_badges, 1)) + 1;
  v_badge := v_badges[v_idx];

  insert into public.profiles (id, email, display_name, account_number, balance, avatar_color, title_badge)
  values (new.id, lower(new.email), v_display_name, v_account, 100000, v_color, v_badge)
  on conflict (id) do nothing;

  insert into public.transactions (tx_code, type, from_user_id, to_user_id, amount, message)
  values (
    public.generate_tx_code('WELCOME'),
    'WELCOME',
    null,
    new.id,
    100000,
    'Quà khởi nghiệp từ aCloud MSS Banking — Chúc bạn tiêu xài vui vẻ trên mây! 🎉'
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5. ATOMIC RPC FUNCTIONS (No service_role key required!)

-- 5.1 Create CAPTCHA
create or replace function public.create_captcha(
  p_answer_hash text,
  p_ttl_seconds int default 300
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Bạn chưa đăng nhập!';
  end if;

  -- Clean up expired/used captchas
  delete from public.captchas where expires_at < now() - interval '1 minute' or used = true;

  insert into public.captchas (answer_hash, expires_at, used)
  values (p_answer_hash, now() + make_interval(secs => greatest(60, least(p_ttl_seconds, 900))), false)
  returning id into v_id;

  return v_id;
end;
$$;

-- 5.2 Verify & Consume CAPTCHA (single-use)
create or replace function public.verify_and_consume_captcha(
  p_id uuid,
  p_answer_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.captchas%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'Bạn chưa đăng nhập!');
  end if;

  select * into v_row
  from public.captchas
  where id = p_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Mã CAPTCHA không tồn tại hoặc đã hết hạn. Hãy tải mã mới!');
  end if;

  if v_row.used then
    return jsonb_build_object('ok', false, 'error', 'Mã CAPTCHA này đã được dùng rồi. Bấm làm mới để lấy mã khác nhé!');
  end if;

  if v_row.expires_at < now() then
    update public.captchas set used = true where id = p_id;
    return jsonb_build_object('ok', false, 'error', 'CAPTCHA hết hạn rồi (quá 5 phút). Nhanh tay hơn chút nha!');
  end if;

  -- Mark used on attempt to prevent brute force
  update public.captchas set used = true where id = p_id;

  if v_row.answer_hash <> p_answer_hash then
    return jsonb_build_object('ok', false, 'error', 'Sai CAPTCHA rồi! Đã đổi mã mới, bạn thử lại cẩn thận hơn nhé 😅');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

-- 5.3 Transfer Credits (atomic FOR UPDATE lock)
create or replace function public.transfer_credits(
  p_to_account text,
  p_amount bigint,
  p_message text default '',
  p_email_sent_to text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sender public.profiles%rowtype;
  v_recipient public.profiles%rowtype;
  v_norm_account text;
  v_tx_code text;
  v_now timestamptz := now();
  v_new_balance bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Bạn chưa đăng nhập!');
  end if;

  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('ok', false, 'error', 'Số tiền chuyển phải lớn hơn 0 aCC!');
  end if;

  if p_amount > 1000000000 then
    return jsonb_build_object('ok', false, 'error', 'Chuyển gì lắm thế! Tối đa 1 tỷ aCC/lần thôi nhé.');
  end if;

  v_norm_account := upper(trim(coalesce(p_to_account, '')));

  -- Lock recipient lookup first by id ordering to avoid deadlocks
  select * into v_recipient
  from public.profiles
  where account_number = v_norm_account or lower(email) = lower(v_norm_account)
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy số tài khoản hoặc email người nhận!');
  end if;

  if v_recipient.id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'Không thể tự chuyển tiền cho chính mình đâu nha 😆');
  end if;

  -- Lock both rows in deterministic UUID order
  if v_uid < v_recipient.id then
    select * into v_sender from public.profiles where id = v_uid for update;
    select * into v_recipient from public.profiles where id = v_recipient.id for update;
  else
    select * into v_recipient from public.profiles where id = v_recipient.id for update;
    select * into v_sender from public.profiles where id = v_uid for update;
  end if;

  if v_sender.balance < p_amount then
    return jsonb_build_object(
      'ok', false,
      'error', 'Số dư không đủ! Ví còn ' || v_sender.balance || ' aCC thôi. Đi giải CAPTCHA xin trợ cấp nha!'
    );
  end if;

  update public.profiles set balance = balance - p_amount where id = v_sender.id returning balance into v_new_balance;
  update public.profiles set balance = balance + p_amount where id = v_recipient.id;

  v_tx_code := public.generate_tx_code('TX');
  insert into public.transactions (tx_code, type, from_user_id, to_user_id, amount, message, email_sent_to, created_at)
  values (
    v_tx_code,
    'TRANSFER',
    v_sender.id,
    v_recipient.id,
    p_amount,
    left(trim(coalesce(p_message, '')), 500),
    nullif(trim(coalesce(p_email_sent_to, '')), ''),
    v_now
  );

  return jsonb_build_object(
    'ok', true,
    'txCode', v_tx_code,
    'amount', p_amount,
    'newBalance', v_new_balance,
    'senderName', v_sender.display_name,
    'senderAccount', v_sender.account_number,
    'recipientName', v_recipient.display_name,
    'recipientAccount', v_recipient.account_number,
    'recipientEmail', v_recipient.email,
    'createdAt', v_now
  );
end;
$$;

-- 5.4 Faucet Top-Up (called after CAPTCHA verified server-side)
create or replace function public.faucet_topup(
  p_amount bigint,
  p_message text default 'Trợ cấp từ Ngân hàng Trung ương aCloud'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_new_balance bigint;
  v_tx_code text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Bạn chưa đăng nhập!');
  end if;

  if p_amount is null or p_amount < 1000 or p_amount > 50000 then
    return jsonb_build_object('ok', false, 'error', 'Mỗi lần xin trợ cấp chỉ từ 1.000 đến 50.000 aCC thôi nhé!');
  end if;

  update public.profiles
  set balance = balance + p_amount
  where id = v_uid
  returning balance into v_new_balance;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy hồ sơ người dùng.');
  end if;

  v_tx_code := public.generate_tx_code('TOPUP');
  insert into public.transactions (tx_code, type, from_user_id, to_user_id, amount, message)
  values (v_tx_code, 'FAUCET_TOPUP', null, v_uid, p_amount, left(coalesce(p_message, 'Trợ cấp từ Ngân hàng Trung ương aCloud'), 300));

  return jsonb_build_object(
    'ok', true,
    'txCode', v_tx_code,
    'amount', p_amount,
    'newBalance', v_new_balance
  );
end;
$$;

-- 5.5 Withdraw Cash Banknote
create or replace function public.withdraw_banknote(
  p_serial text,
  p_amount bigint,
  p_signature text,
  p_issued_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_new_balance bigint;
  v_tx_code text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Bạn chưa đăng nhập!');
  end if;

  if p_amount is null or p_amount < 1000 or p_amount > 500000 then
    return jsonb_build_object('ok', false, 'error', 'Mệnh giá tờ tiền PNG từ 1.000 đến 500.000 aCC thôi nhé!');
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Không tìm thấy hồ sơ tài khoản!');
  end if;

  if v_profile.balance < p_amount then
    return jsonb_build_object('ok', false, 'error', 'Số dư không đủ để in tờ tiền này! Còn ' || v_profile.balance || ' aCC thôi.');
  end if;

  update public.profiles
  set balance = balance - p_amount
  where id = v_uid
  returning balance into v_new_balance;

  insert into public.banknotes (serial, amount, issuer_user_id, status, issued_at, signature)
  values (p_serial, p_amount, v_uid, 'UNREDEEMED', p_issued_at, p_signature);

  v_tx_code := public.generate_tx_code('CASHW');
  insert into public.transactions (tx_code, type, from_user_id, to_user_id, amount, message)
  values (
    v_tx_code,
    'CASH_WITHDRAW',
    v_uid,
    null,
    p_amount,
    'Rút tiền mặt PNG • Serial: ' || p_serial
  );

  return jsonb_build_object(
    'ok', true,
    'serial', p_serial,
    'amount', p_amount,
    'newBalance', v_new_balance,
    'txCode', v_tx_code
  );
end;
$$;

-- 5.6 Deposit Cash Banknote (atomic unique check UNREDEEMED -> REDEEMED)
create or replace function public.deposit_banknote(
  p_serial text,
  p_expected_amount bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_note public.banknotes%rowtype;
  v_new_balance bigint;
  v_tx_code text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Bạn chưa đăng nhập!');
  end if;

  select * into v_note
  from public.banknotes
  where serial = p_serial
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'code', 'NOT_FOUND',
      'error', 'Tờ tiền này không có trong sổ phát hành của aCloud MSS Banking! Đừng in lậu nha 🚨'
    );
  end if;

  if v_note.amount <> p_expected_amount then
    return jsonb_build_object(
      'ok', false,
      'code', 'AMOUNT_MISMATCH',
      'error', 'Mệnh giá tờ tiền không khớp dữ liệu gốc! Phát hiện dấu hiệu chỉnh sửa ảnh.'
    );
  end if;

  if v_note.status <> 'UNREDEEMED' then
    return jsonb_build_object(
      'ok', false,
      'code', 'ALREADY_REDEEMED',
      'redeemedAt', v_note.redeemed_at,
      'error', 'Tờ tiền này ĐÃ ĐƯỢC NẠP RỒI! Mỗi tờ tiền PNG chỉ dùng được duy nhất 1 lần thôi nha 😏'
    );
  end if;

  update public.banknotes
  set status = 'REDEEMED',
      redeemed_by_user_id = v_uid,
      redeemed_at = now()
  where id = v_note.id;

  update public.profiles
  set balance = balance + v_note.amount
  where id = v_uid
  returning balance into v_new_balance;

  v_tx_code := public.generate_tx_code('CASHD');
  insert into public.transactions (tx_code, type, from_user_id, to_user_id, amount, message)
  values (
    v_tx_code,
    'CASH_DEPOSIT',
    null,
    v_uid,
    v_note.amount,
    'Nạp tiền mặt từ ảnh PNG • Serial: ' || v_note.serial
  );

  return jsonb_build_object(
    'ok', true,
    'serial', v_note.serial,
    'amount', v_note.amount,
    'newBalance', v_new_balance,
    'txCode', v_tx_code
  );
end;
$$;

-- 5.7 Update transaction webhook status
create or replace function public.update_transaction_webhook_status(
  p_tx_code text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.transactions
  set webhook_status = left(p_status, 120)
  where tx_code = p_tx_code
    and (from_user_id = auth.uid() or to_user_id = auth.uid());
end;
$$;

-- Revoke default PUBLIC / anon execute privileges on SECURITY DEFINER functions
revoke execute on function public.generate_account_number() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.create_captcha(text, int) from public, anon;
revoke execute on function public.verify_and_consume_captcha(uuid, text) from public, anon;
revoke execute on function public.transfer_credits(text, bigint, text, text) from public, anon;
revoke execute on function public.faucet_topup(bigint, text) from public, anon;
revoke execute on function public.withdraw_banknote(text, bigint, text, timestamptz) from public, anon;
revoke execute on function public.deposit_banknote(text, bigint) from public, anon;
revoke execute on function public.update_transaction_webhook_status(text, text) from public, anon;

-- Grant execute permissions to authenticated users only
grant execute on function public.create_captcha(text, int) to authenticated;
grant execute on function public.verify_and_consume_captcha(uuid, text) to authenticated;
grant execute on function public.transfer_credits(text, bigint, text, text) to authenticated;
grant execute on function public.faucet_topup(bigint, text) to authenticated;
grant execute on function public.withdraw_banknote(text, bigint, text, timestamptz) to authenticated;
grant execute on function public.deposit_banknote(text, bigint) to authenticated;
grant execute on function public.update_transaction_webhook_status(text, text) to authenticated;

-- Seed default app settings
insert into public.app_settings (key, value)
values
  ('power_automate_webhook_url', ''),
  ('webhook_enabled', '0')
on conflict (key) do nothing;
