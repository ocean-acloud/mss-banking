import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // No 0/O/1/I
const CAPTCHA_TTL_SECONDS = 300;

function getCaptchaSalt(): string {
  return process.env.BANKNOTE_SECRET || "acloud-mss-banking-captcha-salt";
}

function hashAnswer(answer: string): string {
  return crypto
    .createHash("sha256")
    .update(`${getCaptchaSalt()}:${answer.trim().toUpperCase()}`)
    .digest("hex");
}

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function buildCaptchaSvg(displayText: string): string {
  const width = 220;
  const height = 74;

  const gridLines: string[] = [];
  for (let x = 20; x < width; x += 22) {
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="#cbd5e1" stroke-opacity="0.35" stroke-width="1"/>`
    );
  }
  for (let y = 18; y < height; y += 18) {
    gridLines.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="#cbd5e1" stroke-opacity="0.35" stroke-width="1"/>`
    );
  }

  const curveColors = ["#6366f1", "#06b6d4", "#ec4899", "#10b981", "#f59e0b"];
  const curves: string[] = [];
  for (let i = 0; i < 4; i++) {
    const color = curveColors[i % curveColors.length];
    const y1 = randBetween(10, height - 10).toFixed(1);
    const y2 = randBetween(10, height - 10).toFixed(1);
    const cx1 = randBetween(40, 90).toFixed(1);
    const cy1 = randBetween(0, height).toFixed(1);
    const cx2 = randBetween(120, 180).toFixed(1);
    const cy2 = randBetween(0, height).toFixed(1);
    curves.push(
      `<path d="M 0 ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${width} ${y2}" fill="none" stroke="${color}" stroke-opacity="0.38" stroke-width="${randBetween(1.4, 2.4).toFixed(1)}" />`
    );
  }

  const dots: string[] = [];
  for (let i = 0; i < 42; i++) {
    const cx = randBetween(4, width - 4).toFixed(1);
    const cy = randBetween(4, height - 4).toFixed(1);
    const r = randBetween(0.9, 2.2).toFixed(1);
    const color = curveColors[i % curveColors.length];
    dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.35" />`);
  }

  const charColors = ["#0f172a", "#1e1b4b", "#0f766e", "#3730a3", "#831843"];
  const chars = displayText.split("");
  const spacing = (width - 36) / chars.length;
  const charNodes = chars.map((ch, idx) => {
    const x = 22 + idx * spacing + spacing / 2 + randBetween(-3, 3);
    const y = 46 + randBetween(-5, 6);
    const rot = randBetween(-20, 20).toFixed(1);
    const skew = randBetween(-12, 12).toFixed(1);
    const size = ch === " " ? 18 : randBetween(26, 33).toFixed(1);
    const color = charColors[Math.floor(Math.random() * charColors.length)];
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${color}" font-family="Verdana, Segoe UI, sans-serif" font-size="${size}" font-weight="800" text-anchor="middle" transform="rotate(${rot} ${x.toFixed(1)} ${y.toFixed(1)}) skewX(${skew})">${ch}</text>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f1f5f9"/>
        <stop offset="50%" stop-color="#eef2ff"/>
        <stop offset="100%" stop-color="#ecfeff"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" rx="12" fill="url(#bg)"/>
    ${gridLines.join("")}
    <text x="${width / 2}" y="13" fill="#64748b" fill-opacity="0.55" font-family="Segoe UI, sans-serif" font-size="8.5" font-weight="700" text-anchor="middle" letter-spacing="1.8">ACLOUD ANTI-BOT SHIELD</text>
    ${curves.join("")}
    ${dots.join("")}
    ${charNodes.join("")}
    <text x="${width / 2}" y="${height - 5}" fill="#64748b" fill-opacity="0.45" font-family="Segoe UI, sans-serif" font-size="7.5" text-anchor="middle">Chứng minh bạn không phải con bot đi ăn chùa</text>
  </svg>`;
}

export interface GeneratedCaptcha {
  captchaId: string;
  svgDataUrl: string;
  prompt: string;
  expiresAt: number;
}

export async function generateCaptcha(
  supabase: SupabaseClient
): Promise<GeneratedCaptcha> {
  const useMath = Math.random() < 0.35;
  let displayText = "";
  let answer = "";
  let prompt = "Nhập 5 ký tự trong ảnh (không phân biệt hoa/thường)";

  if (useMath) {
    const a = crypto.randomInt(3, 29);
    const b = crypto.randomInt(2, 19);
    const isPlus = Math.random() < 0.7;
    if (isPlus) {
      displayText = `${a}+${b}=?`;
      answer = String(a + b);
    } else {
      const hi = Math.max(a, b) + 5;
      const lo = Math.min(a, b);
      displayText = `${hi}-${lo}=?`;
      answer = String(hi - lo);
    }
    prompt = "Tính nhanh phép toán siêu dễ để chứng minh bạn là người thật!";
  } else {
    let code = "";
    for (let i = 0; i < 5; i++) {
      code += CHARS[crypto.randomInt(0, CHARS.length)];
    }
    displayText = code;
    answer = code;
  }

  const { data: captchaId, error } = await supabase.rpc("create_captcha", {
    p_answer_hash: hashAnswer(answer),
    p_ttl_seconds: CAPTCHA_TTL_SECONDS,
  });

  if (error || !captchaId) {
    throw new Error(error?.message || "Không thể tạo CAPTCHA từ Supabase");
  }

  const svg = buildCaptchaSvg(displayText);
  const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;

  return {
    captchaId: String(captchaId),
    svgDataUrl,
    prompt,
    expiresAt: Date.now() + CAPTCHA_TTL_SECONDS * 1000,
  };
}

export async function verifyAndConsumeCaptcha(
  supabase: SupabaseClient,
  captchaId: string,
  userInput: string
): Promise<{ ok: boolean; error?: string }> {
  const id = (captchaId || "").trim();
  const input = (userInput || "").trim();
  if (!id || !input) {
    return { ok: false, error: "Vui lòng giải CAPTCHA trước khi nạp tiền nhé! 🤖" };
  }

  const { data, error } = await supabase.rpc("verify_and_consume_captcha", {
    p_id: id,
    p_answer_hash: hashAnswer(input),
  });

  if (error) {
    return {
      ok: false,
      error: "Mã CAPTCHA không hợp lệ hoặc đã hết hạn. Hãy bấm làm mới!",
    };
  }

  const result = data as { ok?: boolean; error?: string } | null;
  if (!result?.ok) {
    return {
      ok: false,
      error: result?.error || "Sai CAPTCHA rồi! Bạn thử lại nhé.",
    };
  }
  return { ok: true };
}
