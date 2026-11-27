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
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} />
          {s.stand} · Block {s.block}
        </div>
        <div className="mt-0.5 text-xs text-white/60">
          {s.tier} · {s.category} · {inr(event.prices[s.category])}
        </div>
        <div className="mt-1 text-xs text-white/60">{free === 0 ? "Sold out" : `${free.toLocaleString("en-IN")} seats available`}</div>
        <div className="mt-1.5 text-[11px] font-medium text-[#ff7a9a]">Click to zoom in</div>
      </>
    );
  } else if (mode === "section" && hoverSeat >= 0) {
    const info = seatInfo(venue, hoverSeat);
    const st = useBooking.getState().statuses[hoverSeat];
    const isSel = selected.includes(hoverSeat);
    body = (
      <>
        <div className="text-sm font-semibold">
          Row {info.row} · Seat {info.number}
        </div>
        <div className="mt-0.5 text-xs text-white/60">
          {info.section.stand} · Block {info.section.block}
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[info.section.category] }} />
          {info.section.category} · {inr(event.prices[info.section.category])}
        </div>
        <div className="mt-1.5 text-[11px] font-medium text-[#ff7a9a]">
          {isSel ? "Click to remove" : st === AVAILABLE ? "Click to select" : st === HELD ? "On hold by another fan" : "Sold"}
        </div>
      </>
    );
  }
  if (!body) return null;

  const left = Math.min(pointer.x + 16, (typeof window !== "undefined" ? window.innerWidth : 9999) - 240);
  return (
    <div className="glass pointer-events-none fixed z-30 w-[220px] rounded-xl px-3 py-2.5" style={{ left, top: pointer.y + 16 }}>
      {body}
    </div>
  );
}
