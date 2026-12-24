import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.supabase) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { data, error } = await ctx.supabase.rpc("get_daily_rewards_status");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const res = data as {
    ok: boolean;
    checkedInToday?: boolean;
    topupUsedToday?: number;
    topupDailyLimit?: number;
    error?: string;
  };
  if (!res?.ok) {
    return NextResponse.json({ error: res?.error || "Lỗi kiểm tra trạng thái" }, { status: 400 });
  }

  return NextResponse.json({
    checkedInToday: Boolean(res.checkedInToday),
    topupUsedToday: Number(res.topupUsedToday ?? 0),
    topupDailyLimit: Number(res.topupDailyLimit ?? 3),
  });
}
