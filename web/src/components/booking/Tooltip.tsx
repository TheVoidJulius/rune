"use client";
import { useBooking } from "@/lib/store";
import { seatInfo, CATEGORY_COLOR, type Section } from "@/lib/venue";
import { AVAILABLE, HELD } from "@/lib/booking";
import { inr } from "@/lib/events";

function freeIn(sections: Section[], statuses: Uint8Array) {
  let free = 0;
  for (const s of sections) for (let i = s.start; i < s.start + s.count; i++) if (statuses[i] === AVAILABLE) free++;
  return free;
}

/** Hover card that follows the pointer: a stand from the air, a block in the stand view, a seat up close. */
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
  const { statuses } = useBooking.getState();

  let body: React.ReactNode = null;
  if (mode === "overview" && hoverSection >= 0) {
    const stand = venue.sections[hoverSection].stand;
    const secs = venue.sections.filter((s) => s.stand === stand);
    const free = freeIn(secs, statuses);
    const from = Math.min(...secs.map((s) => event.prices[s.category]));
    const tiers = [...new Set(secs.map((s) => s.tier))].join(", ").toLowerCase();
    body = (
      <>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-dim">From</div>
        <div className="flex items-baseline justify-between gap-3">
          <div className="signage text-2xl font-bold">{stand}</div>
          <div className="tabular text-lg font-bold text-score">{inr(from)}</div>
        </div>
        <div className="text-xs text-dim">{tiers}</div>
        <div className="mt-1 text-xs">
          {free === 0 ? <span className="text-alert">Sold out</span> : `${free.toLocaleString("en-IN")} seats free`}
        </div>
        <div className="mt-2 text-xs font-semibold text-score">Click to fly in</div>
      </>
    );
  } else if (mode === "stand" && hoverSection >= 0) {
    const s = venue.sections[hoverSection];
    const free = freeIn([s], statuses);
    body = (
      <>
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-dim">{s.tier}</div>
        <div className="flex items-baseline justify-between gap-3">
          <div className="signage text-2xl font-bold">{s.kind === "skybox" ? s.block : `Block ${s.block}`}</div>
          <div className="tabular text-lg font-bold text-score">{inr(event.prices[s.category])}</div>
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} aria-hidden />
          {s.category}
          <span className="ml-auto">{free === 0 ? <span className="text-alert">Sold out</span> : `${free.toLocaleString("en-IN")} free`}</span>
        </div>
        <div className="mt-2 text-xs font-semibold text-score">Click to see the seats</div>
      </>
    );
  } else if ((mode === "section" || mode === "closeup") && hoverSeat >= 0) {
    const info = seatInfo(venue, hoverSeat);
    const st = statuses[hoverSeat];
    const isSel = selected.includes(hoverSeat);
    body = (
      <>
        <div className="signage text-xl font-bold">
          Row {info.row}, Seat {info.number}
        </div>
        <div className="text-xs text-dim">
          {info.section.kind === "skybox" ? info.section.block : `Block ${info.section.block}`}, {info.section.stand}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-sm">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[info.section.category] }} aria-hidden />
          {info.section.category}
          <span className="tabular ml-auto">{inr(event.prices[info.section.category])}</span>
        </div>
        <div className={`mt-2 text-xs font-semibold ${isSel || st === AVAILABLE ? "text-score" : "text-dim"}`}>
          {isSel ? "Click to remove" : st === AVAILABLE ? "Click to pick" : st === HELD ? "Another fan is checking out with it" : "Taken"}
        </div>
      </>
    );
  }
  if (!body) return null;

  const left = Math.min(pointer.x + 16, (typeof window !== "undefined" ? window.innerWidth : 9999) - 250);
  return (
    <div className="panel pointer-events-none fixed z-30 w-[236px] px-3.5 py-3" style={{ left, top: pointer.y + 16 }}>
      {body}
    </div>
  );
}
