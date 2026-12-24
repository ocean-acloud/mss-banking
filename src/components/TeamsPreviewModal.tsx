"use client";

import { Button, Descriptions, Modal, Tag, Typography } from "antd";
import { Bot, ExternalLink } from "lucide-react";
import { formatCreditsFull, formatDateTime, pickFunnyFooter } from "@/lib/format";

export interface TeamsPreviewData {
  txCode: string;
  senderName: string;
  senderAccount: string;
  recipientName: string;
  recipientAccount: string;
  recipientEmail?: string;
  amount: number;
  message: string;
  timestamp: string;
  pending?: boolean;
}

interface TeamsPreviewModalProps {
  open: boolean;
  onClose: () => void;
  data: TeamsPreviewData;
}

export default function TeamsPreviewModal({
  open,
  onClose,
  data,
}: TeamsPreviewModalProps) {
  const isPending = Boolean(data.pending);

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={500}
      title="Xem trước thông báo Microsoft Teams"
      destroyOnHidden
    >
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span>Workflows</span>
              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                APP
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Vừa xong</div>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/70">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-teal-800 dark:text-teal-300">
                  aCloud MSS Banking
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isPending
                    ? "Khoản chuyển chờ người nhận đăng ký"
                    : "Thông báo chuyển tiền thành công"}
                </div>
              </div>
              <Tag color={isPending ? "warning" : "success"} style={{ margin: 0 }}>
                {isPending ? "CHỜ NHẬN" : "HOÀN TẤT"}
              </Tag>
            </div>
            <div
              className={`mt-2 text-2xl font-bold tabular-nums ${
                isPending
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              +{formatCreditsFull(data.amount || 0)}
            </div>
          </div>

          <div className="flex flex-col gap-3 p-4">
            <div className="rounded-md border-l-[3px] border-teal-600 bg-slate-50 px-3 py-2 text-sm text-slate-800 dark:bg-slate-800/70 dark:text-slate-200">
              <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Lời nhắn
              </div>
              {data.message ? `“${data.message}”` : "Không có lời nhắn đính kèm."}
            </div>

            <Descriptions column={1} size="small" colon={false}>
              <Descriptions.Item label="Người chuyển">
                {data.senderName} ({data.senderAccount})
              </Descriptions.Item>
              <Descriptions.Item label={isPending ? "Email chờ nhận" : "Người nhận"}>
                {isPending
                  ? data.recipientEmail || data.recipientName
                  : `${data.recipientName} (${data.recipientAccount})`}
              </Descriptions.Item>
              <Descriptions.Item label="Mã giao dịch">
                <span className="font-mono-num">{data.txCode}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Thời gian">
                {formatDateTime(data.timestamp)}
              </Descriptions.Item>
            </Descriptions>

            {isPending && data.recipientEmail && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="font-bold">Hướng dẫn nhận tiền cho {data.recipientEmail}</div>
                <div className="mt-0.5">
                  Bấm nút bên dưới để đăng ký bằng đúng email này và nhận ngay{" "}
                  <strong>100.000 aCC</strong> khởi nghiệp +{" "}
                  <strong>+{formatCreditsFull(data.amount || 0)}</strong> đang chờ sẵn.
                </div>
              </div>
            )}

            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              {pickFunnyFooter(data.txCode)}
            </Typography.Text>

            <Button
              type="primary"
              block
              icon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              {isPending ? "Đăng ký & nhận tiền ngay" : "Mở aCloud MSS Banking"}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
