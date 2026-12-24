import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import {
  generateBanknoteSerial,
  renderBanknotePng,
  signBanknoteFields,
} from "@/lib/banknote";
import { buildCashNotification, sendFlowNotifications } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  let body: { amount?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const amount = Math.floor(Number(body.amount || 0));
  if (!Number.isFinite(amount) || amount < 1000 || amount > 500_000) {
    return NextResponse.json(
      { error: "Mệnh giá tờ tiền mặt PNG từ 1.000 đến 500.000 aCloud Credits nhé!" },
      { status: 400 }
    );
  }

  const serial = generateBanknoteSerial();
  const issuedAt = new Date().toISOString();
  const signature = signBanknoteFields(serial, amount, issuedAt);

  const { data: rpcData, error: rpcError } = await ctx.supabase.rpc("withdraw_banknote", {
    p_serial: serial,
    p_amount: amount,
    p_signature: signature,
    p_issued_at: issuedAt,
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  const result = rpcData as {
    ok: boolean;
    error?: string;
    serial?: string;
    amount?: number;
    newBalance?: number;
    txCode?: string;
  };
  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Không thể rút tiền mặt" },
      { status: 400 }
    );
  }

  try {
    const { pngBuffer } = await renderBanknotePng({
      serial,
      amount,
      issuedAt,
      issuerName: ctx.profile.displayName,
    });

    if (result.txCode) {
      const notifications = buildCashNotification({
        kind: "withdraw",
        txCode: result.txCode,
        serial,
        userEmail: ctx.profile.email,
        userName: ctx.profile.displayName,
        userAccount: ctx.profile.accountNumber,
        amount,
        newBalance: Number(result.newBalance ?? 0),
        timestamp: issuedAt,
      });
      await sendFlowNotifications(
        ctx.supabase,
        "cash.withdraw",
        result.txCode,
        notifications
      );
    }

    return NextResponse.json({
      ok: true,
      serial,
      amount,
      issuedAt,
      txCode: result.txCode,
      newBalance: Number(result.newBalance ?? 0),
      pngBase64: pngBuffer.toString("base64"),
      filename: `aCloud-${amount}aCC-${serial}.png`,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Lỗi in ảnh tờ tiền PNG";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
