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

  let body: {
    amount?: number;
    captchaId?: string;
    captchaAnswer?: string;
    message?: string;
  };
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

  const amount = Math.floor(Number(body.amount || 0));
  if (!Number.isFinite(amount) || amount < 1000 || amount > 50_000) {
    return NextResponse.json(
      { error: "Mỗi lần xin trợ cấp từ 1.000 đến 50.000 aCloud Credits." },
      { status: 400 }
    );
  }

  const msg = (body.message || "Xin trợ cấp từ Ngân hàng Trung ương aCloud").trim().slice(0, 300);
  const { data, error } = await ctx.supabase.rpc("faucet_topup", {
    p_amount: amount,
    p_message: msg,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const result = data as {
    ok: boolean;
    error?: string;
    txCode?: string;
    amount?: number;
    newBalance?: number;
    usedToday?: number;
    dailyLimit?: number;
  };
  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Xin trợ cấp thất bại" },
      { status: 400 }
    );
  }

  if (result.txCode) {
    const notifications = buildRewardNotification({
      kind: "topup",
      txCode: result.txCode,
      userEmail: ctx.profile.email,
      userName: ctx.profile.displayName,
      userAccount: ctx.profile.accountNumber,
      amount: Number(result.amount ?? amount),
      newBalance: Number(result.newBalance ?? 0),
      message: msg,
      timestamp: new Date().toISOString(),
    });
    await sendFlowNotifications(ctx.supabase, "reward.topup", result.txCode, notifications);
  }

  return NextResponse.json({
    ok: true,
    txCode: result.txCode,
    amount: Number(result.amount ?? amount),
    newBalance: Number(result.newBalance ?? 0),
    usedToday: Number(result.usedToday ?? 0),
    dailyLimit: Number(result.dailyLimit ?? 3),
  });
}
