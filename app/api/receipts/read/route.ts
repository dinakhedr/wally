import { generateText, Output } from "ai";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

// Reading a few receipt photos can take a while.
export const maxDuration = 60;

const MODEL = "google/gemini-3.8-flash";
const MAX_IMAGES = 6;
const MAX_BYTES = 4 * 1024 * 1024;

const schema = z.object({
  vendor: z.string().nullable().describe("Shop, supermarket, cafe or restaurant name as printed, or null"),
  date: z.string().nullable().describe("Purchase date as YYYY-MM-DD, or null if not shown"),
  currency: z.string().nullable().describe("Currency code such as EGP, or null"),
  items: z
    .array(
      z.object({
        name: z.string().describe("Item name as printed (keep Arabic as Arabic)"),
        quantity: z.number().nullable(),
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

  try {
    const { output } = await generateText({
      model: MODEL,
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
                "Read every purchased item with its line total. Put delivery, service charge, tax/VAT, tips, other fees and receipt-level discounts " +
                "in their own fields, not in items. Use numbers without currency symbols or thousands separators. " +
                "If the text is not a receipt, return an empty items list.",
            },
            ...images,
          ],
        },
      ],
    });
    return Response.json({ reading: output });
  } catch (error) {
    console.error("receipt read failed", error);
    return Response.json({ error: "Couldn’t read that receipt. You can add the items by hand." }, { status: 502 });
  }
}
