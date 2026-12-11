"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

/** Copies (or shares, on phones) a plain-text summary of who owes what. */
export function CopySummary({ text }: { text: string }) {
  const [done, setDone] = useState(false);

  async function go() {
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch {
      // The person closed the share sheet.
    }
  }

  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <button type="button" onClick={go} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky py-3.5 font-bold text-white">
      {done ? <Check size={18} /> : canShare ? <Share2 size={18} /> : <Copy size={18} />} {done ? "Copied" : "Share the split"}
    </button>
  );
}
