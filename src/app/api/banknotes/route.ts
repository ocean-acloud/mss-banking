import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import type { BanknoteRecord } from "@/lib/types";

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

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const uid = ctx.user.id;

  const { data: rows, count, error } = await ctx.supabase
    .from("banknotes")
    .select(
      "id, serial, amount, issuer_user_id, status, redeemed_by_user_id, issued_at, redeemed_at",
      { count: "exact" }
    )
    .or(`issuer_user_id.eq.${uid},redeemed_by_user_id.eq.${uid}`)
    .order("issued_at", { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const idSet = new Set<string>();
  for (const row of rows || []) {
    if (row.issuer_user_id) idSet.add(row.issuer_user_id);
    if (row.redeemed_by_user_id) idSet.add(row.redeemed_by_user_id);
  }

  const nameMap = new Map<string, string>();
  if (idSet.size > 0) {
    const { data: profiles } = await ctx.supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", Array.from(idSet));

    for (const p of profiles || []) {
      nameMap.set(p.id, p.display_name);
    }
  }

  const items: BanknoteRecord[] = (rows || []).map((row) => ({
    id: Number(row.id),
    serial: row.serial,
    amount: Number(row.amount),
    issuerUserId: row.issuer_user_id,
    issuerName: nameMap.get(row.issuer_user_id) ?? "Thành viên aCloud",
    status: row.status,
    redeemedByUserId: row.redeemed_by_user_id ?? null,
    redeemedByName: row.redeemed_by_user_id
      ? nameMap.get(row.redeemed_by_user_id) ?? null
      : null,
    issuedAt: row.issued_at,
    redeemedAt: row.redeemed_at ?? null,
  }));

  return NextResponse.json({
    items,
    total: count ?? items.length,
    page,
    pageSize,
  });
}
