import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import type { DirectoryUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured) {
    return NextResponse.json({
      configured: false,
      user: null,
      directory: [],
    });
  }

  if (!ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json(
      { configured: true, user: null, directory: [] },
      { status: 401 }
    );
  }

  const { data: profiles } = await ctx.supabase
    .from("profiles")
    .select("id, email, display_name, account_number, avatar_color, title_badge")
    .neq("id", ctx.user.id)
    .order("display_name", { ascending: true })
    .limit(20);

  const directory: DirectoryUser[] = (profiles || []).map((row) => ({
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    accountNumber: row.account_number,
    avatarColor: row.avatar_color,
    titleBadge: row.title_badge,
  }));

  return NextResponse.json({
    configured: true,
    user: ctx.profile,
    directory,
  });
}
