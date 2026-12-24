import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import { verifyAndConsumeCaptcha } from "@/lib/captcha";
import { extractBanknotePayload } from "@/lib/banknote";
import { buildCashNotification, sendFlowNotifications } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Vui lòng gửi dữ liệu multipart/form-data" }, { status: 400 });
  }

  const file = formData.get("file");
  const captchaId = String(formData.get("captchaId") || "");
  const captchaAnswer = String(formData.get("captchaAnswer") || "");

  const captchaCheck = await verifyAndConsumeCaptcha(
    ctx.supabase,
    captchaId,
    captchaAnswer
  );
  if (!captchaCheck.ok) {
    return NextResponse.json(
      { error: captchaCheck.error, captchaFailed: true },
      { status: 400 }
    );
  }

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Vui lòng chọn file ảnh tờ tiền PNG của aCloud MSS Banking!" },
      { status: 400 }
    );
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Ảnh lớn quá (tối đa 10MB thôi nha)!" },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const extracted = extractBanknotePayload(buffer);
  if (!extracted.valid || !extracted.payload) {
    return NextResponse.json(
      { error: extracted.error || "Tờ tiền không hợp lệ!" },
      { status: 400 }
    );
  }

  const { data: rpcData, error: rpcError } = await ctx.supabase.rpc("deposit_banknote", {
    p_serial: extracted.payload.serial,
    p_expected_amount: extracted.payload.amount,
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  const result = rpcData as {
    ok: boolean;
    code?: string;
    error?: string;
    serial?: string;
    amount?: number;
    newBalance?: number;
    txCode?: string;
    redeemedAt?: string;
  };

  if (!result?.ok) {
    const status = result?.code === "ALREADY_REDEEMED" ? 409 : 400;
    return NextResponse.json(
      {
        error: result?.error || "Không thể nạp tờ tiền này!",
        code: result?.code,
        redeemedAt: result?.redeemedAt,
      },
      { status }
    );
  }

  if (result.txCode) {
    const notifications = buildCashNotification({
      kind: "deposit",
      txCode: result.txCode,
      serial: result.serial || extracted.payload.serial,
      userEmail: ctx.profile.email,
      userName: ctx.profile.displayName,
      userAccount: ctx.profile.accountNumber,
      amount: Number(result.amount || extracted.payload.amount),
      newBalance: Number(result.newBalance ?? 0),
      timestamp: new Date().toISOString(),
    });
    await sendFlowNotifications(
      ctx.supabase,
      "cash.deposit",
      result.txCode,
      notifications
    );
  }

  return NextResponse.json({
    ok: true,
    serial: result.serial,
    amount: Number(result.amount || extracted.payload.amount),
    newBalance: Number(result.newBalance ?? 0),
    txCode: result.txCode,
    verifiedVia: extracted.source,
  });
}
