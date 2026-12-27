import { APICallError, generateText, NoObjectGeneratedError, Output, RetryError } from "ai";
import { createGoogleGenerativeAI, type GoogleLanguageModelOptions } from "@ai-sdk/google";
import { z } from "zod";

// With GEMINI_API_KEY set (a free key from Google AI Studio), receipts are read
// straight through Google. The best model is tried first; when its free daily
// limit is used up, the lighter model (much higher free limit) takes over.
// It also takes over when the best model is slow, busy or fails.
// Without the key, reading goes through Vercel AI Gateway as before.
const GEMINI_MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"];
const GATEWAY_MODEL = "google/gemini-3.8-flash";
// All attempts together must end before the route's 60 seconds.
const TOTAL_MS = 54_000;
const FIRST_TRY_MS = 30_000;

const schema = z.object({
  vendor: z.string().nullable().describe("Shop, supermarket, cafe or restaurant name as printed, or null"),
  currency: z.string().nullable().describe("Currency code such as EGP, or null"),
  items: z
    .array(
      z.object({
        name: z.string().describe("Item name as printed (keep Arabic as Arabic)"),
        quantity: z.number().nullable().describe("How many units of this item were bought (e.g. 6 for 6 × 25.00), as printed; null if not shown"),
        amount: z.number().describe("Line total for this item (quantity × unit price) as printed, before any discount printed under it"),
        discount: z
          .number()
          .nullable()
          .describe("Discount printed for this one item, usually on the line right under it (خصم, discount, a negative amount), as a positive number; null if none"),
      }),
    )
    .describe("Every purchased item, once each, in receipt order"),
  delivery: z.number().nullable().describe("Delivery fee amount, or null"),
  service: z.number().nullable().describe("Service charge amount, or null"),
  tax: z.number().nullable().describe("Tax / VAT amount added on top, or null if none or already included in prices"),
  tip: z.number().nullable().describe("Tip amount, or null"),
  otherFees: z.number().nullable().describe("Any other added fee (bag, packaging, small order fee), or null"),
  discount: z.number().nullable().describe("Discount on the whole receipt as a positive number, or null. Never include discounts already given on single items"),
  total: z.number().nullable().describe("Grand total the customer paid, or null"),
});

type RawReading = z.infer<typeof schema>;
export type ReceiptReading = Omit<RawReading, "items"> & {
  /** Amounts are what was paid: each item's own discount is already taken off. `before` is the price without it. */
  items: { name: string; quantity: number | null; amount: number; before: number | null }[];
  /** The discounts taken off single items, to tell the user. */
  itemDiscounts: { count: number; total: number };
};

export async function readReceipt(images: ReceiptImage[]): Promise<{ reading: ReceiptReading } | { error: string; status: number }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const google = apiKey ? createGoogleGenerativeAI({ apiKey }) : null;
  const models = google ? [...new Set(GEMINI_MODELS)].map((id) => google(id)) : [GATEWAY_MODEL];

  const started = Date.now();
  let lastError: unknown;
  for (const [i, model] of models.entries()) {
    const left = TOTAL_MS - (Date.now() - started);
    try {
      return { reading: applyItemDiscounts(await read(model, images, i < models.length - 1 ? FIRST_TRY_MS : left)) };
    } catch (error) {
      lastError = error;
      console.error("receipt read failed", typeof model === "string" ? model : model.modelId, describe(error));
    }
  }
  return explain(lastError);
}

export type ReceiptImage = { type: "file"; mediaType: string; data: Uint8Array };

async function read(model: Parameters<typeof generateText>[0]["model"], images: ReceiptImage[], timeoutMs: number) {
  const { output } = await generateText({
    model,
    // The next model is the retry, so time isn't spent repeating a busy one.
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(timeoutMs),
    // Copying out a receipt needs little thinking; the default level can take over a minute.
    providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } satisfies GoogleLanguageModelOptions },
    output: Output.object({ schema }),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              "These are screenshots of one shopping, grocery, cafe or restaurant receipt (or an order summary from a delivery app). " +
              "Several screenshots may show overlapping parts of the same receipt: list each item only once. " +
              "Read every purchased item with its quantity and its line total (quantity × unit price). Keep the quantity out of the item name. Put delivery, service charge, tax/VAT, tips, other fees and receipt-level discounts " +
              "in their own fields, not in items. A discount printed under an item (خصم, or a negative amount) belongs to that item: put it in that item's discount, not in items and not in the receipt-level discount. Use numbers without currency symbols or thousands separators. " +
              "If the text is not a receipt, return an empty items list.",
          },
          ...images,
        ],
      },
    ],
  });
  return output;
}

/** Same margin the Receipt screen uses for "Matches the receipt's total". */
const TOTAL_MARGIN = 0.5;
const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Takes each item's own discount off that item, so only the people on it benefit.
 * The printed total settles the two ways the AI can count a discount twice:
 * item amounts that already have it taken off, and the same discounts repeated
 * as a receipt-level one.
 */
export function applyItemDiscounts(raw: RawReading): ReceiptReading {
  const items: { name: string; quantity: number | null; amount: number; discount: number }[] = [];
  for (const { name, quantity, amount, discount } of raw.items) {
    const previous = items.at(-1);
    // A discount line that was read as an item of its own.
    if (previous && amount < 0 && /خصم|discount/i.test(name)) previous.discount += -amount;
    else items.push({ name, quantity, amount, discount: Math.abs(discount ?? 0) });
  }

  const gross = items.reduce((n, i) => n + i.amount, 0);
  const off = items.reduce((n, i) => n + i.discount, 0);
  const charges = [raw.delivery, raw.service, raw.tax, raw.tip, raw.otherFees].reduce<number>((n, c) => n + (c ?? 0), 0);
  const receiptOff = Math.abs(raw.discount ?? 0);
  const matches = (o: { subtract: boolean; keep: boolean }) =>
    raw.total != null && Math.abs(gross + charges - (o.subtract ? off : 0) - (o.keep ? receiptOff : 0) - raw.total) < TOTAL_MARGIN;
  const normal = { subtract: true, keep: true };
  const choice =
    off > 0
      ? [normal, { subtract: true, keep: false }, { subtract: false, keep: true }, { subtract: false, keep: false }].find(matches) ?? normal
      : normal;

  const discounted = items.filter((i) => i.discount > 0);
  return {
    ...raw,
    items: items.map(({ name, quantity, amount, discount }) => {
      const paid = choice.subtract && discount ? Math.max(0, cents(amount - discount)) : amount;
      return { name, quantity, amount: paid, before: discount ? cents(choice.subtract ? amount : amount + discount) : null };
    }),
    discount: choice.keep ? raw.discount : null,
    itemDiscounts: { count: discounted.length, total: cents(off) },
  };
}

/** What went wrong, in words that say what to do next. */
function explain(error: unknown): { error: string; status: number } {
  const status = statusOf(error);
  if (isTimeout(error))
    return { status: 504, error: "Google’s AI took too long to read this receipt. Tap Read items to try again." };
  if (status === 429)
    return /per ?day/i.test(detailOf(error))
      ? { status: 429, error: "Today’s free receipt reading is used up. It resets tomorrow; you can add the items by hand." }
      : { status: 429, error: "Too many receipts were read in a short time. Wait a minute, then tap Read items again." };
  if (status === 401 || status === 403 || (status === 400 && /api.?key/i.test(detailOf(error))))
    return { status: 502, error: "Google refused Wally’s key (GEMINI_API_KEY), so receipts can’t be read until it is replaced in Vercel." };
  if (status && status >= 500)
    return { status: 503, error: "Google’s AI is busy right now. Your photo is fine: wait a minute, then tap Read items again." };
  if (status) return { status: 502, error: `Google’s AI didn’t accept this photo (error ${status}). Try a new photo or a screenshot of it.` };
  if (NoObjectGeneratedError.isInstance(error))
    return { status: 502, error: "The AI’s answer for this receipt came back incomplete. Tap Read items to try again, or retake the photo closer and flatter." };
  return { status: 502, error: "Wally couldn’t reach Google’s AI. Tap Read items to try again in a minute." };
}

function statusOf(error: unknown): number | undefined {
  if (RetryError.isInstance(error)) return statusOf(error.lastError);
  if (APICallError.isInstance(error)) return error.statusCode;
  return undefined;
}

function isTimeout(error: unknown): boolean {
  for (let e = error; e instanceof Error; e = e.cause) if (e.name === "TimeoutError" || e.name === "AbortError") return true;
  return false;
}

function detailOf(error: unknown): string {
  if (RetryError.isInstance(error)) return detailOf(error.lastError);
  if (APICallError.isInstance(error)) return `${error.message} ${error.responseBody ?? ""}`;
  return error instanceof Error ? error.message : String(error);
}

function describe(error: unknown) {
  const status = statusOf(error);
  const message = error instanceof Error ? error.message : String(error);
  return status ? `${status} ${message}` : message;
}
