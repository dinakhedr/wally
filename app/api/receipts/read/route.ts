import { requireUser } from "@/lib/supabase/server";
import { readReceipt } from "@/lib/read-receipt";

// Reading a few receipt photos can take a while. lib/read-receipt.ts stops
// before this limit, so the phone always gets a proper answer.
export const maxDuration = 60;

const MAX_IMAGES = 6;
const MAX_BYTES = 4 * 1024 * 1024;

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

  const result = await readReceipt(images);
  if ("error" in result) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ reading: result.reading });
}
