import { formatMoney } from "@/lib/format";
import type { SplitSummary } from "@/lib/receipt";

/**
 * Draws a split receipt as a PNG, in the browser, so nothing is uploaded.
 * Always in Wally's light colours, whatever theme the app is in.
 */

const WIDTH = 360;
const SCALE = 3; // 1080 px wide
const PAD = 16;
const CARD_PAD = 16;
const INK = "#1d1a2b";
const MUTED = "#6e6884";
const LINE = "#e6e1f2";

function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null); // the picture is still useful without it
    img.src = "/icon-192.png";
  });
}

export async function drawSplitPicture(summary: SplitSummary, colors: Record<string, { hex: string }>, withItems: boolean): Promise<Blob> {
  const family = getComputedStyle(document.body).fontFamily;
  const font = (size: number, weight: number) => `${weight} ${size}px ${family}`;
  const [logo] = await Promise.all([loadLogo(), ...[500, 600, 700, 800].map((w) => document.fonts.load(font(16, w)).catch(() => []))]);

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");

  const personHeight = (rows: number) => (withItems ? 40 + rows * 17 + (rows ? 6 : 0) : 38);
  const cardTop = 74;
  const cardHeight = 48 + summary.parts.reduce((h, p) => h + personHeight(p.rows.length), 0) + 8;
  const height = cardTop + cardHeight + PAD;
  canvas.width = WIDTH * SCALE;
  canvas.height = height * SCALE; // also resets the drawing state
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "alphabetic";
  ctx.direction = "ltr";

  /** Shortens text with "…" to fit. */
  const fit = (text: string, max: number) => {
    if (ctx.measureText(text).width <= max) return text;
    const chars = Array.from(text);
    while (chars.length && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
    return `${chars.join("")}…`;
  };
  /** A label on the left and an amount on the right, on one line. */
  const row = (left: string, right: string, x: number, y: number, look: { size: number; left: number; right: number; color: string }) => {
    const end = WIDTH - PAD - CARD_PAD;
    ctx.fillStyle = look.color;
    ctx.font = font(look.size, look.right);
    ctx.textAlign = "right";
    ctx.fillText(right, end, y);
    const room = end - ctx.measureText(right).width - 12 - x;
    ctx.font = font(look.size, look.left);
    ctx.textAlign = "left";
    ctx.fillText(fit(left, room), x, y);
  };
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  ctx.fillStyle = "#ece6ff";
  ctx.fillRect(0, 0, WIDTH, height);

  // Shop and date, with Wally's name on the right.
  ctx.font = font(13, 800);
  ctx.textAlign = "right";
  ctx.fillStyle = "#5b3df0";
  ctx.fillText("Wally", WIDTH - PAD - 4, 41);
  const brandLeft = WIDTH - PAD - 4 - ctx.measureText("Wally").width - 30;
  if (logo) {
    ctx.save();
    box(brandLeft, 24, 24, 24, 6);
    ctx.clip();
    ctx.drawImage(logo, brandLeft, 24, 24, 24);
    ctx.restore();
  }
  ctx.textAlign = "left";
  ctx.fillStyle = INK;
  ctx.font = font(19, 800);
  ctx.fillText(fit(summary.title, brandLeft - PAD - 16), PAD + 4, 36);
  ctx.fillStyle = "#5d5673";
  ctx.font = font(12, 500);
  ctx.fillText(summary.date, PAD + 4, 55);

  // The split.
  ctx.fillStyle = "#ffffff";
  box(PAD, cardTop, WIDTH - PAD * 2, cardHeight, 18);
  ctx.fill();
  const left = PAD + CARD_PAD;
  row("SPLIT", "", left, cardTop + 32, { size: 12, left: 700, right: 700, color: MUTED });
  row("", formatMoney(summary.total, summary.currency), left, cardTop + 33, { size: 20, left: 800, right: 800, color: INK });

  let y = cardTop + 48;
  for (const p of summary.parts) {
    if (withItems) {
      ctx.fillStyle = LINE;
      ctx.fillRect(left, y, WIDTH - left * 2, 1);
    }
    ctx.fillStyle = colors[p.person_id]?.hex ?? MUTED;
    ctx.beginPath();
    ctx.arc(left + 5, y + 19, 5, 0, Math.PI * 2);
    ctx.fill();
    row(p.name, formatMoney(p.amount, summary.currency), left + 19, y + 24.5, { size: 16, left: 700, right: 700, color: INK });
    if (withItems) {
      p.rows.forEach((r, i) => {
        // The heading already says the currency.
        const amount = formatMoney(r.amount, "").replace(" ", "");
        row(r.label, amount, left + 19, y + 44 + i * 17, { size: 12, left: 500, right: 600, color: MUTED });
      });
    }
    y += personHeight(p.rows.length);
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No picture"))), "image/png"));
}
