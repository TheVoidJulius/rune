"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useBooking } from "@/lib/store";
import { CATEGORIES, gateFor, seatInfo } from "@/lib/venue";
import { findBestSeats } from "@/lib/booking";
import { inr, lightingFor } from "@/lib/events";

const indexCache = new Map<string, Promise<Record<string, unknown>>>();
function panoIndex(base: string) {
  let p = indexCache.get(base);
  if (!p) {
    p = fetch(`${base}/index.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
    indexCache.set(base, p);
  }
  return p;
}

/** Barcode stripes derived from the seat id, so every ticket looks different. */
function Barcode({ code }: { code: string }) {
  const bars = useMemo(() => {
    let h = 2166136261;
    const out: number[] = [];
    for (let i = 0; i < 34; i++) {
      h = Math.imul(h ^ code.charCodeAt(i % code.length) ^ i, 16777619);
      out.push(1 + ((h >>> 0) % 3));
    }
    return out;
  }, [code]);
  return (
    <div className="flex h-full items-stretch gap-[2px]" aria-hidden>
      {bars.map((w, i) => (
        <span key={i} className={i % 2 ? "bg-transparent" : "bg-[#1b2240]"} style={{ width: w }} />
      ))}
    </div>
  );
}

/** The seat you dived down to, as a ticket: your view, where it is, the price, and an upgrade. */
export default function SeatTicket() {
  const venue = useBooking((s) => s.venue)!;
  const event = useBooking((s) => s.event)!;
  const mode = useBooking((s) => s.mode);
  const closeSeat = useBooking((s) => s.closeSeat);
  const selected = useBooking((s) => s.selected);
  useBooking((s) => s.statusVersion);
  const [hasView, setHasView] = useState(false);

  const base = venue.config.views[lightingFor(event)];
  const info = closeSeat >= 0 ? seatInfo(venue, closeSeat) : null;
  const block = info?.section.id;

  useEffect(() => {
    if (!block) return;
    let alive = true;
    panoIndex(base).then((idx) => alive && setHasView(block in idx));
    return () => {
      alive = false;
    };
  }, [base, block]);

  const upgrade = useMemo(() => {
    if (!info) return null;
    const { statuses } = useBooking.getState();
    const present = CATEGORIES.filter((c) => venue.sections.some((s) => s.category === c));
    const better = present.slice(0, present.indexOf(info.section.category)).reverse(); // nearest step up first
    for (const c of better) {
      const seats = findBestSeats(venue, statuses, 1, c, new Set(selected));
      if (seats) return { seat: seats[0], category: c, extra: event.prices[c] - event.prices[info.section.category] };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.index, selected, venue, event]);

  const open = mode === "closeup" && info && selected.includes(info.index);
  const s = info?.section;
  const { removeSeat, toggleSeat, closeup, focus, viewFromSeat, setCheckoutOpen } = useBooking.getState();

  return (
    <AnimatePresence>
      {open && info && s && (
        <motion.section
          key={info.index}
          aria-label={`Ticket for row ${info.row}, seat ${info.number}`}
          initial={{ opacity: 0, y: 40, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30 }}
          transition={{ type: "spring", damping: 26, stiffness: 260, delay: 0.35 }}
          className="pointer-events-auto absolute bottom-5 left-1/2 z-30 flex w-[min(680px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-[18px] bg-[#f5f3ee] text-[#141a33] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] max-md:flex-col"
        >
          {/* your view */}
          <div className="relative min-h-[150px] w-[38%] shrink-0 overflow-hidden bg-[#1a2140] max-md:w-full">
            {hasView ? (
              <div
                className="absolute inset-0 bg-no-repeat"
                style={{ backgroundImage: `url(${base}/${s.id}.jpg)`, backgroundSize: "300% auto", backgroundPosition: "50% 56%" }}
                role="img"
                aria-label={`The view from ${s.kind === "skybox" ? s.block : `block ${s.block}`}`}
              />
            ) : (
              <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#26315a] to-[#0f1530] px-4 text-center text-xs text-[#c3c9dc]">
                Photoreal view for this block is still rendering. You can look around in 3D.
              </div>
            )}
            <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-score" aria-hidden />
              {s.kind === "skybox" ? "Your view from the box" : "Your view"}
            </span>
          </div>

          {/* details */}
          <div className="flex flex-1 flex-col p-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6b7290]">
              {s.stand} · {s.tier}
            </div>
            <div className="signage mt-1 text-3xl font-extrabold">{s.kind === "skybox" ? s.block : `Block ${s.block}`}</div>
            <dl className="mt-3 flex gap-7">
              {[
                ["Row", info.row],
                ["Seat", String(info.number)],
                [s.kind === "skybox" ? "Entry" : "Gate", s.kind === "skybox" ? "VIP" : gateFor(s)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6b7290]">{k}</dt>
                  <dd className="signage text-3xl font-bold tabular">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
              {hasView && (
                <button onClick={() => viewFromSeat(info.index)} className="rounded-[10px] bg-[#141a33] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#232b52]">
                  See the view
                </button>
              )}
              {upgrade && upgrade.extra > 0 && (
                <button
                  onClick={() => {
                    removeSeat(info.index);
                    toggleSeat(upgrade.seat);
                    closeup(upgrade.seat);
                  }}
                  className="rounded-[10px] bg-[#ff6a1a] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#ff7d38]"
                >
                  Upgrade to {upgrade.category} · +{inr(upgrade.extra)}
                </button>
              )}
              <button onClick={() => focus(s.index)} className="rounded-[10px] px-3 py-2 text-sm font-medium text-[#4b5272] underline-offset-4 hover:underline">
                Keep my seat
              </button>
            </div>
          </div>

          {/* stub */}
          <div className="flex w-[120px] shrink-0 flex-col items-center justify-between border-l-2 border-dashed border-[#d6d2c8] p-4 max-md:w-full max-md:flex-row max-md:border-l-0 max-md:border-t-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6b7290]">INR</div>
            <div className="h-16 max-md:h-8">
              <Barcode code={info.id} />
            </div>
            <div className="text-center">
              <div className="signage text-2xl font-bold tabular text-[#e2561a]">{inr(event.prices[s.category])}</div>
              <button onClick={() => setCheckoutOpen(true)} className="mt-1 text-xs font-semibold text-[#141a33] underline underline-offset-4">
                Checkout{selected.length > 1 ? ` (${selected.length})` : ""}
              </button>
            </div>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}

