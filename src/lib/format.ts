export const CURRENCY_NAME = "aCloud Credits";
export const CURRENCY_SHORT = "aCC";
export const BANK_NAME = "aCloud MSS Banking";

export function formatCredits(amount: number, includeUnit = true): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = num.toLocaleString("vi-VN");
  return includeUnit ? `${formatted} ${CURRENCY_SHORT}` : formatted;
}

export function formatCreditsFull(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${num.toLocaleString("vi-VN")} ${CURRENCY_NAME}`;
}

export function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export interface RankInfo {
  title: string;
  emoji: string;
  description: string;
  colorClass: string;
}

export function getBalanceRank(balance: number): RankInfo {
  if (balance >= 500_000) {
    return {
      title: "Tỷ phú Đám Mây",
      emoji: "👑",
      description: "Tiền nhiều để làm gì? Mua cả data center cũng được!",
      colorClass: "bg-amber-400/20 text-amber-200 border-amber-300/40",
    };
  }
  if (balance >= 200_000) {
    return {
      title: "Đại gia aCloud",
      emoji: "💎",
      description: "Vừa deploy xong là ví dày lên trông thấy!",
      colorClass: "bg-cyan-400/20 text-cyan-200 border-cyan-300/40",
    };
  }
  if (balance >= 100_000) {
    return {
      title: "Chủ tịch ngầm",
      emoji: "🚀",
      description: "Tài sản ổn định, đủ bao cả team trà sữa cả tuần.",
      colorClass: "bg-emerald-400/20 text-emerald-200 border-emerald-300/40",
    };
  }
  if (balance >= 30_000) {
    return {
      title: "Dân văn phòng",
      emoji: "☕",
      description: "Còn tiền uống cà phê sáng, chưa phải vay nóng HR.",
      colorClass: "bg-indigo-400/20 text-indigo-200 border-indigo-300/40",
    };
  }
  if (balance > 0) {
    return {
      title: "Sắp hết máu",
      emoji: "🥺",
      description: "Nên đi giải CAPTCHA xin trợ cấp ngay kẻo đói.",
      colorClass: "bg-orange-400/20 text-orange-200 border-orange-300/40",
    };
  }
  return {
    title: "Còn cái nịt",
    emoji: "🪦",
    description: "Ví trống trơn như log server lúc 3 giờ sáng.",
    colorClass: "bg-rose-400/20 text-rose-200 border-rose-300/40",
  };
}

export const FUNNY_MESSAGE_PRESETS: string[] = [
  "Trả nợ trà sữa full topping nha 🧋",
  "Đóng quỹ ăn nhậu MSS cuối tuần 🍻",
  "Tip deploy không bug tối thứ 6 🚀",
  "Cúng server chạy mượt cả quý 🙏",
  "Mua chuộc reviewer PR approve lẹ 😎",
  "Tiền cà phê tỉnh táo fix bug 3h sáng ☕",
  "Lì xì lấy vía giàu sang trên Cloud ✨",
  "Trả tiền gửi xe + ổ bánh mì không 🥖",
];

export const FUNNY_EMAIL_FOOTERS: string[] = [
  "Tiền ảo nhưng tình đồng đội (và trà sữa) là thật 100%.",
  "Được bảo chứng bởi uy tín của 99.99% uptime trên đám mây.",
  "Thông báo này được in từ cây ATM tưởng tượng tại aCloud MSS Banking.",
  "Mọi khiếu nại vui lòng gửi qua kênh trà sữa buổi chiều.",
  "Đừng quên cảm ơn người gửi nếu bạn không muốn bug quay lại!",
];

export function pickFunnyFooter(seed = ""): string {
  if (!seed) {
    return FUNNY_EMAIL_FOOTERS[Math.floor(Math.random() * FUNNY_EMAIL_FOOTERS.length)];
  }
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return FUNNY_EMAIL_FOOTERS[sum % FUNNY_EMAIL_FOOTERS.length];
}

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundred = Math.floor(num / 100);
  const ten = Math.floor((num % 100) / 10);
  const unit = num % 10;
  const parts: string[] = [];

  if (hundred > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundred]} trăm`);
  }
  if (ten > 1) {
    parts.push(`${DIGITS[ten]} mươi`);
    if (unit === 1) parts.push("mốt");
    else if (unit === 5) parts.push("lăm");
    else if (unit > 0) parts.push(DIGITS[unit]);
  } else if (ten === 1) {
    parts.push("mười");
    if (unit === 5) parts.push("lăm");
    else if (unit > 0) parts.push(DIGITS[unit]);
  } else if (unit > 0) {
    if (hundred > 0 || showZeroHundred) parts.push("lẻ");
    parts.push(DIGITS[unit]);
  }
  return parts.join(" ");
}

export function numberToVietnameseWords(amount: number): string {
  const n = Math.floor(Math.abs(amount));
  if (n === 0) return "Không aCloud Credits";
  const units = ["", "nghìn", "triệu", "tỷ"];
  const groups: number[] = [];
  let temp = n;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    const showZeroHundred = i < groups.length - 1;
    const chunk = readThreeDigits(groups[i], showZeroHundred);
    parts.push(units[i] ? `${chunk} ${units[i]}` : chunk);
  }
  const sentence = parts.join(" ").replace(/\s+/g, " ").trim();
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)} aCloud Credits`;
}

export function normalizeAccountNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
  }
  return raw.trim().toUpperCase();
}
