import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import type { PendingTransferRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.supabase) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { data, error } = await ctx.supabase
    .from("pending_transfers")
    .select("id, tx_code, to_email, amount, message, status, created_at")
    .eq("from_user_id", ctx.user.id)
    .eq("status", "PENDING")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const items: PendingTransferRecord[] = (data || []).map((row) => ({
    id: Number(row.id),
    txCode: row.tx_code,
    toEmail: row.to_email,
    amount: Number(row.amount),
    message: row.message || "",
    status: row.status,
    createdAt: row.created_at,
  }));

  return NextResponse.json({ items });
}
