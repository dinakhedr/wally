import { APICallError, generateText, Output, RetryError } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { z } from "zod";
import { pickReceiptDate } from "@/lib/receipt";
import { requireUser } from "@/lib/supabase/server";
import { getToday } from "@/lib/today";

// Reading a few receipt photos can take a while.
export const maxDuration = 60;

// With GEMINI_API_KEY set (a free key from Google AI Studio), receipts are read
// straight through Google. The best model is tried first; when its free daily
// limit is used up, the lighter model (much higher free limit) takes over.
// Without the key, reading goes through Vercel AI Gateway as before.
const GEMINI_MODELS = [process.env.GEMINI_MODEL || "gemini-3.8-flash", "gemini-3.5-flash-lite"];
const GATEWAY_MODEL = "google/gemini-3.8-flash";
const MAX_IMAGES = 6;
const MAX_BYTES = 4 * 1024 * 1024;

const schema = z.object({
  vendor: z.string().nullable().describe("Shop, supermarket, cafe or restaurant name as printed, or null"),
  dateText: z.string().nullable().describe("The purchase date exactly as printed on the receipt, digits and separators unchanged (e.g. 11/12/2026), or null if not shown"),
  date: z.string().nullable().describe("Purchase date as YYYY-MM-DD, or null if not shown"),
  currency: z.string().nullable().describe("Currency code such as EGP, or null"),
  items: z
    .array(
      z.object({
        name: z.string().describe("Item name as printed (keep Arabic as Arabic)"),
        quantity: z.number().nullable().describe("How many units of this item were bought (e.g. 6 for 6 × 25.00), as printed; null if not shown"),
        amount: z.number().describe("Line total for this item (quantity × unit price), after any per-line discount"),
      }),
    )
    .describe("Every purchased item, once each, in receipt order"),
  delivery: z.number().nullable().describe("Delivery fee amount, or null"),
  service: z.number().nullable().describe("Service charge amount, or null"),
  tax: z.number().nullable().describe("Tax / VAT amount added on top, or null if none or already included in prices"),
  tip: z.number().nullable().describe("Tip amount, or null"),
  otherFees: z.number().nullable().describe("Any other added fee (bag, packaging, small order fee), or null"),
  discount: z.number().nullable().describe("Total receipt-level discount as a positive number, or null"),
  total: z.number().nullable().describe("Grand total the customer paid, or null"),
});

export type ReceiptReading = z.infer<typeof schema>;

export async function POST(request: Request) {
  await requireUser();

  const form = await request.formData();
  const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return Response.json({ error: "Add at least one screenshot." }, { status: 400 });
  if (files.length > MAX_IMAGES) return Response.json({ error: `Up to ${MAX_IMAGES} screenshots at a time.` }, { status: 400 });
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return Response.json({ error: "Those screenshots are too large together." }, { status: 400 });
  if (files.some((f) => !f.type.startsWith("image/"))) return Response.json({ error: "Only images can be read." }, { status: 400 });

  const images = await Promise.all(
    files.map(async (f) => ({ type: "file" as const, mediaType: f.type, data: new Uint8Array(await f.arrayBuffer()) })),
  );

  const today = await getToday();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const google = apiKey ? createGoogleGenerativeAI({ apiKey }) : null;
  const models = google ? [...new Set(GEMINI_MODELS)].map((id) => google(id)) : [GATEWAY_MODEL];

  let lastError: unknown;
  for (const model of models) {
    try {
      const output = await read(model, images, today);
      // The printed date decides: 11/12/2026 may be day/month or month/day, so the most recent real date wins.
      const date = pickReceiptDate(output.dateText, output.date, today);
      return Response.json({ reading: { ...output, date } });
    } catch (error) {
      lastError = error;
      console.error("receipt read failed", typeof model === "string" ? model : model.modelId, describe(error));
      if (!isQuotaError(error)) break;
    }
  }
  if (isQuotaError(lastError)) {
    return Response.json(
      { error: "Today’s free receipt reading is used up. It resets tomorrow; you can add the items by hand." },
      { status: 429 },
    );
  }
  return Response.json({ error: "Couldn’t read that receipt. You can add the items by hand." }, { status: 502 });
}

type Image = { type: "file"; mediaType: string; data: Uint8Array };

async function read(model: Parameters<typeof generateText>[0]["model"], images: Image[], today: string) {
  const { output } = await generateText({
    model,
    maxRetries: 1,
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
              "in their own fields, not in items. Use numbers without currency symbols or thousands separators. " +
              `Today is ${today}; the purchase is on or before today, usually within the last few days. ` +
              "Copy the printed date into dateText exactly as printed. " +
              "If the text is not a receipt, return an empty items list.",
          },
          ...images,
        ],
      },
    ],
  });
  return output;
}

function statusOf(error: unknown): number | undefined {
  if (RetryError.isInstance(error)) return statusOf(error.lastError);
  if (APICallError.isInstance(error)) return error.statusCode;
  return undefined;
}

function isQuotaError(error: unknown) {
  return statusOf(error) === 429;
}

function describe(error: unknown) {
  const status = statusOf(error);
  const message = error instanceof Error ? error.message : String(error);
  return status ? `${status} ${message}` : message;
}
