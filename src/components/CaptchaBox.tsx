"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Input, Skeleton, Typography } from "antd";
import { RefreshCw, ShieldCheck } from "lucide-react";

interface CaptchaBoxProps {
  refreshSignal: number;
  answer: string;
  onAnswerChange: (val: string) => void;
  onCaptchaIdChange: (id: string) => void;
  disabled?: boolean;
}

export default function CaptchaBox({
  refreshSignal,
  answer,
  onAnswerChange,
  onCaptchaIdChange,
  disabled,
}: CaptchaBoxProps) {
  const [svgDataUrl, setSvgDataUrl] = useState<string>("");
  const [prompt, setPrompt] = useState<string>("Đang tải mã xác thực...");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const loadCaptcha = useCallback(async () => {
    setLoading(true);
    setError("");
    onAnswerChange("");
    try {
      const res = await fetch("/api/captcha", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Không tải được mã xác thực");
        return;
      }
      setSvgDataUrl(data.svgDataUrl);
      setPrompt(data.prompt);
      onCaptchaIdChange(data.captchaId);
    } catch {
      setError("Lỗi kết nối khi tải mã xác thực");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadCaptcha();
  }, [loadCaptcha, refreshSignal]);

  const locked = Boolean(disabled) || loading;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <span>Mã xác thực bảo mật (CAPTCHA)</span>
        </div>
        <Button
          size="small"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          loading={loading}
          disabled={locked}
          onClick={loadCaptcha}
        >
          Đổi mã
        </Button>
      </div>

      <Typography.Text type="secondary" style={{ fontSize: 12, display: "block", marginBottom: 10 }}>
        {prompt}
      </Typography.Text>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex h-[74px] w-[220px] shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-600">
          {svgDataUrl && !loading ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={svgDataUrl}
              alt="Mã xác thực CAPTCHA"
              className="h-full w-full object-cover select-none"
            />
          ) : (
            <Skeleton.Node active style={{ width: 220, height: 74 }} />
          )}
        </div>

        <Input
          size="large"
          value={answer}
          onChange={(e) => onAnswerChange(e.target.value)}
          disabled={locked}
          placeholder="Nhập kết quả"
          autoComplete="off"
          className="font-mono-num font-semibold uppercase"
        />
      </div>

      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 12 }} />}
    </div>
  );
}
