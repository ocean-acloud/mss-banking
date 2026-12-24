"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Button, Card, Col, Form, Input, InputNumber, Row, Skeleton, Space, Tag, Typography } from "antd";
import { Download } from "lucide-react";
import type { PublicUser } from "@/lib/types";
import { formatCredits } from "@/lib/format";

interface QrTabProps {
  user: PublicUser;
  notify: (msg: string, type?: "success" | "error" | "info") => void;
}

export default function QrTab({ user, notify }: QrTabProps) {
  const [presetAmount, setPresetAmount] = useState<number | null>(null);
  const [presetMsg, setPresetMsg] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");

  const payloadString = JSON.stringify({
    bank: "aCloud MSS Banking",
    acc: user.accountNumber,
    name: user.displayName,
    email: user.email,
    amount: presetAmount && presetAmount > 0 ? Math.floor(presetAmount) : 0,
    msg: presetMsg.trim(),
  });

  useEffect(() => {
    QRCode.toDataURL(payloadString, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0f172a", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [payloadString]);

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `aCloudQR-${user.accountNumber}.png`;
    link.click();
    notify("Đã tải ảnh mã QR về máy.", "success");
  }

  return (
    <Row gutter={[20, 20]}>
      <Col xs={24} md={12}>
        <Card style={{ textAlign: "center" }}>
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, fontWeight: 600, letterSpacing: 1, textTransform: "uppercase" }}
          >
            aCloudQR • Nhận tiền
          </Typography.Text>
          <Typography.Title level={4} style={{ marginTop: 2, marginBottom: 16 }}>
            aCloud MSS Banking
          </Typography.Title>

          <div className="mx-auto inline-block rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="aCloudQR" className="h-[240px] w-[240px]" />
            ) : (
              <Skeleton.Node active style={{ width: 240, height: 240 }} />
            )}
          </div>

          <div className="mt-4 space-y-1.5">
            <div>
              <Typography.Text strong style={{ fontSize: 16 }}>
                {user.displayName}
              </Typography.Text>
            </div>
            <div>
              <Typography.Text
                copyable={{ text: user.accountNumber, tooltips: ["Sao chép STK", "Đã sao chép"] }}
                className="font-mono-num"
                style={{ fontSize: 14, color: "#0f766e", fontWeight: 600 }}
              >
                {user.accountNumber}
              </Typography.Text>
            </div>
            {(presetAmount || presetMsg.trim()) && (
              <Space wrap size={[6, 6]} style={{ marginTop: 8 }}>
                {presetAmount && presetAmount > 0 && (
                  <Tag color="cyan">{formatCredits(presetAmount)}</Tag>
                )}
                {presetMsg.trim() && <Tag>{presetMsg.trim()}</Tag>}
              </Space>
            )}
          </div>

          <Button
            type="primary"
            icon={<Download className="h-4 w-4" />}
            onClick={downloadQr}
            disabled={!qrDataUrl}
            block
            size="large"
            style={{ marginTop: 20 }}
          >
            Tải ảnh QR về máy
          </Button>
        </Card>
      </Col>

      <Col xs={24} md={12}>
        <Card title="Tùy chỉnh thông tin nhận tiền">
          <Typography.Paragraph type="secondary" style={{ fontSize: 13 }}>
            Nhập sẵn số tiền và lời nhắn để người gửi quét ảnh QR là tự động điền toàn bộ thông tin chuyển khoản.
          </Typography.Paragraph>

          <Form layout="vertical">
            <Form.Item label="Số tiền gợi ý (aCloud Credits)">
              <InputNumber<number>
                min={0}
                step={1000}
                value={presetAmount}
                onChange={(val) => setPresetAmount(val)}
                placeholder="VD: 35.000"
                formatter={(value) =>
                  value ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ""
                }
                parser={(value) => Number((value || "").replace(/\./g, ""))}
                style={{ width: "100%" }}
                size="large"
              />
            </Form.Item>

            <Form.Item label="Lời nhắn đính kèm">
              <Input
                value={presetMsg}
                onChange={(e) => setPresetMsg(e.target.value)}
                placeholder="VD: Trả nợ ly trà sữa hôm qua nhé"
                size="large"
              />
            </Form.Item>
          </Form>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300">
            <strong className="text-slate-800 dark:text-slate-100">Cách sử dụng:</strong> Tải ảnh QR gửi cho người chuyển.
            Ở màn hình <strong>Chuyển tiền</strong>, chọn nút <strong>Quét ảnh QR</strong> để tải ảnh lên và tự động điền thông tin.
          </div>
        </Card>
      </Col>
    </Row>
  );
}
