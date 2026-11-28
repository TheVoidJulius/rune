"use client";
import { useMemo } from "react";
import { useBooking } from "@/lib/store";
import { CATEGORIES, CATEGORY_COLOR } from "@/lib/venue";
import { AVAILABLE } from "@/lib/booking";
import { inr } from "@/lib/events";
import Money from "@/components/Money";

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
  }).filter((x) => x.total > 0); // only the categories this venue sells

  const stands = useMemo(() => {
    const m = new Map<string, number[]>();
    venue.sections.forEach((s, i) => m.set(s.stand, [...(m.get(s.stand) ?? []), i]));
    return [...m.entries()];
  }, [venue]);

  return (
    <aside className="panel flex h-full w-[320px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden">
      <div className="border-b border-line px-4 pb-3 pt-4">
        <h2 className="signage text-2xl font-bold">Prices</h2>
        <p className="mt-1 text-xs text-dim">Pick one to see only those seats.</p>
        <ul className="mt-3 space-y-1">
          {byCategory.map(({ c, total, left }) => {
            const active = filter === c;
            return (
              <li key={c}>
                <button
                  onClick={() => setFilter(c)}
                  aria-pressed={active}
                  className={`w-full rounded-[10px] border px-3 py-2 text-left transition-colors ${active ? "border-dim/60 bg-stand-2" : "border-transparent hover:bg-stand-2"}`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATEGORY_COLOR[c] }} aria-hidden />
                    <span className="text-sm font-semibold">{c}</span>
                    <span className="signage ml-auto text-xl font-bold">
                      <Money value={event.prices[c]} />
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-2.5">
                    <Bar value={left / total} color={CATEGORY_COLOR[c]} />
                    <span className="tabular w-20 shrink-0 text-right text-[11px] text-dim">{left.toLocaleString("en-IN")} left</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="scroll-thin flex-1 overflow-y-auto px-4 pb-4 pt-3">
        <h2 className="signage text-2xl font-bold">Blocks</h2>
        {stands.map(([stand, idxs]) => {
          const shown = idxs.filter((i) => !filter || venue.sections[i].category === filter);
          if (!shown.length) return null;
          return (
            <div key={stand} className="mt-4">
              <h3 className="mb-1 text-xs text-dim">{stand}</h3>
              <ul>
                {shown.map((i) => {
                  const s = venue.sections[i];
                  const share = free[i] / s.count;
                  return (
                    <li key={s.id}>
                      <button
                        onClick={() => {
                          focus(i);
                          onPick();
                        }}
                        onMouseEnter={() => useBooking.getState().mode === "overview" && setHover(-1, i, -9999, -9999)}
                        onMouseLeave={() => setHover(-1, -1, 0, 0)}
                        aria-current={focusSection === i}
                        className={`flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors ${focusSection === i ? "bg-stand-2" : "hover:bg-stand-2"}`}
                      >
                        <span className="h-8 w-[3px] rounded-full" style={{ background: CATEGORY_COLOR[s.category] }} aria-hidden />
                        <span className="signage w-12 text-2xl font-bold">{s.block}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs text-dim">{s.tier}</span>
                          <span className={`block text-sm ${free[i] === 0 ? "text-dim" : share < 0.15 ? "text-alert" : ""}`}>
                            {free[i] === 0 ? "Sold out" : share < 0.15 ? `Only ${free[i]} left` : `${free[i].toLocaleString("en-IN")} free`}
                          </span>
                        </span>
                        <span className="tabular text-sm text-dim">{inr(event.prices[s.category])}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(2, value * 100)}%`, background: color }} />
    </div>
  );
}
