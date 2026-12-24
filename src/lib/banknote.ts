import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { formatCredits, numberToVietnameseWords } from "./format";

export interface BanknotePayload {
  v: 1;
  serial: string;
  amount: number;
  issuedAt: string;
  sig: string;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXT_KEYWORD = "aCloudBanknote";
const QR_PREFIX = "ACLOUD_NOTE:";

function getBanknoteSecret(): string {
  return (
    process.env.BANKNOTE_SECRET ||
    "acloud-mss-banking-dev-banknote-secret-2026-keep-safe"
  );
}

export function signBanknoteFields(
  serial: string,
  amount: number,
  issuedAt: string
): string {
  const canonical = `v1|${serial}|${amount}|${issuedAt}`;
  return crypto
    .createHmac("sha256", getBanknoteSecret())
    .update(canonical)
    .digest("hex");
}

export function verifyBanknoteSignature(payload: BanknotePayload): boolean {
  if (
    !payload ||
    payload.v !== 1 ||
    typeof payload.serial !== "string" ||
    typeof payload.amount !== "number" ||
    typeof payload.issuedAt !== "string" ||
    typeof payload.sig !== "string"
  ) {
    return false;
  }
  const expected = signBanknoteFields(
    payload.serial,
    payload.amount,
    payload.issuedAt
  );
  const a = Buffer.from(payload.sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateBanknoteSerial(): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const prefix =
    letters[crypto.randomInt(0, letters.length)] +
    letters[crypto.randomInt(0, letters.length)];
  const num = String(crypto.randomInt(10000000, 99999999));
  const tail = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `AC-${prefix}-${num}-${tail}`;
}

// IEEE 802.3 CRC32 table for PNG chunks
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function injectPngTextChunk(
  pngBuffer: Buffer,
  keyword: string,
  text: string
): Buffer {
  if (pngBuffer.length < 24 || !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Buffer không phải PNG hợp lệ");
  }

  // Locate IEND chunk
  let offset = 8;
  let iendOffset = -1;
  while (offset + 12 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "IEND") {
      iendOffset = offset;
      break;
    }
    offset += 12 + length;
  }
  if (iendOffset === -1) {
    throw new Error("Không tìm thấy chunk IEND trong PNG");
  }

  const keyBuf = Buffer.from(keyword, "latin1");
  const valBuf = Buffer.from(text, "utf8");
  const data = Buffer.concat([keyBuf, Buffer.from([0]), valBuf]);
  const typeBuf = Buffer.from("tEXt", "ascii");

  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  const chunk = Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  return Buffer.concat([
    pngBuffer.subarray(0, iendOffset),
    chunk,
    pngBuffer.subarray(iendOffset),
  ]);
}

function readPngTextChunk(pngBuffer: Buffer, keyword: string): string | null {
  if (pngBuffer.length < 24 || !pngBuffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return null;
  }
  let offset = 8;
  while (offset + 12 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBuffer.length) break;
    if (type === "tEXt") {
      const data = pngBuffer.subarray(dataStart, dataEnd);
      const sep = data.indexOf(0);
      if (sep !== -1) {
        const key = data.subarray(0, sep).toString("latin1");
        if (key === keyword) {
          return data.subarray(sep + 1).toString("utf8");
        }
      }
    }
    if (type === "IEND") break;
    offset = dataEnd + 4;
  }
  return null;
}

interface DenominationTheme {
  c1: string;
  c2: string;
  c3: string;
  accent: string;
  ink: string;
  badge: string;
  tagline: string;
}

function getTheme(amount: number): DenominationTheme {
  if (amount >= 100_000) {
    return {
      c1: "#0f172a",
      c2: "#312e81",
      c3: "#0e7490",
      accent: "#fbbf24",
      ink: "#fef3c7",
      badge: "BẢN GIỚI HẠN • TỶ PHÚ ĐÁM MÂY",
      tagline: "Cầm tờ này đi uống trà sữa vẫn phải tự trả tiền thật",
    };
  }
  if (amount >= 50_000) {
    return {
      c1: "#831843",
      c2: "#be185d",
      c3: "#f43f5e",
      accent: "#fde68a",
      ink: "#fff1f2",
      badge: "SERIES VIP • ĐẠI GIA ACLOUD",
      tagline: "Độ uy tín cao hơn cả hứa hẹn fix bug ngày mai",
    };
  }
  if (amount >= 20_000) {
    return {
      c1: "#0c4a6e",
      c2: "#0369a1",
      c3: "#06b6d4",
      accent: "#a5f3fc",
      ink: "#f0f9ff",
      badge: "SERIES XANH DƯƠNG • CHỦ TỊCH NGẦM",
      tagline: "Chuyển khoản thì nhanh, tiêu hết còn nhanh hơn",
    };
  }
  if (amount >= 10_000) {
    return {
      c1: "#713f12",
      c2: "#a16207",
      c3: "#eab308",
      accent: "#fef08a",
      ink: "#fefce8",
      badge: "SERIES HOÀNG KIM • TRÀ ĐÁ BẤT TỬ",
      tagline: "Nhỏ nhưng có võ, đủ giải cứu một buổi chiều đói bụng",
    };
  }
  return {
    c1: "#064e3b",
    c2: "#047857",
    c3: "#10b981",
    accent: "#a7f3d0",
    ink: "#ecfdf5",
    badge: "SERIES LÁ XANH • KHỞI NGHIỆP",
    tagline: "Có ít dùng ít, có cloud là có tất cả",
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildQrSvgPath(qrText: string, size: number): { rects: string; moduleCount: number } {
  const qr = QRCode.create(qrText, { errorCorrectionLevel: "M" });
  const count = qr.modules.size;
  const cell = size / count;
  const parts: string[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.modules.get(r, c)) {
        parts.push(
          `<rect x="${(c * cell).toFixed(2)}" y="${(r * cell).toFixed(2)}" width="${(cell + 0.15).toFixed(2)}" height="${(cell + 0.15).toFixed(2)}" fill="#0f172a"/>`
        );
      }
    }
  }
  return { rects: parts.join(""), moduleCount: count };
}

export async function renderBanknotePng(options: {
  serial: string;
  amount: number;
  issuedAt: string;
  issuerName: string;
}): Promise<{ pngBuffer: Buffer; payload: BanknotePayload; sha256: string }> {
  const { serial, amount, issuedAt, issuerName } = options;
  const sig = signBanknoteFields(serial, amount, issuedAt);
  const payload: BanknotePayload = { v: 1, serial, amount, issuedAt, sig };

  const jsonPayload = JSON.stringify(payload);
  const qrText = `${QR_PREFIX}${Buffer.from(jsonPayload, "utf8").toString("base64url")}`;
  const theme = getTheme(amount);

  const qrSize = 148;
  const qrBuilt = buildQrSvgPath(qrText, qrSize);

  const formattedNum = formatCredits(amount, false);
  const amountWords = numberToVietnameseWords(amount);
  const issuedDisplay = new Date(issuedAt).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  // Decorative guilloche wave lines
  const waves: string[] = [];
  for (let i = 0; i < 9; i++) {
    const y = 60 + i * 42;
    waves.push(
      `<path d="M 0 ${y} Q 250 ${y + (i % 2 === 0 ? -36 : 36)}, 500 ${y} T 1000 ${y}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.6"/>`
    );
  }

  // Ornamental dots along top/bottom
  const borderDots: string[] = [];
  for (let x = 44; x <= 956; x += 24) {
    borderDots.push(`<circle cx="${x}" cy="24" r="1.7" fill="${theme.accent}" fill-opacity="0.65"/>`);
    borderDots.push(`<circle cx="${x}" cy="436" r="1.7" fill="${theme.accent}" fill-opacity="0.65"/>`);
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="460" viewBox="0 0 1000 460">
    <defs>
      <linearGradient id="noteBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${theme.c1}"/>
        <stop offset="52%" stop-color="${theme.c2}"/>
        <stop offset="100%" stop-color="${theme.c3}"/>
      </linearGradient>
      <radialGradient id="glow" cx="35%" cy="45%" r="55%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.20)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0)"/>
      </radialGradient>
      <clipPath id="cardClip">
        <rect x="8" y="8" width="984" height="444" rx="26"/>
      </clipPath>
    </defs>

    <!-- Outer shadow frame -->
    <rect x="8" y="8" width="984" height="444" rx="26" fill="url(#noteBg)"/>
    <g clip-path="url(#cardClip)">
      <rect x="8" y="8" width="984" height="444" fill="url(#glow)"/>
      ${waves.join("")}
      <circle cx="520" cy="230" r="180" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="2.5" stroke-dasharray="10 8"/>
      <circle cx="520" cy="230" r="145" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="1.5"/>
      <circle cx="155" cy="230" r="110" fill="rgba(255,255,255,0.06)"/>
    </g>

    <!-- Security border -->
    <rect x="20" y="20" width="960" height="420" rx="20" fill="none" stroke="${theme.accent}" stroke-width="2.2" stroke-opacity="0.7"/>
    <rect x="30" y="30" width="940" height="400" rx="14" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="1" stroke-dasharray="6 4"/>
    ${borderDots.join("")}

    <!-- Header left -->
    <g transform="translate(56, 62)">
      <rect x="0" y="-22" width="44" height="44" rx="12" fill="rgba(255,255,255,0.16)" stroke="${theme.accent}" stroke-opacity="0.6" stroke-width="1.5"/>
      <text x="22" y="9" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="22" font-weight="900" fill="${theme.accent}" text-anchor="middle">aC</text>
      <text x="58" y="-3" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="${theme.accent}" letter-spacing="2">NGÂN HÀNG GIẢI TRÍ TRÊN ĐÁM MÂY</text>
      <text x="58" y="22" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="26" font-weight="900" fill="#ffffff" letter-spacing="0.5">aCloud MSS Banking</text>
    </g>

    <!-- Series Badge top-right -->
    <g transform="translate(650, 48)">
      <rect x="0" y="0" width="290" height="30" rx="15" fill="rgba(15,23,42,0.45)" stroke="${theme.accent}" stroke-opacity="0.55" stroke-width="1"/>
      <text x="145" y="19.5" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="800" fill="${theme.accent}" text-anchor="middle" letter-spacing="1">${escapeXml(theme.badge)}</text>
    </g>

    <!-- Big funny seal / emblem left -->
    <g transform="translate(135, 228)">
      <circle cx="0" cy="0" r="76" fill="rgba(255,255,255,0.10)" stroke="${theme.accent}" stroke-width="2" stroke-opacity="0.7"/>
      <circle cx="0" cy="0" r="64" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1" stroke-dasharray="4 4"/>
      <text x="0" y="-20" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11" font-weight="800" fill="${theme.accent}" text-anchor="middle" letter-spacing="1.8">CHỨNG NHẬN</text>
      <text x="0" y="12" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="30" font-weight="900" fill="#ffffff" text-anchor="middle">100%</text>
      <text x="0" y="34" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="800" fill="${theme.ink}" text-anchor="middle" letter-spacing="1.2">TIỀN MẶT PNG</text>
    </g>

    <!-- Main Amount Center -->
    <text x="242" y="168" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="14" font-weight="700" fill="${theme.accent}" letter-spacing="2">MỆNH GIÁ TIỀN MẶT</text>
    <text x="242" y="252" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="88" font-weight="900" fill="#ffffff" letter-spacing="-2">${escapeXml(formattedNum)}</text>
    <text x="244" y="286" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="22" font-weight="800" fill="${theme.accent}" letter-spacing="1.5">aCLOUD CREDITS (aCC)</text>
    <text x="244" y="318" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="16" font-weight="600" fill="${theme.ink}" font-style="italic">${escapeXml(amountWords)}</text>

    <!-- Funny Motto Strip -->
    <rect x="242" y="340" width="465" height="32" rx="8" fill="rgba(15,23,42,0.34)"/>
    <text x="256" y="361" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="12.5" font-weight="700" fill="${theme.accent}">★ TIỀN ẢO NHƯNG UY TÍN LÀ THẬT</text>
    <text x="488" y="361" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11.5" fill="rgba(255,255,255,0.8)">• DÙNG 1 LẦN DUY NHẤT</text>

    <!-- Serial & Meta Bottom -->
    <text x="56" y="408" font-family="Noto Sans, Consolas, Courier New, monospace" font-size="15" font-weight="700" fill="${theme.accent}" letter-spacing="1.2">SERIAL: ${escapeXml(serial)}</text>
    <text x="420" y="408" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="12.5" fill="rgba(255,255,255,0.88)">Rút bởi: ${escapeXml(issuerName.slice(0, 26))} • ${escapeXml(issuedDisplay)}</text>
    <text x="942" y="408" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11.5" font-weight="600" fill="${theme.accent}" text-anchor="end">HMAC-SHA256 VERIFIED</text>

    <!-- QR Card Right -->
    <g transform="translate(756, 136)">
      <rect x="-14" y="-14" width="${qrSize + 28}" height="${qrSize + 56}" rx="18" fill="#ffffff" stroke="${theme.accent}" stroke-width="2"/>
      <g transform="translate(0, 0)">
        ${qrBuilt.rects}
      </g>
      <text x="${qrSize / 2}" y="${qrSize + 19}" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="11" font-weight="800" fill="#0f172a" text-anchor="middle" letter-spacing="0.8">QUÉT / UPLOAD ĐỂ NẠP</text>
      <text x="${qrSize / 2}" y="${qrSize + 34}" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="9.5" font-weight="600" fill="#64748b" text-anchor="middle">aCloud MSS Unique Note</text>
    </g>

    <!-- Small funny bottom-left caption -->
    <text x="56" y="378" font-family="Noto Sans, Segoe UI, Arial, sans-serif" font-size="10.5" fill="rgba(255,255,255,0.72)">${escapeXml(theme.tagline)}</text>
  </svg>`;

  // Dynamically load native @resvg/resvg-js
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const req = eval("require") as NodeRequire;
  const { Resvg } = req("@resvg/resvg-js") as {
    Resvg: new (
      svg: string,
      opts?: {
        fitTo?: { mode: "width"; value: number };
        font?: {
          fontFiles?: string[];
          loadSystemFonts?: boolean;
          defaultFontFamily?: string;
        };
      }
    ) => { render: () => { asPng: () => Buffer } };
  };

  const fontDir = path.join(process.cwd(), "src", "assets", "fonts");
  const fontFiles = [
    path.join(fontDir, "NotoSans-Regular.ttf"),
    path.join(fontDir, "NotoSans-Bold.ttf"),
  ].filter((p) => fs.existsSync(/*turbopackIgnore: true*/ p));

  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1000 },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: fontFiles.length > 0 ? "Noto Sans" : "Segoe UI",
    },
  });
  const rawPng = Buffer.from(resvg.render().asPng());
  const embeddedPng = injectPngTextChunk(rawPng, TEXT_KEYWORD, jsonPayload);
  const sha256 = crypto.createHash("sha256").update(embeddedPng).digest("hex");

  return { pngBuffer: embeddedPng, payload, sha256 };
}

export function extractBanknotePayload(fileBuffer: Buffer): {
  valid: boolean;
  payload?: BanknotePayload;
  source?: "png-text" | "qr";
  error?: string;
} {
  let candidateJson: string | null = null;
  let source: "png-text" | "qr" | undefined;

  // 1. Try lossless PNG tEXt chunk first
  const textChunk = readPngTextChunk(fileBuffer, TEXT_KEYWORD);
  if (textChunk) {
    candidateJson = textChunk;
    source = "png-text";
  }

  // 2. Fallback: decode PNG pixels and scan QR code with jsQR
  if (!candidateJson) {
    try {
      const png = PNG.sync.read(fileBuffer);
      const qrResult = jsQR(
        new Uint8ClampedArray(png.data),
        png.width,
        png.height,
        { inversionAttempts: "attemptBoth" }
      );
      if (qrResult && qrResult.data && qrResult.data.startsWith(QR_PREFIX)) {
        const b64 = qrResult.data.slice(QR_PREFIX.length);
        candidateJson = Buffer.from(b64, "base64url").toString("utf8");
        source = "qr";
      }
    } catch {
      // Not a valid PNG or unreadable
    }
  }

  if (!candidateJson) {
    return {
      valid: false,
      error:
        "Ảnh này không phải tiền thật của aCloud MSS Banking! Đừng mang ảnh meme đi nạp nha 😎",
    };
  }

  let parsed: BanknotePayload;
  try {
    parsed = JSON.parse(candidateJson) as BanknotePayload;
  } catch {
    return {
      valid: false,
      error: "Dữ liệu trên tờ tiền bị hỏng hoặc bị chỉnh sửa trái phép!",
    };
  }

  if (!verifyBanknoteSignature(parsed)) {
    return {
      valid: false,
      error:
        "🚨 CẢNH BÁO TIỀN GIẢ! Chữ ký bảo mật HMAC-SHA256 không khớp. Công an Đám Mây đang chú ý bạn đấy!",
    };
  }

  return { valid: true, payload: parsed, source };
}
