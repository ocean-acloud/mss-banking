import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import {
  buildCancelRefundNotification,
  sendFlowNotifications,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  const { id } = await params;
  const pendingId = Number(id);
  if (!Number.isInteger(pendingId) || pendingId <= 0) {
    return NextResponse.json({ error: "ID giao dịch không hợp lệ" }, { status: 400 });
  }

  const { data, error } = await ctx.supabase.rpc("cancel_pending_transfer", {
    p_pending_id: pendingId,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const result = data as {
    ok: boolean;
    error?: string;
    pendingId?: number;
    toEmail?: string;
    refundedAmount?: number;
    newBalance?: number;
    txCode?: string;
  };

  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Không thể huỷ giao dịch" },
      { status: 400 }
    );
  }

  if (result.txCode) {
    const notifications = buildCancelRefundNotification({
      txCode: result.txCode,
      userEmail: ctx.profile.email,
      userName: ctx.profile.displayName,
      userAccount: ctx.profile.accountNumber,
      toEmail: result.toEmail || "",
      refundedAmount: Number(result.refundedAmount ?? 0),
      newBalance: Number(result.newBalance ?? 0),
      timestamp: new Date().toISOString(),
    });
    await sendFlowNotifications(
      ctx.supabase,
      "transfer.cancelled",
      result.txCode,
      notifications
    );
  }

  return NextResponse.json({
    ok: true,
    pendingId: result.pendingId,
    refundedAmount: Number(result.refundedAmount ?? 0),
    newBalance: Number(result.newBalance ?? 0),
    txCode: result.txCode,
  });
}
