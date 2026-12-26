"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, Image as ImageIcon, LoaderCircle, MessageSquareText, Share2, Users } from "lucide-react";
import { formatMoney } from "@/lib/format";
import { MESSAGE_DIVIDER, fullMessage, partHeading, partRow, personMessage, plainAmount, type SplitSummary } from "@/lib/receipt";
import { drawSplitPicture } from "@/lib/split-picture";

type View = "menu" | "picture" | "people" | "full";
type Colors = Record<string, { dot: string; hex: string }>;
type Outcome = "shared" | "copied" | "closed" | "failed";
type Props = { summary: SplitSummary; colors: Colors; meId: string | null };

const canShareText = () => typeof navigator.share === "function";
const FAILED = "That didn’t work. Please try again.";

async function copyText(text: string): Promise<Outcome> {
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

/** Opens the share sheet, or copies where the browser has none. */
async function shareText(text: string): Promise<Outcome> {
  if (!canShareText()) return copyText(text);
  try {
    await navigator.share({ text });
    return "shared";
  } catch (e) {
    return (e as Error).name === "AbortError" ? "closed" : "failed";
  }
}

/** Runs one tap at a time: `busy` names the button that is working, `done` the one that just finished. */
function useTap() {
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(null), 2000);
    return () => clearTimeout(t);
  }, [done]);

  async function tap(key: string, work: () => Promise<Outcome>) {
    if (running.current) return "closed";
    running.current = true;
    setBusy(key);
    setDone(null);
    setError(null);
    const outcome = await work();
    running.current = false;
    setBusy(null);
    if (outcome === "copied") setDone(key);
    if (outcome === "failed") setError(FAILED);
    return outcome;
  }
  return { busy, done, error, tap };
}

/** "Share the split": a menu with a picture, a message for each person, or one full message. */
export function ShareSplit(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [sent, setSent] = useState<Record<string, "Shared" | "Copied">>({});
  const open = view !== null;

  useEffect(() => {
    if (!open) return;
    dialog.current?.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  const close = () => dialog.current?.close();
  const back = () => setView("menu");

  return (
    <>
      <button
        type="button"
        onClick={() => setView("menu")}
        aria-haspopup="dialog"
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky py-3.5 font-bold text-white transition active:scale-[.98]"
      >
        <Share2 size={18} /> Share the split
      </button>

      {open && (
        <dialog
          ref={dialog}
          onClose={() => setView(null)}
          aria-label="Share the split"
          className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-ink backdrop:bg-black/40"
        >
          {view === "menu" ? (
            <div className="flex h-full items-end justify-center" onClick={(e) => e.target === e.currentTarget && close()}>
              <section className="w-full max-w-md rounded-t-3xl bg-card px-4 pt-3 shadow-xl">
                <span aria-hidden className="mx-auto block h-1 w-10 rounded-full bg-line" />
                <h2 className="mb-3 mt-4 px-1 text-xl font-extrabold">Share the split</h2>
                <div className="space-y-2.5">
                  <Choice icon={<ImageIcon size={22} />} tint="bg-sky-soft text-sky" title="Picture" detail="One image with everyone’s total" onClick={() => setView("picture")} />
                  <Choice
                    icon={<Users size={22} />}
                    tint="bg-mint-soft text-mint-ink"
                    title="A message for each person"
                    detail="Only their own total and items"
                    onClick={() => setView("people")}
                  />
                  <Choice
                    icon={<MessageSquareText size={22} />}
                    tint="bg-violet-soft text-violet"
                    title="Full message"
                    detail="Everyone’s totals and items"
                    onClick={() => setView("full")}
                  />
                </div>
                <button type="button" onClick={close} className="mt-1 w-full py-3.5 font-bold text-muted">
                  Cancel
                </button>
                <div className="pb-safe" />
              </section>
            </div>
          ) : (
            <div className="h-full overflow-y-auto overscroll-contain bg-bg">
              <div className="mx-auto flex min-h-full max-w-md flex-col px-4">
                {view === "picture" && <PictureView {...props} back={back} />}
                {view === "people" && <PeopleView {...props} back={back} sent={sent} onSent={(id, how) => setSent((s) => ({ ...s, [id]: how }))} />}
                {view === "full" && <FullView {...props} back={back} />}
              </div>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}

function Choice({ icon, tint, title, detail, onClick }: { icon: React.ReactNode; tint: string; title: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3.5 rounded-2xl bg-bg p-3.5 text-left transition active:scale-[.98] active:bg-card-2">
      <span aria-hidden className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tint}`}>
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
    </button>
  );
}

function Header({ title, detail, back }: { title: string; detail: string; back: () => void }) {
  return (
    <>
      <header className="flex items-center gap-2 pb-2 pt-6">
        <button type="button" onClick={back} aria-label="Back" className="-ml-2 rounded-full p-2 text-muted">
          <ChevronLeft size={24} />
        </button>
        <h2 className="truncate text-2xl font-extrabold tracking-tight">{title}</h2>
      </header>
      <p className="mb-4 px-1 text-sm text-muted">{detail}</p>
    </>
  );
}

function Action({
  label,
  icon,
  busy,
  done,
  disabled,
  main,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  busy: boolean;
  done?: boolean;
  disabled?: boolean;
  main?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      className={`flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 font-bold transition active:scale-[.98] disabled:opacity-60 ${main ? "bg-sky text-white" : "bg-card ring-1 ring-line"}`}
    >
      {busy ? <LoaderCircle size={18} className="animate-spin" /> : done ? <Check size={18} /> : icon} {done ? "Copied" : label}
    </button>
  );
}

function Footer({ error, children }: { error: string | null; children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 mt-auto bg-bg pt-4">
      {error && (
        <p role="alert" className="mb-3 text-center text-sm font-semibold text-coral">
          {error}
        </p>
      )}
      <div className="flex gap-2.5 pb-4">{children}</div>
      <div className="pb-safe" />
    </div>
  );
}

function PictureView({ summary, colors, back }: Props & { back: () => void }) {
  const hasItems = summary.parts.some((p) => p.rows.length > 0);
  const [withItems, setWithItems] = useState(false);
  const [picture, setPicture] = useState<{ withItems: boolean; blob: Blob; url: string } | null>(null);
  const [broken, setBroken] = useState(false);
  const { busy, done, error, tap } = useTap();

  // Drawn before Share is tapped: phones only open the share sheet straight from a tap.
  // The receipt can't change while this is open, so only the switch redraws it.
  const input = useRef({ summary, colors });
  useEffect(() => {
    let stale = false;
    let url: string | null = null;
    setBroken(false);
    drawSplitPicture(input.current.summary, input.current.colors, withItems)
      .then((blob) => {
        if (stale) return;
        url = URL.createObjectURL(blob);
        setPicture({ withItems, blob, url });
      })
      .catch(() => {
        if (!stale) setBroken(true);
      });
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [withItems]);

  const ready = picture?.withItems === withItems ? picture : null;
  const fileName = `${summary.title} ${summary.date}`.replace(/[\\/:*?"<>|,]+/g, "").trim() + ".png";
  const toFile = (blob: Blob) => new File([blob], fileName, { type: "image/png" });
  const canShare = ready ? typeof navigator.canShare === "function" && navigator.canShare({ files: [toFile(ready.blob)] }) : true;

  async function share(blob: Blob): Promise<Outcome> {
    try {
      if (canShare) {
        await navigator.share({ files: [toFile(blob)] });
        return "shared";
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "copied";
    } catch (e) {
      return (e as Error).name === "AbortError" ? "closed" : "failed";
    }
  }

  function save(url: string) {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
  }

  const alt = `${summary.title}, ${summary.date}. Total ${formatMoney(summary.total, summary.currency)}. ${summary.parts
    .map((p) => `${p.name} ${formatMoney(p.amount, summary.currency)}`)
    .join(", ")}.`;

  return (
    <>
      <Header title="Picture" detail="This is the image your friends will get." back={back} />
      {hasItems && (
        <div className="mb-4 flex rounded-full bg-card-2 p-1 text-sm font-bold" role="group" aria-label="What the picture shows">
          {[false, true].map((on) => (
            <button
              key={String(on)}
              type="button"
              aria-pressed={withItems === on}
              onClick={() => setWithItems(on)}
              className={`flex-1 rounded-full py-2.5 transition ${withItems === on ? "bg-card text-ink shadow-sm" : "text-muted"}`}
            >
              {on ? "With items" : "Totals"}
            </button>
          ))}
        </div>
      )}
      {ready ? (
        // eslint-disable-next-line @next/next/no-img-element -- a picture made on the device
        <img src={ready.url} alt={alt} className="w-full rounded-2xl" />
      ) : broken ? (
        <p role="alert" className="rounded-2xl bg-card p-5 text-center text-sm font-semibold text-coral ring-1 ring-line">
          The picture couldn’t be made. Go back and try again, or send a message.
        </p>
      ) : (
        <div role="status" aria-label="Making the picture" className="flex h-64 items-center justify-center rounded-2xl bg-card-2 text-muted">
          <LoaderCircle size={24} className="animate-spin" />
        </div>
      )}
      <Footer error={error}>
        <Action label="Save" icon={<Download size={18} />} busy={false} disabled={!ready} onClick={() => ready && save(ready.url)} />
        <Action
          main
          label={canShare ? "Share" : "Copy"}
          icon={canShare ? <Share2 size={18} /> : <Copy size={18} />}
          busy={busy === "share"}
          done={done === "share"}
          disabled={!ready || busy !== null}
          onClick={() => ready && tap("share", () => share(ready.blob))}
        />
      </Footer>
    </>
  );
}

function PeopleView({ summary, colors, meId, back, sent, onSent }: Props & { back: () => void; sent: Record<string, "Shared" | "Copied">; onSent: (id: string, how: "Shared" | "Copied") => void }) {
  const { busy, error, tap } = useTap();
  const others = summary.parts.filter((p) => p.person_id !== meId);
  const me = summary.parts.find((p) => p.person_id === meId);
  const canShare = canShareText();

  const heading = (p: SplitSummary["parts"][number]) => (
    <div className="flex items-baseline justify-between gap-3">
      <h3 className="flex min-w-0 items-center gap-2 font-bold">
        <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${colors[p.person_id]?.dot ?? "bg-muted"}`} />
        <span dir="auto" className="truncate">
          {p.name}
        </span>
      </h3>
      <span className="shrink-0 font-bold tabular-nums">{formatMoney(p.amount, summary.currency)}</span>
    </div>
  );

  return (
    <>
      <Header title="A message for each person" detail="Each friend gets only their own part." back={back} />
      <div className="space-y-3 pb-6">
        {error && (
          <p role="alert" className="text-center text-sm font-semibold text-coral">
            {error}
          </p>
        )}
        {others.map((p) => {
          const how = sent[p.person_id];
          return (
            <section key={p.person_id} className="rounded-3xl bg-card p-4 ring-1 ring-line">
              {heading(p)}
              {p.rows.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm text-muted">
                  {p.rows.map((r, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span dir="auto" className="min-w-0 truncate">
                        {r.label}
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums">{plainAmount(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={busy !== null}
                aria-busy={busy === p.person_id}
                onClick={async () => {
                  const outcome = await tap(p.person_id, () => shareText(personMessage(summary, p)));
                  if (outcome === "shared") onSent(p.person_id, "Shared");
                  if (outcome === "copied") onSent(p.person_id, "Copied");
                }}
                className={`mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3 font-bold transition active:scale-[.98] disabled:opacity-60 ${how ? "bg-mint-soft text-mint-ink" : "bg-sky text-white"}`}
              >
                {busy === p.person_id ? <LoaderCircle size={18} className="animate-spin" /> : how ? <Check size={18} /> : canShare ? <Share2 size={18} /> : <Copy size={18} />}
                <span className="truncate">{how ? `${how} · ${canShare ? "send" : "copy"} again` : `${canShare ? "Send to" : "Copy for"} ${p.name}`}</span>
              </button>
            </section>
          );
        })}
        {!others.length && <p className="rounded-3xl bg-card p-4 text-sm text-muted ring-1 ring-line">Nobody else has a share in this receipt.</p>}
        {me && (
          <section className="rounded-3xl bg-card p-4 ring-1 ring-line">
            {heading(me)}
            <p className="mt-1 text-sm text-muted">Your own share, nothing to send</p>
          </section>
        )}
        <div className="pb-safe" />
      </div>
    </>
  );
}

function FullView({ summary, back }: Props & { back: () => void }) {
  const { busy, done, error, tap } = useTap();
  const text = fullMessage(summary);
  const divider = (
    <p aria-hidden className="overflow-hidden whitespace-nowrap">
      {MESSAGE_DIVIDER}
    </p>
  );

  return (
    <>
      <Header title="Full message" detail="Everyone’s totals and items in one text." back={back} />
      <section className="break-words rounded-3xl bg-card p-4 text-sm leading-snug ring-1 ring-line">
        <p dir="auto">
          {summary.title} · {summary.date}
        </p>
        {summary.parts.map((p) => (
          <div key={p.person_id}>
            {divider}
            <p dir="auto" className="font-extrabold">
              {partHeading(p, summary.currency)}
            </p>
            {p.rows.map((r, i) => (
              <p key={i} dir="auto">
                {partRow(r)}
              </p>
            ))}
          </div>
        ))}
        {divider}
        <p className="font-extrabold">
          Total: {summary.currency} {plainAmount(summary.total)}
        </p>
      </section>
      <p className="mt-2 px-1 text-xs text-muted">Bold shows in WhatsApp. Some other apps show stars instead.</p>
      <Footer error={error}>
        <Action
          main={!canShareText()}
          label="Copy"
          icon={<Copy size={18} />}
          busy={busy === "copy"}
          done={done === "copy"}
          disabled={busy !== null}
          onClick={() => tap("copy", () => copyText(text))}
        />
        {canShareText() && (
          <Action main label="Share" icon={<Share2 size={18} />} busy={busy === "share"} disabled={busy !== null} onClick={() => tap("share", () => shareText(text))} />
        )}
      </Footer>
    </>
  );
}
