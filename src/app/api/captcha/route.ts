import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import { generateCaptcha } from "@/lib/captcha";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  try {
    const captcha = await generateCaptcha(ctx.supabase);
    return NextResponse.json(captcha);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi tạo CAPTCHA";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
