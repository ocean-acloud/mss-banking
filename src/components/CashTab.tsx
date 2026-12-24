"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Skeleton,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  Upload,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { Banknote, CalendarCheck, Download, Gift, Inbox, Upload as UploadIcon } from "lucide-react";
import CaptchaBox from "./CaptchaBox";
import { formatCredits, formatCreditsFull, formatDateTime } from "@/lib/format";
import { fetchCached, getCached, invalidateCache } from "@/lib/client-cache";
import type { BanknoteRecord, PublicUser } from "@/lib/types";

interface CashTabProps {
  user: PublicUser;
  initialSubTab?: "withdraw" | "deposit" | "rewards";
  onBalanceChanged: () => Promise<void>;
  onBusyChange?: (message: string | null) => void;
  notify: (msg: string, type?: "success" | "error" | "info") => void;
}

const WITHDRAW_PRESETS = [5000, 10000, 20000, 50000, 100000];
const TOPUP_PRESETS = [5000, 10000, 20000, 50000];

export default function CashTab({
  user,
  initialSubTab = "withdraw",
  onBalanceChanged,
  onBusyChange,
  notify,
}: CashTabProps) {
  const [activeSubTab, setActiveSubTab] = useState<"withdraw" | "deposit" | "rewards">(initialSubTab);

  useEffect(() => {
    setActiveSubTab(initialSubTab);
  }, [initialSubTab]);
  // Server-paginated banknotes state
  const [banknotes, setBanknotes] = useState<BanknoteRecord[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);

  // Withdraw banknote PNG state
  const [withdrawAmount, setWithdrawAmount] = useState<number>(20000);
  const [withdrawing, setWithdrawing] = useState(false);
  const [generatedNote, setGeneratedNote] = useState<{
    serial: string;
    amount: number;
    pngBase64: string;
    filename: string;
  } | null>(null);

  // Deposit banknote PNG state (requires CAPTCHA)
  const [depositFile, setDepositFile] = useState<File | null>(null);
  const [depositPreview, setDepositPreview] = useState<string>("");
  const [depositCaptchaId, setDepositCaptchaId] = useState("");
  const [depositCaptchaAns, setDepositCaptchaAns] = useState("");
  const [depositRefresh, setDepositRefresh] = useState(0);
  const [depositing, setDepositing] = useState(false);

  // Daily check-in & limited top-up state
  const [rewardsLoading, setRewardsLoading] = useState(false);
  const [checkedInToday, setCheckedInToday] = useState(false);
  const [topupUsedToday, setTopupUsedToday] = useState(0);
  const [topupDailyLimit, setTopupDailyLimit] = useState(3);

  const [checkinCaptchaId, setCheckinCaptchaId] = useState("");
  const [checkinCaptchaAns, setCheckinCaptchaAns] = useState("");
  const [checkinRefresh, setCheckinRefresh] = useState(0);
  const [checkingIn, setCheckingIn] = useState(false);

  const [topupAmount, setTopupAmount] = useState<number>(20000);
  const [topupMessage, setTopupMessage] = useState("Xin trợ cấp trà sữa từ Ngân hàng Trung ương");
  const [topupCaptchaId, setTopupCaptchaId] = useState("");
  const [topupCaptchaAns, setTopupCaptchaAns] = useState("");
  const [topupRefresh, setTopupRefresh] = useState(0);
  const [toppingUp, setToppingUp] = useState(false);

  const anyBusy = withdrawing || depositing || checkingIn || toppingUp;
  const busyMessage = withdrawing
    ? "Đang tạo tờ tiền mặt PNG..."
    : depositing
    ? "Đang xác minh & nạp tờ tiền..."
    : checkingIn
    ? "Đang điểm danh nhận thưởng..."
    : toppingUp
    ? "Đang xử lý trợ cấp..."
    : null;

  useEffect(() => {
    onBusyChange?.(busyMessage);
  }, [busyMessage, onBusyChange]);

  useEffect(() => {
    return () => {
      onBusyChange?.(null);
    };
  }, [onBusyChange]);

  const loadRewardsStatus = useCallback(async () => {
    setRewardsLoading(true);
    try {
      const res = await fetch("/api/rewards/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setCheckedInToday(Boolean(data.checkedInToday));
      setTopupUsedToday(Number(data.topupUsedToday ?? 0));
      setTopupDailyLimit(Number(data.topupDailyLimit ?? 3));
    } finally {
      setRewardsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSubTab === "rewards") {
      loadRewardsStatus();
    }
  }, [activeSubTab, loadRewardsStatus]);

  async function handleDailyCheckin() {
    if (!checkinCaptchaAns.trim()) {
      notify("Vui lòng nhập mã CAPTCHA để điểm danh.", "error");
      return;
    }
    setCheckingIn(true);
    try {
      const res = await fetch("/api/rewards/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          captchaId: checkinCaptchaId,
          captchaAnswer: checkinCaptchaAns,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Điểm danh thất bại.", "error");
        setCheckinRefresh((n) => n + 1);
        return;
      }
      notify(`Điểm danh thành công! Nhận ngay +${formatCreditsFull(data.amount)}.`, "success");
      setCheckedInToday(true);
      setCheckinRefresh((n) => n + 1);
      invalidateCache("me");
      invalidateCache("transactions:");
      await onBalanceChanged();
    } catch {
      notify("Lỗi kết nối khi điểm danh.", "error");
      setCheckinRefresh((n) => n + 1);
    } finally {
      setCheckingIn(false);
    }
  }

  async function handleFaucetTopup() {
    if (!topupCaptchaAns.trim()) {
      notify("Vui lòng nhập mã CAPTCHA trước khi xin trợ cấp.", "error");
      return;
    }
    setToppingUp(true);
    try {
      const res = await fetch("/api/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: topupAmount,
          captchaId: topupCaptchaId,
          captchaAnswer: topupCaptchaAns,
          message: topupMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Xin trợ cấp thất bại.", "error");
        setTopupRefresh((n) => n + 1);
        return;
      }
      notify(`Đã nhận trợ cấp +${formatCreditsFull(data.amount)}.`, "success");
      setTopupUsedToday(Number(data.usedToday ?? topupUsedToday + 1));
      setTopupDailyLimit(Number(data.dailyLimit ?? topupDailyLimit));
      setTopupRefresh((n) => n + 1);
      invalidateCache("me");
      invalidateCache("transactions:");
      await onBalanceChanged();
    } catch {
      notify("Lỗi kết nối khi xin trợ cấp.", "error");
      setTopupRefresh((n) => n + 1);
    } finally {
      setToppingUp(false);
    }
  }

  const loadBanknotes = useCallback(
    async (nextPage: number, nextSize: number, force = false) => {
      const key = `banknotes:${nextPage}:${nextSize}`;
      const cached = !force ? getCached<{ items: BanknoteRecord[]; total: number }>(key, 30_000) : null;
      if (cached) {
        setBanknotes(cached.items);
        setTotal(cached.total);
        setNotesLoading(false);
        return;
      }
      setNotesLoading(true);
      try {
        const data = await fetchCached(
          key,
          async () => {
            const res = await fetch(
              `/api/banknotes?page=${nextPage}&pageSize=${nextSize}`,
              { cache: "no-store" }
            );
            if (!res.ok) throw new Error("fetch_failed");
            const json = await res.json();
            return {
              items: (json.items || []) as BanknoteRecord[],
              total: Number(json.total ?? 0),
            };
          },
          { ttlMs: 30_000, force }
        );
        setBanknotes(data.items);
        setTotal(data.total);
      } catch {
        notify("Không tải được lịch sử tiền mặt PNG.", "error");
      } finally {
        setNotesLoading(false);
      }
    },
    [notify]
  );

  useEffect(() => {
    loadBanknotes(page, pageSize);
  }, [page, pageSize, loadBanknotes]);

  async function handleWithdraw() {
    if (!withdrawAmount || withdrawAmount < 1000 || withdrawAmount > 500000) {
      notify("Mệnh giá từ 1.000 đến 500.000 aCC.", "error");
      return;
    }
    if (withdrawAmount > user.balance) {
      notify("Số dư không đủ để rút tờ tiền này.", "error");
      return;
    }
    setWithdrawing(true);
    try {
      const res = await fetch("/api/banknotes/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: withdrawAmount }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Rút tiền mặt thất bại", "error");
        return;
      }
      setGeneratedNote({
        serial: data.serial,
        amount: data.amount,
        pngBase64: data.pngBase64,
        filename: data.filename,
      });
      notify(`Đã xuất tờ tiền ${formatCredits(data.amount)}.`, "success");
      invalidateCache("banknotes:");
      invalidateCache("transactions:");
      invalidateCache("me");
      setPage(1);
      await Promise.all([onBalanceChanged(), loadBanknotes(1, pageSize, true)]);
    } catch {
      notify("Lỗi kết nối. Vui lòng thử lại.", "error");
    } finally {
      setWithdrawing(false);
    }
  }

  function downloadGeneratedNote() {
    if (!generatedNote) return;
    const link = document.createElement("a");
    link.href = `data:image/png;base64,${generatedNote.pngBase64}`;
    link.download = generatedNote.filename;
    link.click();
  }

  function handleFilePicked(file: File | null) {
    setDepositFile(file);
    if (!file) {
      setDepositPreview("");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDepositPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function handleDeposit() {
    if (!depositFile) {
      notify("Vui lòng chọn ảnh tờ tiền PNG.", "error");
      return;
    }
    if (!depositCaptchaAns.trim()) {
      notify("Vui lòng nhập mã CAPTCHA trước khi nạp tiền.", "error");
      return;
    }

    setDepositing(true);
    try {
      const fd = new FormData();
      fd.append("file", depositFile);
      fd.append("captchaId", depositCaptchaId);
      fd.append("captchaAnswer", depositCaptchaAns);

      const res = await fetch("/api/banknotes/deposit", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Nạp tiền từ ảnh thất bại", "error");
        setDepositRefresh((n) => n + 1);
        return;
      }

      notify(`Nạp thành công +${formatCreditsFull(data.amount)}.`, "success");
      setDepositFile(null);
      setDepositPreview("");
      setDepositRefresh((n) => n + 1);
      invalidateCache("banknotes:");
      invalidateCache("transactions:");
      invalidateCache("me");
      setPage(1);
      await Promise.all([onBalanceChanged(), loadBanknotes(1, pageSize, true)]);
    } catch {
      notify("Lỗi kết nối khi kiểm tra ảnh tiền.", "error");
      setDepositRefresh((n) => n + 1);
    } finally {
      setDepositing(false);
    }
  }

  const columns: ColumnsType<BanknoteRecord> = useMemo(
    () => [
      {
        title: "Số Serial",
        dataIndex: "serial",
        key: "serial",
        render: (val: string) => (
          <span className="font-mono-num text-xs font-semibold text-teal-800 dark:text-teal-300">
            {val}
          </span>
        ),
      },
      {
        title: "Mệnh giá",
        dataIndex: "amount",
        key: "amount",
        align: "right",
        render: (val: number) => (
          <span className="tabular-nums whitespace-nowrap font-semibold">{formatCredits(val)}</span>
        ),
      },
      {
        title: "Người rút",
        dataIndex: "issuerName",
        key: "issuerName",
        responsive: ["sm"],
      },
      {
        title: "Ngày phát hành",
        dataIndex: "issuedAt",
        key: "issuedAt",
        responsive: ["md"],
        render: (val: string) => (
          <span className="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(val)}</span>
        ),
      },
      {
        title: "Trạng thái",
        dataIndex: "status",
        key: "status",
        align: "center",
        render: (status: BanknoteRecord["status"]) =>
          status === "UNREDEEMED" ? (
            <Tag color="success">Chưa sử dụng</Tag>
          ) : (
            <Tag>Đã nạp</Tag>
          ),
      },
    ],
    []
  );

  return (
    <Card>
      <Tabs
        activeKey={activeSubTab}
        onChange={(k) => {
          if (!anyBusy) setActiveSubTab(k as "withdraw" | "deposit" | "rewards");
        }}
        items={[
          {
            key: "withdraw",
            disabled: anyBusy,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Banknote className="h-4 w-4" />
                Rút tiền mặt (PNG)
              </span>
            ),
            children: (
              <div className="flex flex-col gap-5 pt-2">
                <Typography.Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 0 }}>
                  Số tiền rút sẽ được trừ khỏi số dư và tạo thành 1 tờ tiền ảnh PNG có mã bảo mật riêng. Mỗi tờ chỉ nạp lại được duy nhất 1 lần.
                </Typography.Paragraph>

                <Form layout="vertical" disabled={withdrawing || anyBusy} onFinish={handleWithdraw}>
                  <Form.Item label="Chọn nhanh mệnh giá">
                    <Space wrap>
                      {WITHDRAW_PRESETS.map((amt) => (
                        <Button
                          key={amt}
                          type={withdrawAmount === amt ? "primary" : "default"}
                          disabled={anyBusy}
                          onClick={() => setWithdrawAmount(amt)}
                        >
                          {formatCredits(amt)}
                        </Button>
                      ))}
                    </Space>
                  </Form.Item>

                  <Form.Item
                    label={`Mệnh giá (Số dư hiện có: ${formatCredits(user.balance)})`}
                    style={{ marginBottom: 0 }}
                  >
                    <Space.Compact style={{ width: "100%", maxWidth: 520 }}>
                      <InputNumber<number>
                        min={1000}
                        max={500000}
                        step={1000}
                        value={withdrawAmount}
                        onChange={(v) => setWithdrawAmount(v || 0)}
                        formatter={(value) =>
                          value ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ""
                        }
                        parser={(value) => Number((value || "").replace(/\./g, ""))}
                        style={{ width: "100%" }}
                        size="large"
                      />
                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        loading={withdrawing}
                      >
                        Rút tiền PNG
                      </Button>
                    </Space.Compact>
                  </Form.Item>
                </Form>

                {generatedNote && (
                  <Card
                    size="small"
                    title={`Tờ tiền đã xuất • Serial: ${generatedNote.serial}`}
                    extra={
                      <Button
                        type="primary"
                        size="small"
                        icon={<Download className="h-3.5 w-3.5" />}
                        onClick={downloadGeneratedNote}
                      >
                        Tải ảnh PNG
                      </Button>
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`data:image/png;base64,${generatedNote.pngBase64}`}
                      alt={`Tờ tiền ${generatedNote.serial}`}
                      className="w-full rounded-lg border border-slate-200 shadow-sm"
                    />
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: 12, display: "block", marginTop: 8 }}
                    >
                      Lưu giữ file PNG gốc (không nén ảnh) để có thể nạp lại ở mục Nạp từ ảnh tiền mặt.
                    </Typography.Text>
                  </Card>
                )}

                <div>
                  <Typography.Title level={5} style={{ marginBottom: 12 }}>
                    Lịch sử tờ tiền của bạn
                  </Typography.Title>
                  {notesLoading && banknotes.length === 0 ? (
                    <Skeleton active paragraph={{ rows: 4 }} />
                  ) : (
                    <Table<BanknoteRecord>
                      rowKey="id"
                      columns={columns}
                      dataSource={banknotes}
                      loading={notesLoading}
                      size="middle"
                      pagination={{
                        current: page,
                        pageSize,
                        total,
                        showSizeChanger: true,
                        pageSizeOptions: [5, 10, 20],
                        showTotal: (t) => `Tổng ${t} tờ tiền`,
                        onChange: (nextPage, nextSize) => {
                          setPage(nextSize !== pageSize ? 1 : nextPage);
                          setPageSize(nextSize);
                        },
                      }}
                      scroll={{ x: 520 }}
                      locale={{ emptyText: "Chưa có tờ tiền PNG nào." }}
                    />
                  )}
                </div>
              </div>
            ),
          },
          {
            key: "deposit",
            disabled: anyBusy,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <UploadIcon className="h-4 w-4" />
                Nạp từ ảnh tiền mặt
              </span>
            ),
            children: (
              <Form
                layout="vertical"
                disabled={depositing || anyBusy}
                onFinish={handleDeposit}
              >
                <div className="flex flex-col gap-5 pt-2">
                <Alert
                  type="info"
                  showIcon
                  title="Tải đúng ảnh tiền mặt PNG của aCloud MSS Banking và giải CAPTCHA để nạp tiền. Mỗi tờ tiền chỉ nạp được 1 lần."
                />

                <Form.Item label="Ảnh tờ tiền (.png)" style={{ marginBottom: 0 }}>
                  <Upload.Dragger
                    accept="image/png,image/*"
                    maxCount={1}
                    disabled={depositing || anyBusy}
                    showUploadList={false}
                    beforeUpload={(file) => {
                      handleFilePicked(file);
                      return false;
                    }}
                  >
                    {depositPreview ? (
                      <div className="flex flex-col items-center gap-2 py-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={depositPreview}
                          alt="Xem trước tờ tiền"
                          className="mx-auto max-h-44 rounded-lg border border-slate-200"
                        />
                        <div className="text-xs font-medium text-teal-800 dark:text-teal-300">
                          {depositFile?.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Bấm hoặc kéo thả để đổi ảnh khác
                        </div>
                      </div>
                    ) : (
                      <div className="py-4">
                        <Inbox className="mx-auto mb-2 h-8 w-8 text-teal-700 dark:text-teal-400" />
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                          Bấm hoặc kéo thả ảnh tờ tiền vào đây
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Hỗ trợ file ảnh PNG gốc (tối đa 10MB)
                        </p>
                      </div>
                    )}
                  </Upload.Dragger>
                </Form.Item>

                <CaptchaBox
                  refreshSignal={depositRefresh}
                  answer={depositCaptchaAns}
                  onAnswerChange={setDepositCaptchaAns}
                  onCaptchaIdChange={setDepositCaptchaId}
                  disabled={depositing || anyBusy}
                />

                <Button
                  type="primary"
                  htmlType="submit"
                  size="large"
                  block
                  loading={depositing}
                  disabled={!depositFile || anyBusy}
                >
                  Xác minh và nạp tiền
                </Button>
                </div>
              </Form>
            ),
          },
          {
            key: "rewards",
            disabled: anyBusy,
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Gift className="h-4 w-4" />
                Điểm danh &amp; Trợ cấp
              </span>
            ),
            children: rewardsLoading ? (
              <div className="pt-2">
                <Skeleton active paragraph={{ rows: 6 }} />
              </div>
            ) : (
              <div className="flex flex-col gap-5 pt-2">
                {/* 1. Daily Check-in */}
                <Card
                  size="small"
                  title={
                    <Space size={6}>
                      <CalendarCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                      <span>Điểm danh nhận lương mỗi ngày (5.000 – 20.000 aCC)</span>
                    </Space>
                  }
                  extra={
                    checkedInToday ? (
                      <Tag color="default">Đã nhận hôm nay</Tag>
                    ) : (
                      <Tag color="success">Chưa điểm danh</Tag>
                    )
                  }
                >
                  {checkedInToday ? (
                    <Alert
                      type="success"
                      showIcon
                      title="Bạn đã điểm danh nhận lương hôm nay rồi. Quay lại vào ngày mai nhé!"
                    />
                  ) : (
                    <Form
                      layout="vertical"
                      disabled={checkingIn || anyBusy}
                      onFinish={handleDailyCheckin}
                    >
                      <div className="flex flex-col gap-4">
                      <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                        Giải CAPTCHA để quay thưởng ngẫu nhiên từ 5.000 đến 20.000 aCloud Credits mỗi ngày.
                      </Typography.Text>

                      <CaptchaBox
                        refreshSignal={checkinRefresh}
                        answer={checkinCaptchaAns}
                        onAnswerChange={setCheckinCaptchaAns}
                        onCaptchaIdChange={setCheckinCaptchaId}
                        disabled={checkingIn || anyBusy}
                      />

                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={checkingIn}
                        disabled={anyBusy}
                      >
                        Điểm danh nhận thưởng ngay
                      </Button>
                      </div>
                    </Form>
                  )}
                </Card>

                {/* 2. Daily-Limited Faucet Top-up */}
                <Card
                  size="small"
                  title={
                    <Space size={6}>
                      <Gift className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <span>Xin trợ cấp khẩn cấp (1.000 – 50.000 aCC)</span>
                    </Space>
                  }
                  extra={
                    <Tag color={topupUsedToday >= topupDailyLimit ? "error" : "cyan"}>
                      Còn {Math.max(0, topupDailyLimit - topupUsedToday)}/{topupDailyLimit} lượt hôm nay
                    </Tag>
                  }
                >
                  {topupUsedToday >= topupDailyLimit ? (
                    <Alert
                      type="warning"
                      showIcon
                      title="Bạn đã dùng hết 3 lượt xin trợ cấp hôm nay. Quay lại vào ngày mai nhé!"
                    />
                  ) : (
                    <Form
                      layout="vertical"
                      disabled={toppingUp || anyBusy}
                      onFinish={handleFaucetTopup}
                    >
                      <div className="flex flex-col gap-4">
                      <Form.Item label="Chọn nhanh số tiền" style={{ marginBottom: 0 }}>
                        <Space wrap>
                          {TOPUP_PRESETS.map((amt) => (
                            <Button
                              key={amt}
                              type={topupAmount === amt ? "primary" : "default"}
                              disabled={anyBusy}
                              onClick={() => setTopupAmount(amt)}
                            >
                              +{formatCredits(amt)}
                            </Button>
                          ))}
                        </Space>
                      </Form.Item>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Form.Item label="Số tiền (1.000 – 50.000)" style={{ marginBottom: 0 }}>
                          <InputNumber<number>
                            min={1000}
                            max={50000}
                            step={1000}
                            value={topupAmount}
                            onChange={(v) => setTopupAmount(v || 0)}
                            formatter={(value) =>
                              value ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ""
                            }
                            parser={(value) => Number((value || "").replace(/\./g, ""))}
                            style={{ width: "100%" }}
                            size="large"
                          />
                        </Form.Item>

                        <Form.Item label="Ghi chú" style={{ marginBottom: 0 }}>
                          <Input
                            value={topupMessage}
                            onChange={(e) => setTopupMessage(e.target.value)}
                            size="large"
                          />
                        </Form.Item>
                      </div>

                      <CaptchaBox
                        refreshSignal={topupRefresh}
                        answer={topupCaptchaAns}
                        onAnswerChange={setTopupCaptchaAns}
                        onCaptchaIdChange={setTopupCaptchaId}
                        disabled={toppingUp || anyBusy}
                      />

                      <Button
                        type="primary"
                        htmlType="submit"
                        size="large"
                        block
                        loading={toppingUp}
                        disabled={anyBusy}
                      >
                        Nhận trợ cấp +{formatCredits(topupAmount)}
                      </Button>
                      </div>
                    </Form>
                  )}
                </Card>
              </div>
            ),
          },
        ]}
      />
    </Card>
  );
}
