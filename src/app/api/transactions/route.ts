import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import type { TransactionRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.supabase) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Math.floor(Number(searchParams.get("page") || 1)));
  const pageSize = Math.min(
    50,
    Math.max(1, Math.floor(Number(searchParams.get("pageSize") || 10)))
  );
  const typeFilter = (searchParams.get("type") || "ALL").toUpperCase();

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const uid = ctx.user.id;

  let query = ctx.supabase
    .from("transactions")
    .select(
      "id, tx_code, type, status, from_user_id, to_user_id, amount, balance_after_from, balance_after_to, recipient_email_hint, message, email_sent_to, webhook_status, created_at",
      { count: "exact" }
    )
    .or(`from_user_id.eq.${uid},to_user_id.eq.${uid}`)
    .order("created_at", { ascending: false });

  if (typeFilter === "TRANSFER") {
    query = query.in("type", ["TRANSFER", "PENDING_SEND", "PENDING_CLAIM", "PENDING_REFUND"]);
  } else if (typeFilter === "CASH") {
    query = query.in("type", ["CASH_WITHDRAW", "CASH_DEPOSIT"]);
  } else if (typeFilter === "WELCOME") {
    query = query.eq("type", "WELCOME");
  }

  const { data: rows, count, error } = await query.range(from, to);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const idSet = new Set<string>();
  for (const row of rows || []) {
    if (row.from_user_id) idSet.add(row.from_user_id);
    if (row.to_user_id) idSet.add(row.to_user_id);
  }

  const profileMap = new Map<string, { display_name: string; account_number: string }>();
  if (idSet.size > 0) {
    const { data: profiles } = await ctx.supabase
      .from("profiles")
      .select("id, display_name, account_number")
      .in("id", Array.from(idSet));

    for (const p of profiles || []) {
      profileMap.set(p.id, {
        display_name: p.display_name,
        account_number: p.account_number,
      });
    }
  }

  const items: TransactionRecord[] = (rows || []).map((row) => {
    const fromP = row.from_user_id ? profileMap.get(row.from_user_id) : undefined;
    const toP = row.to_user_id ? profileMap.get(row.to_user_id) : undefined;
    const isIncoming = row.to_user_id === uid;
    const direction: "IN" | "OUT" = isIncoming ? "IN" : "OUT";
    const rawBal = isIncoming ? row.balance_after_to : row.balance_after_from;
    return {
      id: Number(row.id),
      txCode: row.tx_code,
      type: row.type,
      status: row.status || "COMPLETED",
      direction,
      fromUserId: row.from_user_id,
      fromName: fromP?.display_name ?? null,
      fromAccount: fromP?.account_number ?? null,
      toUserId: row.to_user_id,
      toName: toP?.display_name ?? null,
      toAccount: toP?.account_number ?? null,
      recipientEmailHint: row.recipient_email_hint ?? null,
      amount: Number(row.amount),
      balanceAfter: rawBal !== null && rawBal !== undefined ? Number(rawBal) : null,
      message: row.message || "",
      emailSentTo: row.email_sent_to ?? null,
      webhookStatus: row.webhook_status ?? null,
      createdAt: row.created_at,
    };
  });

  return NextResponse.json({
    items,
    total: count ?? items.length,
    page,
    pageSize,
  });
}
