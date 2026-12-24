"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Alert,
  App,
  Avatar,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Grid,
  Input,
  InputNumber,
  Layout,
  Modal,
  Popconfirm,
  Result,
  Row,
  Segmented,
  Skeleton,
  Space,
  Spin,
  Statistic,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  Upload,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Home,
  Landmark,
  LogOut,
  MessageSquare,
  QrCode,
  RefreshCw,
  ScanLine,
  Send,
  Undo2,
  Upload as UploadIcon,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { fetchCached, getCached, invalidateCache } from "@/lib/client-cache";
import {
  formatCredits,
  formatCreditsFull,
  formatDateTime,
  FUNNY_MESSAGE_PRESETS,
  getBalanceRank,
} from "@/lib/format";
import type {
  DirectoryUser,
  PendingTransferRecord,
  PublicUser,
  TransactionRecord,
  TransactionStatus,
} from "@/lib/types";
import AuthScreen from "./AuthScreen";
import ThemeSwitcher from "./ThemeSwitcher";

const TabSkeleton = () => (
  <Card>
    <Skeleton active paragraph={{ rows: 5 }} />
  </Card>
);

const QrTab = dynamic(() => import("./QrTab"), {
  loading: () => <TabSkeleton />,
  ssr: false,
});

const CashTab = dynamic(() => import("./CashTab"), {
  loading: () => <TabSkeleton />,
  ssr: false,
});

const TeamsPreviewModal = dynamic(() => import("./TeamsPreviewModal"), {
  ssr: false,
});

type TabId = "home" | "transfer" | "qr" | "cash";
type TxFilterType = "ALL" | "TRANSFER" | "CASH";

interface BankAppProps {
  initialConfigured: boolean;
  initialUser: PublicUser | null;
  initialAuthError?: string;
  initialAuthMode?: "login" | "register" | "forgot";
  initialAuthEmail?: string;
}

interface ReceiptData {
  txCode: string;
  status?: TransactionStatus;
  pending?: boolean;
  senderName: string;
  senderAccount: string;
  recipientName: string;
  recipientAccount: string;
  amount: number;
  balanceAfter?: number | null;
  message: string;
  createdAt: string;
  webhookStatus?: string | null;
}

const RANK_TAG_COLOR: Record<string, string> = {
  "Tỷ phú Đám Mây": "gold",
  "Đại gia aCloud": "cyan",
  "Chủ tịch ngầm": "green",
  "Dân văn phòng": "blue",
  "Sắp hết máu": "orange",
  "Còn cái nịt": "red",
};

function FullAppSkeleton() {
  return (
    <div className="min-h-screen bg-[var(--app-bg)]">
      <div className="h-16 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
          <Skeleton.Input active size="small" style={{ width: 140 }} />
          <div className="hidden gap-4 md:flex">
            <Skeleton.Button active size="small" style={{ width: 84 }} />
            <Skeleton.Button active size="small" style={{ width: 84 }} />
            <Skeleton.Button active size="small" style={{ width: 72 }} />
          </div>
          <Skeleton.Avatar active size={32} />
        </div>
      </div>

      <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 pt-6 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-2">
            <Skeleton.Input active size="small" style={{ width: 200 }} />
            <Skeleton.Input active size="small" style={{ width: 260, height: 14 }} />
          </div>
          <Skeleton.Button active style={{ width: 96 }} />
        </div>

        <Card style={{ background: "#0f766e", borderColor: "#0d655e" }}>
          <Skeleton active paragraph={{ rows: 2 }} title={{ width: 180 }} />
        </Card>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Skeleton.Button active block style={{ height: 48 }} />
          <Skeleton.Button active block style={{ height: 48 }} />
          <Skeleton.Button active block style={{ height: 48 }} />
          <Skeleton.Button active block style={{ height: 48 }} />
        </div>

        <Card>
          <Skeleton active paragraph={{ rows: 5 }} />
        </Card>
      </div>
    </div>
  );
}

export default function BankApp({
  initialConfigured,
  initialUser,
  initialAuthError,
  initialAuthMode = "login",
  initialAuthEmail = "",
}: BankAppProps) {
  const { message: antMessage } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isDesktop = Boolean(screens.md);
  const showUserName = Boolean(screens.lg);

  const [configured] = useState(initialConfigured);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(initialUser);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [cashSubTab, setCashSubTab] = useState<"withdraw" | "deposit">("withdraw");
  const [copiedAcc, setCopiedAcc] = useState(false);

  // Server-paginated transactions + pending transfers
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txPage, setTxPage] = useState(1);
  const [txPageSize, setTxPageSize] = useState(10);
  const [txTotal, setTxTotal] = useState(0);
  const [txFilter, setTxFilter] = useState<TxFilterType>("ALL");
  const [pendingTransfers, setPendingTransfers] = useState<PendingTransferRecord[]>([]);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // Transfer state
  const [toAccount, setToAccount] = useState("");
  const [lookupResult, setLookupResult] = useState<DirectoryUser | null>(null);
  const [transferAmount, setTransferAmount] = useState<number>(10000);
  const [transferMsg, setTransferMsg] = useState(FUNNY_MESSAGE_PRESETS[0]);
  const [notifyTeams, setNotifyTeams] = useState(true);
  const [transferring, setTransferring] = useState(false);
  const [scanningQr, setScanningQr] = useState(false);
  const [childBusyMessage, setChildBusyMessage] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  );
  const [teamsPreviewOpen, setTeamsPreviewOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  // Rotate idempotency key whenever the user edits transfer parameters
  useEffect(() => {
    setIdempotencyKey(
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`
    );
  }, [toAccount, transferAmount, transferMsg]);

  const isTargetValidEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toAccount.trim());
  const isUnregisteredEmail =
    isTargetValidEmail &&
    !lookupResult &&
    user !== null &&
    toAccount.trim().toLowerCase() !== user.email.toLowerCase();

  const notify = useCallback(
    (msg: string, type: "success" | "error" | "info" = "info") => {
      if (type === "success") antMessage.success(msg);
      else if (type === "error") antMessage.error(msg);
      else antMessage.info(msg);
    },
    [antMessage]
  );

  const loadTransactions = useCallback(
    async (page: number, pageSize: number, filter: TxFilterType, force = false) => {
      const cacheKey = `transactions:${page}:${pageSize}:${filter}`;
      const cached = !force
        ? getCached<{ items: TransactionRecord[]; total: number }>(cacheKey, 20_000)
        : null;
      if (cached) {
        setTransactions(cached.items);
        setTxTotal(cached.total);
        setTxLoading(false);
        return;
      }

      setTxLoading(true);
      try {
        const data = await fetchCached(
          cacheKey,
          async () => {
            const res = await fetch(
              `/api/transactions?page=${page}&pageSize=${pageSize}&type=${filter}`,
              { cache: "no-store" }
            );
            if (!res.ok) {
              if (res.status === 401) return { items: [], total: 0 };
              throw new Error("tx_fetch_failed");
            }
            const json = await res.json();
            return {
              items: (json.items || []) as TransactionRecord[],
              total: Number(json.total ?? 0),
            };
          },
          { ttlMs: 20_000, force }
        );
        setTransactions(data.items);
        setTxTotal(data.total);
      } catch {
        notify("Không tải được lịch sử giao dịch.", "error");
      } finally {
        setTxLoading(false);
      }
    },
    [notify]
  );

  const loadPendingTransfers = useCallback(async (force = false) => {
    try {
      const data = await fetchCached<{ items: PendingTransferRecord[] }>(
        "pending_transfers",
        async () => {
          const res = await fetch("/api/transfers/pending", { cache: "no-store" });
          if (!res.ok) return { items: [] };
          const json = await res.json();
          return { items: (json.items || []) as PendingTransferRecord[] };
        },
        { ttlMs: 15_000, force }
      );
      setPendingTransfers(data.items);
    } catch {
      // silent
    }
  }, []);

  // Parallel boot fetch (eliminates /api/me -> /api/transactions waterfall)
  const loadMe = useCallback(
    async (isManual = false) => {
      if (!configured) {
        setLoading(false);
        return;
      }
      if (isManual) {
        setRefreshing(true);
        invalidateCache("me");
        invalidateCache("transactions:");
        invalidateCache("pending_transfers");
      }
      try {
        const [meResult] = await Promise.all([
          fetchCached<{ user: PublicUser | null; directory: DirectoryUser[] }>(
            "me",
            async () => {
              const res = await fetch("/api/me", { cache: "no-store" });
              if (res.status === 401) return { user: null, directory: [] };
              const json = await res.json();
              return {
                user: (json.user || null) as PublicUser | null,
                directory: (json.directory || []) as DirectoryUser[],
              };
            },
            { ttlMs: 15_000, force: isManual }
          ),
          loadTransactions(txPage, txPageSize, txFilter, isManual),
          loadPendingTransfers(isManual),
        ]);

        if (meResult.user) {
          setUser(meResult.user);
          setDirectory(meResult.directory);
        } else {
          setUser(null);
          invalidateCache();
        }
      } catch {
        notify("Không tải được dữ liệu tài khoản.", "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [configured, notify, loadTransactions, loadPendingTransfers, txPage, txPageSize, txFilter]
  );

  useEffect(() => {
    if (configured && initialUser) {
      loadMe();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configured, initialUser]);

  useEffect(() => {
    if (!user) return;
    loadTransactions(txPage, txPageSize, txFilter);
  }, [user?.id, txPage, txPageSize, txFilter, loadTransactions]);

  // Recipient lookup
  useEffect(() => {
    const trimmed = toAccount.trim();
    if (!trimmed) {
      setLookupResult(null);
      return;
    }
    const foundLocal = directory.find(
      (d) =>
        d.accountNumber.toLowerCase() === trimmed.toLowerCase() ||
        d.email.toLowerCase() === trimmed.toLowerCase()
    );
    if (foundLocal) {
      setLookupResult(foundLocal);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/accounts/lookup?accountNumber=${encodeURIComponent(trimmed)}`
        );
        if (!res.ok) {
          setLookupResult(null);
          return;
        }
        const data = await res.json();
        setLookupResult(data.account || null);
      } catch {
        setLookupResult(null);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [toAccount, directory]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
      invalidateCache();
      setUser(null);
      setTransactions([]);
      setPendingTransfers([]);
      setTxTotal(0);
      setTxPage(1);
      setActiveTab("home");
      notify("Đã đăng xuất.", "info");
    } finally {
      setLoggingOut(false);
    }
  }

  function handleCopyAccount() {
    if (!user) return;
    navigator.clipboard.writeText(user.accountNumber);
    setCopiedAcc(true);
    notify("Đã sao chép số tài khoản.", "success");
    setTimeout(() => setCopiedAcc(false), 1800);
  }

  // Dynamically import jsQR only when user actually uploads a QR image
  async function handleScanQrFile(file: File) {
    setScanningQr(true);
    try {
      const [{ default: jsQR }, bitmap] = await Promise.all([
        import("jsqr"),
        createImageBitmap(file),
      ]);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const qr = jsQR(imgData.data, imgData.width, imgData.height);
      if (!qr || !qr.data) {
        notify("Không đọc được mã QR trong ảnh này.", "error");
        return;
      }

      try {
        const parsed = JSON.parse(qr.data) as {
          acc?: string;
          email?: string;
          amount?: number;
          msg?: string;
        };
        if (parsed.acc) setToAccount(parsed.acc);
        if (parsed.amount && parsed.amount > 0) setTransferAmount(parsed.amount);
        if (parsed.msg) setTransferMsg(parsed.msg);
        notify("Đã đọc thông tin từ mã QR.", "success");
      } catch {
        setToAccount(qr.data.trim());
        notify("Đã điền nội dung mã QR.", "success");
      }
    } catch {
      notify("Không thể đọc file ảnh QR.", "error");
    } finally {
      setScanningQr(false);
    }
  }

  async function handleTransfer() {
    const amount = Math.floor(Number(transferAmount || 0));
    if (!toAccount.trim()) {
      notify("Vui lòng nhập số tài khoản hoặc email người nhận.", "error");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      notify("Số tiền chuyển phải lớn hơn 0 aCC.", "error");
      return;
    }

    setTransferring(true);
    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toAccountNumber: toAccount.trim(),
          amount,
          message: transferMsg.trim(),
          notifyTeams,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Chuyển tiền thất bại.", "error");
        return;
      }

      let statusText: string | null = null;
      if (data.notifyResult) {
        if (data.notifyResult.sent) statusText = "Đã gửi thông báo lên Microsoft Teams";
        else if (data.notifyResult.skipped) statusText = "Chưa bật thông báo Teams";
        else statusText = `Chưa gửi được lên Teams (${data.notifyResult.error})`;
      }

      setReceipt({
        txCode: data.txCode,
        status: data.pending ? "PENDING" : "COMPLETED",
        pending: Boolean(data.pending),
        senderName: data.senderName,
        senderAccount: data.senderAccount,
        recipientName: data.recipientName,
        recipientAccount: data.recipientAccount,
        amount: data.amount,
        balanceAfter: data.newBalance,
        message: data.message,
        createdAt: data.createdAt,
        webhookStatus: statusText,
      });

      notify(
        data.pending
          ? `Đã giữ ${formatCreditsFull(data.amount)} chờ ${data.recipientEmail} đăng ký nhận.`
          : `Chuyển thành công ${formatCreditsFull(data.amount)}.`,
        "success"
      );
      setIdempotencyKey(
        typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
      );
      invalidateCache("me");
      invalidateCache("transactions:");
      invalidateCache("pending_transfers");
      setTxPage(1);
      await loadMe(true);
    } catch {
      notify("Lỗi kết nối khi chuyển khoản.", "error");
    } finally {
      setTransferring(false);
    }
  }

  async function handleCancelPending(pendingId: number) {
    setCancellingId(pendingId);
    try {
      const res = await fetch(`/api/transfers/pending/${pendingId}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Không thể huỷ giao dịch.", "error");
        return;
      }
      notify(`Đã huỷ và hoàn lại +${formatCreditsFull(data.refundedAmount)}.`, "success");
      invalidateCache("me");
      invalidateCache("transactions:");
      invalidateCache("pending_transfers");
      await loadMe(true);
    } catch {
      notify("Lỗi kết nối khi huỷ giao dịch.", "error");
    } finally {
      setCancellingId(null);
    }
  }

  const navItems = useMemo(
    () => [
      { key: "home" as TabId, label: "Tổng quan", shortLabel: "Tổng quan", icon: <Home className="h-4 w-4" /> },
      { key: "transfer" as TabId, label: "Chuyển tiền", shortLabel: "Chuyển tiền", icon: <Send className="h-4 w-4" /> },
      { key: "qr" as TabId, label: "Mã QR", shortLabel: "Mã QR", icon: <QrCode className="h-4 w-4" /> },
      { key: "cash" as TabId, label: "Tiền mặt", shortLabel: "Tiền mặt", icon: <Banknote className="h-4 w-4" /> },
    ],
    []
  );

  const txColumns: ColumnsType<TransactionRecord> = useMemo(
    () => [
      {
        title: "Giao dịch",
        key: "desc",
        ellipsis: true,
        render: (_, tx) => {
          const isIn = tx.direction === "IN";
          const label =
            tx.type === "WELCOME"
              ? "Quà chào mừng mở tài khoản"
              : tx.type === "DAILY_CHECKIN"
              ? "Điểm danh nhận lương hàng ngày"
              : tx.type === "FAUCET_TOPUP"
              ? "Nạp trợ cấp aCloud Credits"
              : tx.type === "CASH_WITHDRAW"
              ? "Rút tiền mặt PNG"
              : tx.type === "CASH_DEPOSIT"
              ? "Nạp tiền từ ảnh PNG"
              : tx.type === "PENDING_SEND"
              ? `Gửi chờ tới ${tx.toName || tx.recipientEmailHint || "email"}`
              : tx.type === "PENDING_CLAIM"
              ? `Nhận tiền chờ từ ${tx.fromName || "Tài khoản nội bộ"}`
              : tx.type === "PENDING_REFUND"
              ? "Hoàn tiền huỷ lệnh chờ"
              : isIn
              ? `Nhận từ ${tx.fromName || "Tài khoản nội bộ"}`
              : `Chuyển tới ${tx.toName || "Tài khoản nội bộ"}`;

          const statusTag =
            tx.status === "PENDING" ? (
              <Tag color="warning" style={{ marginInlineStart: 6, marginInlineEnd: 0, fontSize: 10 }}>
                Chờ nhận
              </Tag>
            ) : tx.status === "CANCELLED" ? (
              <Tag color="default" style={{ marginInlineStart: 6, marginInlineEnd: 0, fontSize: 10 }}>
                Đã huỷ
              </Tag>
            ) : null;

          return (
            <div className="flex w-full min-w-0 items-center gap-2.5 overflow-hidden">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${
                  tx.status === "PENDING"
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                    : isIn
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                    : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400"
                }`}
              >
                {tx.status === "PENDING" ? (
                  <Clock className="h-4 w-4" />
                ) : isIn ? (
                  <ArrowDownLeft className="h-4 w-4" />
                ) : (
                  <ArrowUpRight className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <div className="flex items-center truncate text-xs font-semibold text-slate-900 sm:text-sm dark:text-slate-100">
                  <span className="truncate">{label}</span>
                  {statusTag}
                </div>
                <div className="truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                  {tx.message || tx.txCode}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-400 sm:hidden dark:text-slate-500">
                  {formatDateTime(tx.createdAt)}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        title: "Thời gian",
        dataIndex: "createdAt",
        key: "createdAt",
        responsive: ["sm"],
        width: 150,
        render: (val: string) => (
          <span className="text-xs text-slate-500 dark:text-slate-400">{formatDateTime(val)}</span>
        ),
      },
      {
        title: "Số tiền",
        key: "amount",
        align: "right",
        width: isDesktop ? 130 : 108,
        render: (_, tx) => {
          const isIn = tx.direction === "IN";
          return (
            <div className="flex flex-col items-end leading-tight">
              <span
                className={`tabular-nums whitespace-nowrap text-xs font-bold sm:text-sm ${
                  tx.status === "CANCELLED"
                    ? "text-slate-400 line-through dark:text-slate-500"
                    : isIn
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-slate-900 dark:text-slate-100"
                }`}
              >
                {isIn ? "+" : "-"}
                {formatCredits(tx.amount)}
              </span>
              {tx.balanceAfter !== null && (
                <span className="mt-0.5 tabular-nums whitespace-nowrap text-[10px] text-slate-400 dark:text-slate-500">
                  SD: {formatCredits(tx.balanceAfter, false)}
                </span>
              )}
            </div>
          );
        },
      },
    ],
    [isDesktop]
  );

  const globalBusyMessage = loggingOut
    ? "Đang đăng xuất..."
    : transferring
    ? "Đang xử lý chuyển khoản..."
    : cancellingId !== null
    ? "Đang huỷ giao dịch & hoàn tiền..."
    : scanningQr
    ? "Đang đọc mã QR..."
    : childBusyMessage
    ? childBusyMessage
    : refreshing
    ? "Đang đồng bộ dữ liệu..."
    : null;
  const isGlobalBusy = Boolean(globalBusyMessage);

  if (loading) {
    return <FullAppSkeleton />;
  }

  if (!configured || !user) {
    return (
      <AuthScreen
        configured={configured}
        onAuthenticated={() => loadMe(true)}
        initialError={initialAuthError}
        initialMode={initialAuthMode}
        initialEmail={initialAuthEmail}
      />
    );
  }

  const rank = getBalanceRank(user.balance);

  return (
    <Layout style={{ minHeight: "100vh", background: "var(--app-bg)" }}>
      <Spin fullscreen spinning={isGlobalBusy} description={globalBusyMessage || undefined} />
      {/* Clean Responsive Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-16 w-full border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            disabled={isGlobalBusy}
            onClick={() => {
              if (!isGlobalBusy) setActiveTab("home");
            }}
            className="flex shrink-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 text-white">
              <Landmark className="h-5 w-5" />
            </div>
            <div className="flex flex-col text-left leading-tight">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                aCloud MSS
              </span>
              <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                Banking
              </span>
            </div>
          </button>

          {isDesktop && (
            <nav className="flex h-full items-center gap-1">
              {navItems.map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isGlobalBusy}
                    onClick={() => {
                      if (!isGlobalBusy) setActiveTab(item.key);
                    }}
                    className={`relative flex h-full cursor-pointer items-center gap-2 whitespace-nowrap border-0 bg-transparent px-3.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      active
                        ? "text-teal-700 dark:text-teal-400"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {active && (
                      <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-teal-700 dark:bg-teal-400" />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          <div className="flex shrink-0 items-center gap-2">
            {showUserName && (
              <div className="mr-1 flex items-center gap-2">
                <Avatar size={32} style={{ backgroundColor: user.avatarColor }}>
                  {user.displayName.charAt(0).toUpperCase()}
                </Avatar>
                <span className="max-w-[130px] truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {user.displayName}
                </span>
              </div>
            )}
            <ThemeSwitcher />
            <Tooltip title="Đăng xuất">
              <Button
                size="small"
                icon={<LogOut className="h-3.5 w-3.5" />}
                loading={loggingOut}
                disabled={isGlobalBusy}
                onClick={handleLogout}
              >
                {isDesktop ? "Đăng xuất" : null}
              </Button>
            </Tooltip>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <Layout.Content
        className="mx-auto w-full max-w-5xl px-4 pt-6 sm:px-6"
        style={{ paddingBottom: isDesktop ? 40 : 96 }}
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Typography.Title level={4} style={{ margin: 0 }}>
              {activeTab === "home" && `Xin chào, ${user.displayName}`}
              {activeTab === "transfer" && "Chuyển tiền"}
              {activeTab === "qr" && "Mã QR nhận tiền"}
              {activeTab === "cash" && "Tiền mặt PNG"}
            </Typography.Title>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {activeTab === "home"
                ? rank.description
                : "aCloud MSS Banking • Giao dịch tức thì, miễn phí"}
            </Typography.Text>
          </div>

          <Button
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            loading={refreshing}
            disabled={isGlobalBusy}
            onClick={() => loadMe(true)}
          >
            Làm mới
          </Button>
        </div>

        {/* HOME TAB */}
        {activeTab === "home" && (
          <div className="flex flex-col gap-5">
            <Card
              style={{
                background: "#0f766e",
                borderColor: "#0d655e",
              }}
              styles={{ body: { padding: "24px 28px" } }}
            >
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                <div>
                  <Space size={8} wrap>
                    <span className="text-xs font-semibold uppercase tracking-wider text-teal-100">
                      Tài khoản thanh toán
                    </span>
                    <Tag color={RANK_TAG_COLOR[rank.title] || "default"} style={{ margin: 0 }}>
                      {rank.emoji} {rank.title}
                    </Tag>
                  </Space>

                  <div className="mt-3">
                    <Statistic
                      value={user.balance}
                      groupSeparator="."
                      suffix={
                        <span className="text-sm font-medium text-teal-100 sm:text-base">
                          aCloud Credits
                        </span>
                      }
                      styles={{
                        content: {
                          color: "#ffffff",
                          fontSize: isDesktop ? 36 : 30,
                          fontWeight: 700,
                          fontVariantNumeric: "tabular-nums",
                        },
                      }}
                    />
                  </div>
                </div>

                <div className="inline-flex flex-col self-start rounded-lg border border-white/15 bg-white/10 px-4 py-3">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-teal-100">
                    Số tài khoản
                  </span>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-mono-num text-base font-bold text-white">
                      {user.accountNumber}
                    </span>
                    <Tooltip title={copiedAcc ? "Đã sao chép" : "Sao chép STK"}>
                      <Button
                        type="text"
                        size="small"
                        onClick={handleCopyAccount}
                        icon={
                          copiedAcc ? (
                            <Check className="h-4 w-4 text-emerald-200" />
                          ) : (
                            <Copy className="h-4 w-4 text-white" />
                          )
                        }
                        style={{ color: "#ffffff", width: 28, height: 28, padding: 0 }}
                      />
                    </Tooltip>
                  </div>
                </div>
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Button
                block
                size="large"
                icon={<Send className="h-4 w-4" />}
                disabled={isGlobalBusy}
                onClick={() => setActiveTab("transfer")}
                style={{ height: 48, fontWeight: 600 }}
              >
                Chuyển tiền
              </Button>
              <Button
                block
                size="large"
                icon={<QrCode className="h-4 w-4" />}
                disabled={isGlobalBusy}
                onClick={() => setActiveTab("qr")}
                style={{ height: 48, fontWeight: 600 }}
              >
                Mã QR của tôi
              </Button>
              <Button
                block
                size="large"
                icon={<Banknote className="h-4 w-4" />}
                disabled={isGlobalBusy}
                onClick={() => {
                  setCashSubTab("withdraw");
                  setActiveTab("cash");
                }}
                style={{ height: 48, fontWeight: 600 }}
              >
                Rút tiền PNG
              </Button>
              <Button
                block
                size="large"
                icon={<UploadIcon className="h-4 w-4" />}
                disabled={isGlobalBusy}
                onClick={() => {
                  setCashSubTab("deposit");
                  setActiveTab("cash");
                }}
                style={{ height: 48, fontWeight: 600 }}
              >
                Nạp tiền ảnh
              </Button>
            </div>

            {/* Pending Outgoing Transfers Card */}
            {pendingTransfers.length > 0 && (
              <Card
                size="small"
                title={
                  <Space size={6}>
                    <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>Khoản chuyển đang chờ người nhận đăng ký ({pendingTransfers.length})</span>
                  </Space>
                }
              >
                <div className="flex flex-col gap-2.5">
                  {pendingTransfers.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200/70 bg-amber-50/50 px-3.5 py-2.5 dark:border-amber-800/50 dark:bg-amber-950/20"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {p.toEmail} • <span className="font-mono-num">{p.txCode}</span>
                        </div>
                        <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {formatDateTime(p.createdAt)}
                          {p.message ? ` • ${p.message}` : ""}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="tabular-nums text-sm font-bold text-amber-700 dark:text-amber-400">
                          {formatCredits(p.amount)}
                        </span>
                        <Popconfirm
                          title="Huỷ khoản chuyển này?"
                          description={`Hoàn lại ${formatCreditsFull(p.amount)} về tài khoản của bạn.`}
                          okText="Huỷ & hoàn tiền"
                          cancelText="Giữ lại"
                          onConfirm={() => handleCancelPending(p.id)}
                          disabled={isGlobalBusy || cancellingId !== null}
                        >
                          <Button
                            size="small"
                            danger
                            icon={<Undo2 className="h-3.5 w-3.5" />}
                            loading={cancellingId === p.id}
                            disabled={isGlobalBusy && cancellingId !== p.id}
                          >
                            Huỷ
                          </Button>
                        </Popconfirm>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <Card styles={{ body: { padding: isDesktop ? 24 : 16 } }}>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Typography.Title level={5} style={{ margin: 0 }}>
                  Lịch sử giao dịch
                </Typography.Title>
                <Segmented<TxFilterType>
                  size="small"
                  block={!isDesktop}
                  value={txFilter}
                  disabled={txLoading || isGlobalBusy}
                  onChange={(val) => {
                    setTxFilter(val);
                    setTxPage(1);
                  }}
                  options={[
                    { label: "Tất cả", value: "ALL" },
                    { label: "Chuyển", value: "TRANSFER" },
                    { label: "Tiền mặt", value: "CASH" },
                  ]}
                />
              </div>

              {txLoading && transactions.length === 0 ? (
                <Skeleton active paragraph={{ rows: 4 }} />
              ) : (
                <Table<TransactionRecord>
                  rowKey="id"
                  columns={txColumns}
                  dataSource={transactions}
                  loading={txLoading}
                  tableLayout="fixed"
                  size={isDesktop ? "middle" : "small"}
                  pagination={{
                    current: txPage,
                    pageSize: txPageSize,
                    total: txTotal,
                    showSizeChanger: isDesktop,
                    pageSizeOptions: [5, 10, 20],
                    size: isDesktop ? undefined : "small",
                    showTotal: isDesktop ? (t) => `Tổng ${t} giao dịch` : undefined,
                    onChange: (nextPage, nextSize) => {
                      setTxPage(nextSize !== txPageSize ? 1 : nextPage);
                      setTxPageSize(nextSize);
                    },
                  }}
                  onRow={(record) => ({
                    onClick: () => {
                      if (isGlobalBusy) return;
                      setReceipt({
                        txCode: record.txCode,
                        status: record.status,
                        pending: record.status === "PENDING",
                        senderName: record.fromName || "Hệ thống aCloud",
                        senderAccount: record.fromAccount || "CENTRAL-CLOUD",
                        recipientName:
                          record.toName || record.recipientEmailHint || "Tiền mặt PNG",
                        recipientAccount:
                          record.toAccount ||
                          (record.type === "PENDING_SEND" ? "CHỜ ĐĂNG KÝ" : "CASH-OUT"),
                        amount: record.amount,
                        balanceAfter: record.balanceAfter,
                        message: record.message,
                        createdAt: record.createdAt,
                        webhookStatus: record.webhookStatus,
                      });
                    },
                    className: isGlobalBusy ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                  })}
                  locale={{ emptyText: "Chưa có giao dịch nào." }}
                />
              )}
            </Card>
          </div>
        )}

        {/* TRANSFER TAB */}
        {activeTab === "transfer" && (
          <Row gutter={[20, 20]}>
            <Col xs={24} lg={16}>
              <Card>
                <Form layout="vertical" disabled={transferring || isGlobalBusy} onFinish={handleTransfer}>
                  {directory.length > 0 && (
                    <Form.Item label="Người nhận gần đây">
                      <Space wrap size={[6, 6]}>
                        {directory.map((d) => (
                          <Button
                            key={d.id}
                            size="small"
                            type={toAccount === d.accountNumber ? "primary" : "default"}
                            disabled={transferring || isGlobalBusy}
                            onClick={() => {
                              setToAccount(d.accountNumber);
                              setLookupResult(d);
                            }}
                          >
                            {d.displayName}
                          </Button>
                        ))}
                      </Space>
                    </Form.Item>
                  )}

                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      Số tài khoản hoặc Email người nhận
                    </label>
                    <Upload
                      accept="image/*"
                      showUploadList={false}
                      disabled={transferring || isGlobalBusy}
                      beforeUpload={(file) => {
                        handleScanQrFile(file);
                        return false;
                      }}
                    >
                      <Button
                        size="small"
                        disabled={transferring || isGlobalBusy}
                        loading={scanningQr}
                        icon={<ScanLine className="h-3.5 w-3.5" />}
                      >
                        Quét ảnh QR
                      </Button>
                    </Upload>
                  </div>

                  <Form.Item>
                    <Input
                      value={toAccount}
                      onChange={(e) => setToAccount(e.target.value)}
                      placeholder="8888-XXXX-XXXX hoặc email@congty.com"
                      size="large"
                      className="font-mono-num"
                    />
                    {lookupResult && (
                      <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {lookupResult.displayName} ({lookupResult.accountNumber})
                        </span>
                      </div>
                    )}
                    {isUnregisteredEmail && (
                      <Alert
                        type="info"
                        showIcon
                        style={{ marginTop: 10 }}
                        title="Email này chưa có tài khoản — bạn vẫn chuyển trước được. Tiền sẽ giữ ở trạng thái Chờ nhận (có thể huỷ hoàn tiền bất kỳ lúc nào), và khi họ đăng ký đúng email này sẽ nhận ngay!"
                      />
                    )}
                  </Form.Item>

                  <Form.Item label={`Số tiền chuyển (Số dư: ${formatCredits(user.balance)})`}>
                    <InputNumber<number>
                      min={1}
                      step={1000}
                      value={transferAmount}
                      onChange={(val) => setTransferAmount(val || 0)}
                      formatter={(value) =>
                        value ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : ""
                      }
                      parser={(value) => Number((value || "").replace(/\./g, ""))}
                      style={{ width: "100%" }}
                      size="large"
                      suffix="aCC"
                    />
                    <Space wrap size={[6, 6]} style={{ marginTop: 8 }}>
                      {[5000, 10000, 20000, 50000, 100000].map((amt) => (
                        <Button
                          key={amt}
                          size="small"
                          disabled={transferring || isGlobalBusy}
                          onClick={() => setTransferAmount(amt)}
                        >
                          {formatCredits(amt)}
                        </Button>
                      ))}
                    </Space>
                  </Form.Item>

                  <Form.Item label="Lời nhắn">
                    <Input.TextArea
                      rows={2}
                      value={transferMsg}
                      onChange={(e) => setTransferMsg(e.target.value)}
                      placeholder="Nhập lời nhắn gửi kèm..."
                      maxLength={500}
                      showCount
                    />
                    <Space wrap size={[6, 6]} style={{ marginTop: 14 }}>
                      {FUNNY_MESSAGE_PRESETS.slice(0, 4).map((preset) => (
                        <Tag
                          key={preset}
                          className={`select-none ${
                            transferring || isGlobalBusy ? "cursor-not-allowed opacity-50" : "cursor-pointer"
                          }`}
                          onClick={() => {
                            if (!transferring && !isGlobalBusy) setTransferMsg(preset);
                          }}
                        >
                          {preset}
                        </Tag>
                      ))}
                    </Space>
                  </Form.Item>

                  <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Space size={8}>
                        <Switch
                          checked={notifyTeams}
                          disabled={transferring || isGlobalBusy}
                          onChange={setNotifyTeams}
                          size="small"
                        />
                        <MessageSquare className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Nhắn Teams cho cả 2 người
                        </span>
                      </Space>
                      <Button
                        size="small"
                        icon={<Eye className="h-3.5 w-3.5" />}
                        disabled={transferring || isGlobalBusy}
                        onClick={() => setTeamsPreviewOpen(true)}
                      >
                        Xem trước thẻ Teams
                      </Button>
                    </div>
                  </div>

                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    block
                    loading={transferring}
                    icon={<Send className="h-4 w-4" />}
                  >
                    Xác nhận chuyển {formatCredits(transferAmount || 0)}
                  </Button>
                </Form>
              </Card>
            </Col>

            <Col xs={24} lg={8}>
              <Card title="Thông tin giao dịch" size="small">
                <Descriptions column={1} size="small">
                  <Descriptions.Item label="Người chuyển">{user.displayName}</Descriptions.Item>
                  <Descriptions.Item label="STK nguồn">
                    <span className="font-mono-num">{user.accountNumber}</span>
                  </Descriptions.Item>
                  <Descriptions.Item label="Phí giao dịch">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      Miễn phí (0 aCC)
                    </span>
                  </Descriptions.Item>
                  <Descriptions.Item label="Thời gian xử lý">Tức thì</Descriptions.Item>
                </Descriptions>
              </Card>
            </Col>
          </Row>
        )}

        {activeTab === "qr" && <QrTab user={user} notify={notify} />}

        {activeTab === "cash" && (
          <CashTab
            user={user}
            initialSubTab={cashSubTab}
            onBalanceChanged={() => loadMe()}
            onBusyChange={setChildBusyMessage}
            notify={notify}
          />
        )}
      </Layout.Content>

      {/* Mobile Bottom Navigation Bar */}
      {!isDesktop && (
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                disabled={isGlobalBusy}
                onClick={() => {
                  if (!isGlobalBusy) setActiveTab(item.key);
                }}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg border-0 bg-transparent px-1 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  active
                    ? "text-teal-700 dark:text-teal-400"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? "bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300" : ""
                  }`}
                >
                  {item.icon}
                </span>
                <span className="leading-none whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Receipt Modal (centered vertically & horizontally) */}
      <Modal
        open={Boolean(receipt)}
        onCancel={() => setReceipt(null)}
        centered
        footer={
          <Button type="primary" onClick={() => setReceipt(null)}>
            Đóng
          </Button>
        }
        width={480}
        destroyOnHidden
      >
        {receipt && (
          <div>
            <Result
              status={receipt.pending ? "info" : "success"}
              title={formatCreditsFull(receipt.amount)}
              subTitle={`Mã giao dịch: ${receipt.txCode}`}
              style={{ padding: "12px 0 16px" }}
            />
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Trạng thái">
                {receipt.status === "PENDING" ? (
                  <Tag color="warning">Chờ người nhận đăng ký</Tag>
                ) : receipt.status === "CANCELLED" ? (
                  <Tag>Đã huỷ &amp; hoàn tiền</Tag>
                ) : (
                  <Tag color="success">Hoàn tất</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Người chuyển">
                {receipt.senderName} ({receipt.senderAccount})
              </Descriptions.Item>
              <Descriptions.Item label="Người nhận">
                {receipt.recipientName} ({receipt.recipientAccount})
              </Descriptions.Item>
              {receipt.balanceAfter !== null && receipt.balanceAfter !== undefined && (
                <Descriptions.Item label="Số dư sau GD">
                  <span className="font-mono-num font-semibold">
                    {formatCreditsFull(receipt.balanceAfter)}
                  </span>
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Thời gian">
                {formatDateTime(receipt.createdAt)}
              </Descriptions.Item>
              {receipt.message && (
                <Descriptions.Item label="Lời nhắn">{receipt.message}</Descriptions.Item>
              )}
              {receipt.webhookStatus && (
                <Descriptions.Item label="Teams">{receipt.webhookStatus}</Descriptions.Item>
              )}
            </Descriptions>
          </div>
        )}
      </Modal>

      {/* Teams Card Preview Modal (lazy-loaded) */}
      {teamsPreviewOpen && (
        <TeamsPreviewModal
          open={teamsPreviewOpen}
          onClose={() => setTeamsPreviewOpen(false)}
          data={{
            txCode: "MSS-PREVIEW-9999",
            senderName: user.displayName,
            senderAccount: user.accountNumber,
            recipientName: lookupResult?.displayName || (isUnregisteredEmail ? toAccount.trim() : "Người nhận"),
            recipientAccount: lookupResult?.accountNumber || (isUnregisteredEmail ? "CHỜ ĐĂNG KÝ" : toAccount || "8888-6868-8888"),
            recipientEmail: lookupResult?.email || (isUnregisteredEmail ? toAccount.trim() : undefined),
            amount: transferAmount || 0,
            message: transferMsg,
            timestamp: new Date().toISOString(),
            pending: isUnregisteredEmail,
          }}
        />
      )}
    </Layout>
  );
}
