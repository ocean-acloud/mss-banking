import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import { verifyAndConsumeCaptcha } from "@/lib/captcha";
import { buildRewardNotification, sendFlowNotifications } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  let body: { captchaId?: string; captchaAnswer?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const captchaCheck = await verifyAndConsumeCaptcha(
    ctx.supabase,
    body.captchaId || "",
    body.captchaAnswer || ""
  );
  if (!captchaCheck.ok) {
    return NextResponse.json(
      { error: captchaCheck.error, captchaFailed: true },
      { status: 400 }
    );
  }

  const { data, error } = await ctx.supabase.rpc("daily_checkin");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const result = data as {
    ok: boolean;
    error?: string;
    txCode?: string;
    amount?: number;
    newBalance?: number;
  };
  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Điểm danh thất bại" },
      { status: 400 }
    );
  }

  if (result.txCode) {
    const notifications = buildRewardNotification({
      kind: "checkin",
      txCode: result.txCode,
      userEmail: ctx.profile.email,
      userName: ctx.profile.displayName,
      userAccount: ctx.profile.accountNumber,
      amount: Number(result.amount ?? 0),
      newBalance: Number(result.newBalance ?? 0),
      message: "Điểm danh nhận lương hàng ngày thành công!",
      timestamp: new Date().toISOString(),
    });
    await sendFlowNotifications(ctx.supabase, "reward.checkin", result.txCode, notifications);
  }

  return NextResponse.json({
    ok: true,
    txCode: result.txCode,
    amount: Number(result.amount ?? 0),
    newBalance: Number(result.newBalance ?? 0),
  });
}
