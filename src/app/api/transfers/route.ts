import { NextResponse } from "next/server";
import { getAuthenticatedContext } from "@/lib/supabase/server";
import { normalizeAccountNumber } from "@/lib/format";
import {
  buildTransferNotifications,
  sendFlowNotifications,
} from "@/lib/webhook";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx.configured || !ctx.user || !ctx.profile || !ctx.supabase) {
    return NextResponse.json({ error: "Vui lòng đăng nhập trước!" }, { status: 401 });
  }

  let body: {
    toAccountNumber?: string;
    amount?: number;
    message?: string;
    notifyTeams?: boolean;
    idempotencyKey?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dữ liệu không hợp lệ" }, { status: 400 });
  }

  const rawAccount = (body.toAccountNumber || "").trim();
  const amount = Math.floor(Number(body.amount || 0));
  const message = (body.message || "").trim().slice(0, 500);
  const notifyTeams = body.notifyTeams !== false;
  const idempotencyKey = (body.idempotencyKey || "").trim().slice(0, 100) || null;

  if (!rawAccount) {
    return NextResponse.json(
      { error: "Vui lòng nhập số tài khoản hoặc email người nhận!" },
      { status: 400 }
    );
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json(
      { error: "Số tiền chuyển phải lớn hơn 0 aCloud Credits!" },
      { status: 400 }
    );
  }

  const isEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rawAccount);
  const normalizedTarget = isEmail
    ? rawAccount.toLowerCase()
    : normalizeAccountNumber(rawAccount);

  const { data: rpcData, error: rpcError } = await ctx.supabase.rpc("transfer_credits", {
    p_to_account: normalizedTarget,
    p_amount: amount,
    p_message: message,
    p_email_sent_to: notifyTeams ? "teams-flow-dm" : null,
    p_idempotency_key: idempotencyKey,
  });

  if (rpcError) {
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  const result = rpcData as {
    ok: boolean;
    error?: string;
    duplicate?: boolean;
    pending?: boolean;
    pendingId?: number;
    txCode?: string;
    amount?: number;
    newBalance?: number;
    recipientNewBalance?: number | null;
    senderName?: string;
    senderAccount?: string;
    senderEmail?: string;
    recipientName?: string;
    recipientAccount?: string;
    recipientEmail?: string;
    createdAt?: string;
  };

  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error || "Giao dịch thất bại" },
      { status: 400 }
    );
  }

  let notifyResult = null;
  if (notifyTeams && result.txCode && !result.duplicate) {
    const notifications = buildTransferNotifications({
      txCode: result.txCode,
      senderName: result.senderName || ctx.profile.displayName,
      senderAccount: result.senderAccount || ctx.profile.accountNumber,
      senderEmail: result.senderEmail || ctx.profile.email,
      senderNewBalance: Number(result.newBalance ?? 0),
      recipientName: result.recipientName || "",
      recipientAccount: result.recipientAccount || normalizedTarget,
      recipientEmail: result.recipientEmail || (isEmail ? normalizedTarget : ""),
      recipientNewBalance:
        result.recipientNewBalance !== null && result.recipientNewBalance !== undefined
          ? Number(result.recipientNewBalance)
          : null,
      amount: Number(result.amount || amount),
      message,
      timestamp: result.createdAt || new Date().toISOString(),
      pending: Boolean(result.pending),
    });

    notifyResult = await sendFlowNotifications(
      ctx.supabase,
      result.pending ? "transfer.pending" : "transfer.completed",
      result.txCode,
      notifications
    );

    const statusLabel = notifyResult.sent
      ? `TEAMS_DM_SENT (${notifyResult.statusCode})`
      : notifyResult.skipped
      ? "TEAMS_SKIPPED"
      : `TEAMS_FAILED (${notifyResult.statusCode ?? "ERR"})`;

    await ctx.supabase.rpc("update_transaction_webhook_status", {
      p_tx_code: result.txCode,
      p_status: statusLabel,
    });
  }

  return NextResponse.json({
    ok: true,
    duplicate: Boolean(result.duplicate),
    pending: Boolean(result.pending),
    pendingId: result.pendingId ?? null,
    txCode: result.txCode,
    amount: Number(result.amount || amount),
    newBalance: Number(result.newBalance ?? 0),
    senderName: result.senderName,
    senderAccount: result.senderAccount,
    recipientName: result.recipientName,
    recipientAccount: result.recipientAccount,
    recipientEmail: result.recipientEmail,
    message,
    createdAt: result.createdAt,
    notifyResult,
  });
}
