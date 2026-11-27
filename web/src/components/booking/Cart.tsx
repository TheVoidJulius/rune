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

  const seats = selected.map((i) => seatInfo(venue, i));
  const { subtotal } = priceBreakdown(seats.map((s) => event.prices[s.section.category]));

  return (
    <div className="absolute bottom-4 right-4 z-20 w-[340px] max-md:inset-x-3 max-md:bottom-3 max-md:w-auto">
      <div className="glass overflow-hidden rounded-2xl">
        <AnimatePresence initial={false} mode="popLayout">
          {seats.length === 0 ? (
            <motion.div key="best" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="p-4">
              <div className="text-sm font-semibold">Quick pick</div>
              <p className="mt-0.5 text-xs text-white/50">We&apos;ll find the best seats together, or click seats on the map.</p>
              <div className="mt-3 flex items-center gap-3">
                <div className="flex items-center rounded-xl bg-white/5">
                  <button aria-label="Fewer seats" onClick={() => setQty((q) => Math.max(1, q - 1))} className="h-9 w-9 rounded-xl text-lg hover:bg-white/10">−</button>
                  <span className="w-7 text-center text-sm font-semibold tabular-nums">{qty}</span>
                  <button aria-label="More seats" onClick={() => setQty((q) => Math.min(MAX_SEATS, q + 1))} className="h-9 w-9 rounded-xl text-lg hover:bg-white/10">+</button>
                </div>
                <div className="flex flex-1 flex-wrap gap-1">
                  {[null, ...CATEGORIES].map((c) => (
                    <button
                      key={c ?? "any"}
                      onClick={() => setCat(c)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${cat === c ? "bg-white text-black" : "bg-white/5 text-white/70 hover:bg-white/10"}`}
                    >
                      {c ? (
                        <span className="flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} />
                          {c}
                        </span>
                      ) : (
                        "Any"
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => bestAvailable(qty, cat)} className="btn-primary mt-3 w-full">
                Find best {qty} {qty === 1 ? "seat" : "seats"}
              </button>
            </motion.div>
          ) : (
            <motion.div key="cart" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="flex items-center justify-between px-4 pt-4">
                <div className="text-sm font-semibold">
                  {seats.length} {seats.length === 1 ? "seat" : "seats"} selected
                </div>
                <button onClick={clearSelection} className="text-xs text-white/50 hover:text-white">Clear</button>
              </div>
              <ul className="scroll-thin mt-2 max-h-[30vh] space-y-1 overflow-y-auto px-2 max-md:max-h-24">
                <AnimatePresence initial={false}>
                  {seats.map((s) => (
                    <motion.li
                      key={s.index}
                      layout
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 20 }}
                      className="flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/5"
                    >
                      <span className="h-7 w-1 rounded-full" style={{ background: CATEGORY_COLOR[s.section.category] }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm">
                          Row {s.row} · Seat {s.number}
                        </div>
                        <div className="truncate text-[11px] text-white/50">
                          Block {s.section.block} · {s.section.category} · {inr(event.prices[s.section.category])}
                        </div>
                      </div>
                      <button
                        onClick={() => viewFromSeat(s.index)}
                        title="View from this seat"
                        className={`grid h-8 w-8 place-items-center rounded-lg transition ${viewSeat === s.index ? "bg-[#ff2e63] text-white" : "bg-white/5 text-white/70 hover:bg-white/10"}`}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" /><circle cx="12" cy="12" r="3" /></svg>
                      </button>
                      <button onClick={() => removeSeat(s.index)} title="Remove seat" className="grid h-8 w-8 place-items-center rounded-lg bg-white/5 text-white/70 transition hover:bg-white/10">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </button>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
              <div className="mt-2 border-t border-white/5 p-4 pt-3">
                {seats.length > 0 && viewSeat === -1 && (
                  <button onClick={() => viewFromSeat(seats[0].index)} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white/5 py-2 text-xs text-white/80 transition hover:bg-white/10">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z" /><circle cx="12" cy="12" r="3" /></svg>
                    See the view from your seat
                  </button>
                )}
                <button onClick={() => setCheckoutOpen(true)} className="btn-primary flex w-full items-center justify-between">
                  <span>Continue</span>
                  <span className="tabular-nums">{inr(subtotal)}</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
