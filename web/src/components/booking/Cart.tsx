"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useBooking } from "@/lib/store";
import { CATEGORIES, CATEGORY_COLOR, seatInfo, type Category } from "@/lib/venue";
import { MAX_SEATS, priceBreakdown } from "@/lib/booking";
import { inr } from "@/lib/events";

export default function Cart() {
  const venue = useBooking((s) => s.venue)!;
  const event = useBooking((s) => s.event)!;
  const selected = useBooking((s) => s.selected);
  const viewSeat = useBooking((s) => s.viewSeat);
  const { removeSeat, clearSelection, viewFromSeat, bestAvailable, setCheckoutOpen } = useBooking.getState();
  const [qty, setQty] = useState(2);
  const [cat, setCat] = useState<Category | null>(null);

  const mode = useBooking((s) => s.mode);

  const seats = selected.map((i) => seatInfo(venue, i));
  const { subtotal } = priceBreakdown(seats.map((s) => event.prices[s.section.category]));

  // the seat close-up has its own ticket card
  if (mode === "closeup") return null;

  return (
    <div className="absolute bottom-4 right-4 z-20 w-[360px] max-md:inset-x-3 max-md:bottom-3 max-md:w-auto">
      <div className="panel overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          {seats.length === 0 ? (
            <motion.div key="best" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="p-4">
              <h2 className="signage text-2xl font-bold">Find seats together</h2>
              <p className="mt-1 text-xs text-dim">We pick the best free seats side by side. Or tap seats on the map yourself.</p>
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="text-sm">How many</span>
                <div className="flex items-center rounded-[10px] border border-line">
                  <button aria-label="One fewer seat" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-9 w-9 rounded-l-[10px] text-lg transition-colors hover:bg-stand-2 disabled:text-line">−</button>
                  <span className="signage tabular w-8 text-center text-2xl font-bold" aria-live="polite">{qty}</span>
                  <button aria-label="One more seat" disabled={qty >= MAX_SEATS} onClick={() => setQty((q) => Math.min(MAX_SEATS, q + 1))} className="h-9 w-9 rounded-r-[10px] text-lg transition-colors hover:bg-stand-2 disabled:text-line">+</button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Price">
                {[null, ...CATEGORIES.filter((c) => venue.sections.some((s) => s.category === c))].map((c) => (
                  <button
                    key={c ?? "any"}
                    onClick={() => setCat(c)}
                    aria-pressed={cat === c}
                    className={`flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1 text-xs transition-colors ${cat === c ? "border-flood bg-flood font-semibold text-night" : "border-line text-dim hover:text-flood"}`}
                  >
                    {c && <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} aria-hidden />}
                    {c ?? "Any price"}
                  </button>
                ))}
              </div>
              <button onClick={() => bestAvailable(qty, cat)} className="btn-go mt-4 w-full">
                Find {qty} {qty === 1 ? "seat" : "seats together"}
              </button>
            </motion.div>
          ) : (
            <motion.div key="cart" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="flex items-baseline justify-between px-4 pt-4">
                <h2 className="signage text-2xl font-bold">Your {seats.length === 1 ? "seat" : `${seats.length} seats`}</h2>
                <button onClick={clearSelection} className="text-xs text-dim underline-offset-4 hover:text-flood hover:underline">
                  Clear all
                </button>
              </div>
              <ul className="scroll-thin mt-2 max-h-[30vh] overflow-y-auto px-2 max-md:max-h-28">
                <AnimatePresence initial={false}>
                  {seats.map((s) => (
                    <motion.li
                      key={s.index}
                      layout
                      initial={{ opacity: 0, x: 16 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 16 }}
                      className="flex items-center gap-3 rounded-[10px] px-2 py-1.5"
                    >
                      <span className="h-8 w-[3px] rounded-full" style={{ background: CATEGORY_COLOR[s.section.category] }} aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="signage text-xl font-bold">
                          Row {s.row}, Seat {s.number}
                        </div>
                        <div className="truncate text-xs text-dim">
                          Block {s.section.block}, {s.section.category} <span className="tabular">{inr(event.prices[s.section.category])}</span>
                        </div>
                      </div>
                      <button
                        onClick={() => viewFromSeat(s.index)}
                        aria-label={`See the view from row ${s.row}, seat ${s.number}`}
                        title="See the view"
                        className={`grid h-8 w-8 place-items-center rounded-[8px] transition-colors ${viewSeat === s.index ? "bg-score text-score-ink" : "text-dim hover:bg-stand-2 hover:text-flood"}`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" /><circle cx="12" cy="12" r="3" /></svg>
                      </button>
                      <button
                        onClick={() => removeSeat(s.index)}
                        aria-label={`Remove row ${s.row}, seat ${s.number}`}
                        title="Remove"
                        className="grid h-8 w-8 place-items-center rounded-[8px] text-dim transition-colors hover:bg-stand-2 hover:text-flood"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <div className="mt-2 space-y-2 border-t border-line p-4 pt-3">
                {viewSeat === -1 && (
                  <button onClick={() => viewFromSeat(seats[0].index)} className="btn-quiet w-full">
                    See the view from {seats.length === 1 ? "your seat" : "these seats"}
                  </button>
                )}
                <button onClick={() => setCheckoutOpen(true)} className="btn-go w-full justify-between">
                  <span>Continue to checkout</span>
                  <span className="tabular">{inr(subtotal)}</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
