import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import { normalizeAccountNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.supabase) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const accountNumber = searchParams.get("accountNumber");
  const q = searchParams.get("q");

  if (accountNumber) {
    const normalized = normalizeAccountNumber(accountNumber);
    const { data } = await ctx.supabase
      .from("profiles")
      .select("id, email, display_name, account_number, avatar_color, title_badge")
      .or(`account_number.eq.${normalized},email.ilike.${accountNumber.trim()}`)
      .limit(1)
      .maybeSingle();

    if (!data) {
      return NextResponse.json({ account: null }, { status: 404 });
    }
    return NextResponse.json(
      {
        account: {
          id: data.id,
          email: data.email,
          displayName: data.display_name,
          accountNumber: data.account_number,
          avatarColor: data.avatar_color,
          titleBadge: data.title_badge,
        },
      },
      {
        headers: {
          "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
        },
      }
    );
  }

  const term = (q || "").trim();
  let query = ctx.supabase
    .from("profiles")
    .select("id, email, display_name, account_number, avatar_color, title_badge")
    .neq("id", ctx.user.id)
    .limit(15);

  if (term) {
    const escaped = term.replace(/[,%]/g, "");
    query = query.or(
      `account_number.ilike.%${escaped}%,display_name.ilike.%${escaped}%,email.ilike.%${escaped}%`
    );
  }

  const { data } = await query;
  return NextResponse.json(
    {
      accounts: (data || []).map((row) => ({
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        accountNumber: row.account_number,
        avatarColor: row.avatar_color,
        titleBadge: row.title_badge,
      })),
    },
    {
      headers: {
        "Cache-Control": "private, max-age=15, stale-while-revalidate=60",
      },
    }
  );
}
