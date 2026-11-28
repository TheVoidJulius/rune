"use client";
import { useBooking } from "@/lib/store";
import { seatInfo, CATEGORY_COLOR } from "@/lib/venue";
import { AVAILABLE, HELD } from "@/lib/booking";
import { inr } from "@/lib/events";

export default function Tooltip() {
  const venue = useBooking((s) => s.venue);
  const event = useBooking((s) => s.event);
  const hoverSeat = useBooking((s) => s.hoverSeat);
  const hoverSection = useBooking((s) => s.hoverSection);
  const pointer = useBooking((s) => s.pointer);
  const mode = useBooking((s) => s.mode);
  const selected = useBooking((s) => s.selected);
  useBooking((s) => s.statusVersion);

  if (!venue || !event || pointer.x < 0) return null;

  let body: React.ReactNode = null;
  if (mode === "overview" && hoverSection >= 0) {
    const s = venue.sections[hoverSection];
    const { statuses } = useBooking.getState();
    let free = 0;
    for (let i = s.start; i < s.start + s.count; i++) if (statuses[i] === AVAILABLE) free++;
    body = (
      <>
        <div className="signage text-xl font-bold">Block {s.block}</div>
        <div className="text-xs text-dim">
          {s.stand}, {s.tier.toLowerCase()}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-sm">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} aria-hidden />
          {s.category}
          <span className="tabular ml-auto">{inr(event.prices[s.category])}</span>
        </div>
        <div className="mt-0.5 text-xs text-dim">{free === 0 ? "Sold out" : `${free.toLocaleString("en-IN")} seats free`}</div>
        <div className="mt-2 text-xs font-semibold text-score">Click to zoom in</div>
      </>
    );
  } else if (mode === "section" && hoverSeat >= 0) {
    const info = seatInfo(venue, hoverSeat);
    const st = useBooking.getState().statuses[hoverSeat];
    const isSel = selected.includes(hoverSeat);
    body = (
      <>
        <div className="signage text-xl font-bold">
          Row {info.row}, Seat {info.number}
        </div>
        <div className="text-xs text-dim">
          Block {info.section.block}, {info.section.stand}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-sm">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[info.section.category] }} aria-hidden />
          {info.section.category}
          <span className="tabular ml-auto">{inr(event.prices[info.section.category])}</span>
        </div>
        <div className={`mt-2 text-xs font-semibold ${isSel || st === AVAILABLE ? "text-score" : "text-dim"}`}>
          {isSel ? "Click to remove" : st === AVAILABLE ? "Click to add" : st === HELD ? "Another fan is checking out with it" : "Sold"}
        </div>
      </>
    );
  }
  if (!body) return null;

  const left = Math.min(pointer.x + 16, (typeof window !== "undefined" ? window.innerWidth : 9999) - 240);
  return (
    <div className="panel pointer-events-none fixed z-30 w-[230px] px-3.5 py-3" style={{ left, top: pointer.y + 16 }}>
      {body}
    </div>
  );
}
