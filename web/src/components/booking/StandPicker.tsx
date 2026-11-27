"use client";
import { useMemo } from "react";
import { useBooking } from "@/lib/store";
import { CATEGORIES, CATEGORY_COLOR } from "@/lib/venue";
import { AVAILABLE } from "@/lib/booking";
import { inr } from "@/lib/events";

export default function StandPicker({ onPick }: { onPick: () => void }) {
  const venue = useBooking((s) => s.venue)!;
  const event = useBooking((s) => s.event)!;
  const statusVersion = useBooking((s) => s.statusVersion);
  const filter = useBooking((s) => s.filter);
  const focusSection = useBooking((s) => s.focusSection);
  const setFilter = useBooking((s) => s.setFilter);
  const focus = useBooking((s) => s.focus);
  const setHover = useBooking((s) => s.setHover);

  const free = useMemo(() => {
    const { statuses } = useBooking.getState();
    return venue.sections.map((s) => {
      let n = 0;
      for (let i = s.start; i < s.start + s.count; i++) if (statuses[i] === AVAILABLE) n++;
      return n;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue, statusVersion]);

  const byCategory = CATEGORIES.map((c) => {
    let total = 0;
    let left = 0;
    venue.sections.forEach((s, i) => {
      if (s.category === c) {
        total += s.count;
        left += free[i];
      }
    });
    return { c, total, left };
  });

  const stands = useMemo(() => {
    const m = new Map<string, number[]>();
    venue.sections.forEach((s, i) => m.set(s.stand, [...(m.get(s.stand) ?? []), i]));
    return [...m.entries()];
  }, [venue]);

  return (
    <aside className="glass flex h-full w-[300px] flex-col overflow-hidden rounded-2xl">
      <div className="border-b border-white/5 p-4">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/45">Price categories</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {byCategory.map(({ c, total, left }) => {
            const active = filter === c;
            return (
              <button
                key={c}
                onClick={() => setFilter(c)}
                className={`rounded-xl border p-2.5 text-left transition ${active ? "border-white/40 bg-white/10" : "border-white/5 bg-white/[0.03] hover:bg-white/[0.07]"}`}
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} />
                  {c}
                </div>
                <div className="mt-1 text-sm font-semibold">{inr(event.prices[c])}</div>
                <Bar value={left / total} color={CATEGORY_COLOR[c]} />
                <div className="mt-1 text-[11px] text-white/45">{left.toLocaleString("en-IN")} left</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="scroll-thin flex-1 overflow-y-auto p-4 pt-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-white/45">Blocks</h2>
        {stands.map(([stand, idxs]) => (
          <div key={stand} className="mt-3">
            <div className="mb-1.5 text-sm font-medium text-white/80">{stand}</div>
            <div className="space-y-1">
              {idxs
                .filter((i) => !filter || venue.sections[i].category === filter)
                .map((i) => {
                  const s = venue.sections[i];
                  const share = free[i] / s.count;
                  return (
                    <button
                      key={s.id}
                      onClick={() => {
                        focus(i);
                        onPick();
                      }}
                      onMouseEnter={() => useBooking.getState().mode === "overview" && setHover(-1, i, -9999, -9999)}
                      onMouseLeave={() => setHover(-1, -1, 0, 0)}
                      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition ${focusSection === i ? "bg-white/10" : "hover:bg-white/5"}`}
                    >
                      <span className="h-6 w-1 rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} />
                      <span className="flex-1">
                        <span className="block text-sm">
                          Block {s.block} <span className="text-white/40">· {s.tier}</span>
                        </span>
                        <span className="block text-[11px] text-white/45">
                          {free[i] === 0 ? "Sold out" : share < 0.15 ? `Only ${free[i]} left` : `${free[i]} seats`} · {inr(event.prices[s.category])}
                        </span>
                      </span>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-white/30"><path d="M9 18l6-6-6-6" /></svg>
                    </button>
                  );
                })}
            </div>
          </div>
        ))}
      </div>
    </aside>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(2, value * 100)}%`, background: color }} />
    </div>
  );
}
