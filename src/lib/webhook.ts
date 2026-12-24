import type { SupabaseClient } from "@supabase/supabase-js";
import { formatCreditsFull, formatDateTime, pickFunnyFooter } from "./format";

export type FlowEventType =
  | "transfer.completed"
  | "transfer.pending"
  | "transfer.cancelled"
  | "cash.withdraw"
  | "cash.deposit"
  | "reward.checkin"
  | "reward.topup";

export interface FlowNotificationItem {
  recipientEmail: string;
  role: "sender" | "recipient" | "owner";
  summary: string;
  adaptiveCardJson: string;
}

export interface NotificationResult {
  sent: boolean;
  skipped?: boolean;
  statusCode: number | null;
  error?: string;
}

export function getAppBaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim();
  return raw.replace(/\/+$/, "");
}

function buildCardEnvelope(opts: {
  subtitle: string;
  badgeText: string;
  badgeColor: "Good" | "Warning" | "Attention" | "Accent";
  amountText: string;
  amountColor: "Good" | "Warning" | "Attention" | "Default";
  newBalance?: number | null;
  message?: string;
  facts: { title: string; value: string }[];
  calloutTitle?: string;
  calloutText?: string;
  actionLabel: string;
  actionUrl: string;
  footerSeed: string;
}) {
  const body: Record<string, unknown>[] = [
    {
      type: "Container",
      style: "emphasis",
      bleed: true,
      items: [
        {
          type: "ColumnSet",
          columns: [
            {
              type: "Column",
              width: "stretch",
              items: [
                {
                  type: "TextBlock",
                  text: "aCloud MSS Banking",
                  weight: "Bolder",
                  size: "Medium",
                  color: "Accent",
                },
                {
                  type: "TextBlock",
                  text: opts.subtitle,
                  isSubtle: true,
                  size: "Small",
                  spacing: "None",
                },
              ],
            },
            {
              type: "Column",
              width: "auto",
              verticalContentAlignment: "Center",
              items: [
                {
                  type: "TextBlock",
                  text: opts.badgeText,
                  weight: "Bolder",
                  size: "Small",
                  color: opts.badgeColor,
                },
              ],
            },
          ],
        },
        {
          type: "TextBlock",
          text: opts.amountText,
          weight: "Bolder",
          size: "ExtraLarge",
          color: opts.amountColor,
          spacing: "Medium",
        },
        ...(opts.newBalance !== null && opts.newBalance !== undefined
          ? [
              {
                type: "TextBlock",
                text: `Số dư hiện tại: **${formatCreditsFull(opts.newBalance)}**`,
                size: "Small",
                isSubtle: true,
                spacing: "None",
              },
            ]
          : []),
      ],
    },
  ];

  if (opts.message) {
    body.push({
      type: "Container",
      spacing: "Medium",
      items: [
        {
          type: "TextBlock",
          text: "LỜI NHẮN",
          weight: "Bolder",
          size: "Small",
          isSubtle: true,
        },
        {
          type: "TextBlock",
          text: `“${opts.message}”`,
          wrap: true,
          spacing: "Small",
        },
      ],
    });
  }

  body.push({
    type: "FactSet",
    spacing: "Medium",
    facts: opts.facts,
  });

  if (opts.calloutTitle && opts.calloutText) {
    body.push({
      type: "Container",
      style: "warning",
      spacing: "Medium",
      items: [
        {
          type: "TextBlock",
          text: opts.calloutTitle,
          weight: "Bolder",
          size: "Small",
          wrap: true,
        },
        {
          type: "TextBlock",
          text: opts.calloutText,
          wrap: true,
          size: "Small",
          spacing: "Small",
        },
      ],
    });
  }

  body.push({
    type: "TextBlock",
    text: pickFunnyFooter(opts.footerSeed),
    wrap: true,
    size: "Small",
    isSubtle: true,
    spacing: "Medium",
  });

  return JSON.stringify({
    type: "AdaptiveCard",
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.4",
    body,
    actions: [
      {
        type: "Action.OpenUrl",
        title: opts.actionLabel,
        url: opts.actionUrl,
      },
    ],
  });
}

export function buildTransferNotifications(data: {
  txCode: string;
  senderName: string;
  senderAccount: string;
  senderEmail: string;
  senderNewBalance: number;
  recipientName: string;
  recipientAccount: string;
  recipientEmail: string;
  recipientNewBalance?: number | null;
  amount: number;
  message: string;
  timestamp: string;
  pending: boolean;
}): FlowNotificationItem[] {
  const baseUrl = getAppBaseUrl();
  const formattedAmt = formatCreditsFull(data.amount);
  const formattedTime = formatDateTime(data.timestamp);

  // 1. Sender notification (-amount)
  const senderCard = buildCardEnvelope({
    subtitle: data.pending
      ? "Đã tạm giữ tiền chờ người nhận đăng ký"
      : "Biến động số dư • Chuyển tiền thành công",
    badgeText: data.pending ? "CHỜ NHẬN" : "ĐÃ CHUYỂN",
    badgeColor: data.pending ? "Warning" : "Attention",
    amountText: `-${formattedAmt}`,
    amountColor: data.pending ? "Warning" : "Attention",
    newBalance: data.senderNewBalance,
    message: data.message,
    facts: [
      { title: "Tài khoản nguồn", value: `${data.senderName} (${data.senderAccount})` },
      {
        title: data.pending ? "Email chờ nhận" : "Người nhận",
        value: data.pending
          ? data.recipientEmail
          : `${data.recipientName} (${data.recipientAccount})`,
      },
      { title: "Mã giao dịch", value: data.txCode },
      { title: "Thời gian", value: formattedTime },
    ],
    calloutTitle: data.pending ? "Có thể huỷ nếu gửi nhầm" : undefined,
    calloutText: data.pending
      ? "Nếu người nhận chưa đăng ký hoặc bạn nhập nhầm email, bạn có thể vào mục Tổng quan để huỷ và hoàn tiền ngay."
      : undefined,
    actionLabel: "Mở aCloud MSS Banking",
    actionUrl: baseUrl,
    footerSeed: `${data.txCode}-sender`,
  });

  // 2. Recipient notification (+amount)
  const registerUrl = `${baseUrl}/?mode=register&email=${encodeURIComponent(data.recipientEmail)}`;
  const recipientCard = buildCardEnvelope({
    subtitle: data.pending
      ? "Bạn có khoản tiền đang chờ đăng ký nhận"
      : "Biến động số dư • Nhận tiền thành công",
    badgeText: data.pending ? "CHỜ NHẬN" : "ĐÃ NHẬN",
    badgeColor: data.pending ? "Warning" : "Good",
    amountText: `+${formattedAmt}`,
    amountColor: data.pending ? "Warning" : "Good",
    newBalance: data.pending ? null : data.recipientNewBalance,
    message: data.message,
    facts: [
      { title: "Người chuyển", value: `${data.senderName} (${data.senderAccount})` },
      {
        title: data.pending ? "Email nhận" : "Tài khoản nhận",
        value: data.pending
          ? data.recipientEmail
          : `${data.recipientName} (${data.recipientAccount})`,
      },
      { title: "Mã giao dịch", value: data.txCode },
      { title: "Thời gian", value: formattedTime },
    ],
    calloutTitle: data.pending
      ? `Hướng dẫn nhận tiền cho ${data.recipientEmail}`
      : undefined,
    calloutText: data.pending
      ? `Bấm nút bên dưới để đăng ký bằng đúng email **${data.recipientEmail}**. Bạn sẽ nhận ngay **100.000 aCC** khởi nghiệp + **+${formattedAmt}** đang chờ sẵn!`
      : undefined,
    actionLabel: data.pending ? "Đăng ký & nhận tiền ngay" : "Mở aCloud MSS Banking",
    actionUrl: data.pending ? registerUrl : baseUrl,
    footerSeed: `${data.txCode}-recipient`,
  });

  return [
    {
      recipientEmail: data.senderEmail,
      role: "sender",
      summary: `-${formattedAmt} • ${data.pending ? "Gửi chờ tới" : "Chuyển tới"} ${data.recipientName}`,
      adaptiveCardJson: senderCard,
    },
    {
      recipientEmail: data.recipientEmail,
      role: "recipient",
      summary: `+${formattedAmt} • Nhận từ ${data.senderName}`,
      adaptiveCardJson: recipientCard,
    },
  ];
}

export function buildCancelRefundNotification(data: {
  txCode: string;
  userEmail: string;
  userName: string;
  userAccount: string;
  toEmail: string;
  refundedAmount: number;
  newBalance: number;
  timestamp: string;
}): FlowNotificationItem[] {
  const formattedAmt = formatCreditsFull(data.refundedAmount);
  return [
    {
      recipientEmail: data.userEmail,
      role: "owner",
      summary: `+${formattedAmt} • Hoàn tiền huỷ lệnh chờ ${data.toEmail}`,
      adaptiveCardJson: buildCardEnvelope({
        subtitle: "Biến động số dư • Hoàn tiền huỷ lệnh chờ",
        badgeText: "HOÀN TIỀN",
        badgeColor: "Good",
        amountText: `+${formattedAmt}`,
        amountColor: "Good",
        newBalance: data.newBalance,
        facts: [
          { title: "Tài khoản nhận", value: `${data.userName} (${data.userAccount})` },
          { title: "Lệnh đã huỷ", value: `Chuyển chờ tới ${data.toEmail}` },
          { title: "Mã hoàn tiền", value: data.txCode },
          { title: "Thời gian", value: formatDateTime(data.timestamp) },
        ],
        actionLabel: "Mở aCloud MSS Banking",
        actionUrl: getAppBaseUrl(),
        footerSeed: data.txCode,
      }),
    },
  ];
}

export function buildCashNotification(data: {
  kind: "withdraw" | "deposit";
  txCode: string;
  serial: string;
  userEmail: string;
  userName: string;
  userAccount: string;
  amount: number;
  newBalance: number;
  timestamp: string;
}): FlowNotificationItem[] {
  const isWithdraw = data.kind === "withdraw";
  const formattedAmt = formatCreditsFull(data.amount);
  return [
    {
      recipientEmail: data.userEmail,
      role: "owner",
      summary: `${isWithdraw ? "-" : "+"}${formattedAmt} • ${
        isWithdraw ? "Rút tiền mặt PNG" : "Nạp tiền mặt PNG"
      }`,
      adaptiveCardJson: buildCardEnvelope({
        subtitle: isWithdraw
          ? "Biến động số dư • Rút tiền mặt PNG"
          : "Biến động số dư • Nạp tiền mặt từ ảnh PNG",
        badgeText: isWithdraw ? "RÚT TIỀN" : "NẠP TIỀN",
        badgeColor: isWithdraw ? "Attention" : "Good",
        amountText: `${isWithdraw ? "-" : "+"}${formattedAmt}`,
        amountColor: isWithdraw ? "Attention" : "Good",
        newBalance: data.newBalance,
        facts: [
          { title: "Tài khoản", value: `${data.userName} (${data.userAccount})` },
          { title: "Serial tờ tiền", value: data.serial },
          { title: "Mã giao dịch", value: data.txCode },
          { title: "Thời gian", value: formatDateTime(data.timestamp) },
        ],
        actionLabel: "Mở aCloud MSS Banking",
        actionUrl: getAppBaseUrl(),
        footerSeed: data.txCode,
      }),
    },
  ];
}

export function buildRewardNotification(data: {
  kind: "checkin" | "topup";
  txCode: string;
  userEmail: string;
  userName: string;
  userAccount: string;
  amount: number;
  newBalance: number;
  message?: string;
  timestamp: string;
}): FlowNotificationItem[] {
  const isCheckin = data.kind === "checkin";
  const formattedAmt = formatCreditsFull(data.amount);
  return [
    {
      recipientEmail: data.userEmail,
      role: "owner",
      summary: `+${formattedAmt} • ${
        isCheckin ? "Điểm danh nhận lương" : "Trợ cấp Ngân hàng Trung ương"
      }`,
      adaptiveCardJson: buildCardEnvelope({
        subtitle: isCheckin
          ? "Biến động số dư • Điểm danh nhận lương hàng ngày"
          : "Biến động số dư • Trợ cấp Ngân hàng Trung ương",
        badgeText: isCheckin ? "ĐIỂM DANH" : "TRỢ CẤP",
        badgeColor: "Good",
        amountText: `+${formattedAmt}`,
        amountColor: "Good",
        newBalance: data.newBalance,
        message: data.message,
        facts: [
          { title: "Tài khoản nhận", value: `${data.userName} (${data.userAccount})` },
          { title: "Mã giao dịch", value: data.txCode },
          { title: "Thời gian", value: formatDateTime(data.timestamp) },
        ],
        actionLabel: "Mở aCloud MSS Banking",
        actionUrl: getAppBaseUrl(),
        footerSeed: data.txCode,
      }),
    },
  ];
}

export async function sendFlowNotifications(
  supabase: SupabaseClient,
  event: FlowEventType,
  txCode: string,
  notifications: FlowNotificationItem[]
): Promise<NotificationResult> {
  const url = (
    process.env.TEAMS_WORKFLOW_WEBHOOK_URL ||
    process.env.POWER_AUTOMATE_WEBHOOK_URL ||
    ""
  ).trim();

  if (!url) {
    return {
      sent: false,
      skipped: true,
      statusCode: null,
      error: "Chưa cấu hình TEAMS_WORKFLOW_WEBHOOK_URL trên máy chủ.",
    };
  }

  const validItems = notifications.filter((n) => Boolean(n.recipientEmail?.trim()));
  if (validItems.length === 0) {
    return { sent: false, skipped: true, statusCode: null, error: "Không có người nhận." };
  }

  const payload = {
    event,
    txCode,
    notifications: validItems,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const text = await res.text();
    const preview = text.slice(0, 500);
    const success = res.ok;

    try {
      await supabase.from("webhook_logs").insert({
        tx_code: txCode,
        to_email: validItems.map((n) => n.recipientEmail).join(", ").slice(0, 250),
        status_code: res.status,
        success,
        response_body: preview || res.statusText,
      });
    } catch {
      // ignore log errors
    }

    if (!success) {
      return {
        sent: false,
        statusCode: res.status,
        error: `Flow trả về HTTP ${res.status}`,
      };
    }

    return { sent: true, statusCode: res.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Lỗi kết nối Flow";
    try {
      await supabase.from("webhook_logs").insert({
        tx_code: txCode,
        to_email: validItems.map((n) => n.recipientEmail).join(", ").slice(0, 250),
        status_code: null,
        success: false,
        response_body: message.slice(0, 500),
      });
    } catch {
      // ignore log errors
    }
    return { sent: false, statusCode: null, error: message };
  }
}
