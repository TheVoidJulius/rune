"use client";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useBooking } from "@/lib/store";
import { CATEGORIES, gateFor, seatInfo } from "@/lib/venue";
import { findBestSeats } from "@/lib/booking";
import { artFor, inr, lightingFor } from "@/lib/events";
import { PaperTicket } from "@/components/ticket/PaperTicket";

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

  const price = s ? event.prices[s.category] : 0;
  const where = s ? (s.kind === "skybox" ? s.block : `Block ${s.block}`) : "";

  return (
    <AnimatePresence>
      {open && info && s && (
        <motion.div
          key={info.index}
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          transition={{ type: "spring", damping: 26, stiffness: 240, delay: 0.35 }}
          className="pointer-events-auto absolute z-30 [--notch:var(--color-night)] max-md:inset-x-3 max-md:bottom-3 md:bottom-5 md:right-5 md:w-[372px]"
        >
          <PaperTicket
            compact
            barcodeFromMd
            artBg={event.block}
            artLabel={
              <span className="flex items-center gap-1.5 rounded-full bg-ink/70 px-2.5 py-1 text-xs font-semibold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-score" aria-hidden />
                {s.kind === "skybox" ? "Your view from the box" : "Your view"}
              </span>
            }
            artNode={
              hasView ? (
                <div
                  className="absolute inset-0 bg-no-repeat"
                  style={{ backgroundImage: `url(${base}/${s.id}.jpg)`, backgroundSize: "300% auto", backgroundPosition: "50% 56%" }}
                  role="img"
                  aria-label={`The view from ${where}`}
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={artFor(event)} alt="" className="absolute -bottom-4 left-1/2 w-[105%] max-w-none -translate-x-1/2" />
              )
            }
            title={where}
            fields={[
              { label: "Row", value: info.row },
              { label: "Seat", value: String(info.number), align: "end" },
              { label: s.kind === "skybox" ? "Entry" : "Gate", value: s.kind === "skybox" ? "VIP lift" : gateFor(s) },
              { label: s.category, value: inr(price), align: "end" },
            ]}
            code={`${event.id}-${info.id}`}
            footer={
              <div className="mt-4 space-y-2">
                <div className="flex gap-2">
                  {hasView && (
                    <button onClick={() => viewFromSeat(info.index)} className="flex-1 rounded-full bg-ink py-3 text-sm font-semibold text-white transition-colors hover:bg-stand-2">
                      See the view
                    </button>
                  )}
                  <button onClick={() => setCheckoutOpen(true)} className="btn-go flex-1 py-3 text-sm">
                    Checkout{selected.length > 1 ? ` (${selected.length})` : ""}
                  </button>
                </div>
                {upgrade && upgrade.extra > 0 && (
                  <button
                    onClick={() => {
                      removeSeat(info.index);
                      toggleSeat(upgrade.seat);
                      closeup(upgrade.seat);
                    }}
                    className="flex w-full items-center justify-between rounded-full bg-cobalt py-2 pl-4 pr-2 text-sm font-semibold text-white transition-colors hover:bg-cobalt-2"
                  >
                    <span>Upgrade to {upgrade.category}</span>
                    <span className="tabular rounded-full bg-white/20 px-3 py-1">+{inr(upgrade.extra)}</span>
                  </button>
                )}
                <button onClick={() => focus(s.index)} className="w-full py-1 text-sm font-medium text-ink-dim underline-offset-4 hover:underline">
                  Keep this seat and pick more
                </button>
              </div>
            }
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
