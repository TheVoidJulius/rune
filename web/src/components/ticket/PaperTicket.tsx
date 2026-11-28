"use client";
// The paper ticket: art on top, notched tear lines, details, barcode.
// Used by the seat close-up, checkout and My tickets.
import { useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

export interface TicketField {
  label: string;
  value: string;
  align?: "end";
}

/** Barcode stripes derived from a code, so every ticket's barcode differs. */
export function Barcode({ code, className = "" }: { code: string; className?: string }) {
  const bars = useMemo(() => {
    let h = 2166136261;
    const out: number[] = [];
    for (let i = 0; i < 58; i++) {
      h = Math.imul(h ^ code.charCodeAt(i % code.length) ^ (i * 31), 16777619);
      out.push(1 + ((h >>> 0) % 4));
    }
    return out;
  }, [code]);
  return (
    <div className={`flex w-full items-stretch gap-[2px] overflow-hidden ${className}`} aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className={`shrink-0 ${i % 2 ? "" : "bg-ink"}`} style={{ width: w * 1.5 }} />
      ))}
    </div>
  );
}

/** A tear line: dashes across, with a notch bitten out of each edge. */
export function Perforation() {
  return (
    <div className="relative my-4 h-0" aria-hidden>
      <span className="absolute -left-[26px] -top-[11px] h-[22px] w-[22px] rounded-full bg-[var(--notch,var(--color-cobalt))]" />
      <span className="absolute -right-[26px] -top-[11px] h-[22px] w-[22px] rounded-full bg-[var(--notch,var(--color-cobalt))]" />
      <div className="border-t-2 border-dashed border-cobalt-2/45" />
    </div>
  );
}

export function PaperTicket({
  art,
  artNode,
  artBg,
  artLabel,
  title,
  subtitle,
  fields,
  code,
  footer,
  compact = false,
  barcodeFromMd = false,
}: {
  art?: string;
  /** replaces the stadium cut-out, e.g. a crop of the seat's view */
  artNode?: React.ReactNode;
  artBg: string;
  artLabel?: React.ReactNode;
  title: string;
  subtitle?: string;
  fields: TicketField[];
  code: string;
  footer?: React.ReactNode;
  compact?: boolean;
  /** drop the barcode on small screens (pre-purchase tickets, where space is tight) */
  barcodeFromMd?: boolean;
}) {
  return (
    <article aria-label={`Ticket: ${title}`} className="relative min-w-0 rounded-[30px] bg-paper p-3 pb-5 text-ink shadow-[0_30px_70px_-30px_rgba(3,8,40,0.9)]">
      <div className={`relative overflow-hidden rounded-[22px] ${compact ? "h-32" : "h-44"}`} style={{ background: artBg }}>
        {/* stadium cut-out, slightly oversized so it breaks the frame */}
        {artNode ?? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={art} alt="" className="absolute bottom-1 left-1/2 w-[84%] max-w-none -translate-x-1/2 drop-shadow-[0_18px_20px_rgba(11,22,80,0.35)]" />
        )}
        {artLabel && <div className="absolute left-3 top-3">{artLabel}</div>}
      </div>
      <div className="px-3">
        <h3 className={`signage mt-4 ${compact ? "text-3xl" : "text-[2.6rem]"} leading-[0.9]`}>{title}</h3>
        {subtitle && <p className="mt-1.5 text-sm font-medium text-ink-dim">{subtitle}</p>}
        <Perforation />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {fields.map((f) => (
            <div key={f.label} className={f.align === "end" ? "text-right" : ""}>
              <dt className="text-sm text-ink-dim">{f.label}</dt>
              <dd className="text-[1.05rem] font-bold leading-tight">{f.value}</dd>
            </div>
          ))}
        </dl>
        <div className={barcodeFromMd ? "max-md:hidden" : ""}>
          <Perforation />
          <Barcode code={code} className={compact ? "h-12" : "h-16"} />
          <p className="tabular mt-1.5 truncate text-xs text-ink-dim">{code}</p>
        </div>
        {footer}
      </div>
    </article>
  );
}

/**
 * Slide the lime knob to the end to reveal (as on the reference ticket).
 * The knob is a real button: Enter/Space or a click reveals too.
 */
export function SlideToReveal({ label, onReveal }: { label: string; onReveal: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const drag = useRef<{ start: number; max: number; moved: boolean } | null>(null);
  const reduce = useReducedMotion();

  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved || x > d.max * 0.75) {
      setX(d.max);
      setTimeout(onReveal, reduce ? 0 : 160);
    } else setX(0);
  };

  return (
    <div ref={track} className="relative mt-5 flex h-[68px] items-center rounded-full bg-cobalt p-1.5 text-white">
      <motion.button
        type="button"
        aria-label={label}
        onClick={(e) => {
          if (e.detail === 0) onReveal(); // keyboard activation
        }}
        onPointerDown={(e) => {
          const t = track.current!;
          drag.current = { start: e.clientX - x, max: t.clientWidth - 68, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const nx = Math.max(0, Math.min(d.max, e.clientX - d.start));
          if (Math.abs(nx - x) > 3) d.moved = true;
          setX(nx);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        animate={{ x }}
        transition={drag.current ? { duration: 0 } : { type: "spring", damping: 30, stiffness: 400 }}
        className="relative z-10 grid h-14 w-14 shrink-0 cursor-grab touch-none place-items-center rounded-full bg-score text-score-ink active:cursor-grabbing"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4" />
        </svg>
      </motion.button>
      <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-3 pl-14 text-[1.05rem] font-semibold">
        {label}
        <span className="flex text-white/80" aria-hidden style={{ animation: reduce ? undefined : "nudge 1.4s ease-in-out infinite" }}>
          ›››
        </span>
      </span>
    </div>
  );
}
