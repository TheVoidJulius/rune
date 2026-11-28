"use client";
// Fixtures as a matchday list: the date you plan around, the matchup, when
// and where, how full it is, and the price to get in.
import Link from "next/link";
import { useState } from "react";
import { EVENTS, formatEventDate, inr, type EventKind } from "@/lib/events";

const FILTERS: { key: EventKind | "all"; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "cricket", label: "Cricket" },
  { key: "concert", label: "Concerts" },
  { key: "football", label: "Football" },
];

export default function EventBrowser() {
  const [filter, setFilter] = useState<EventKind | "all">("all");
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const list = EVENTS.filter(
    (e) => (filter === "all" || e.kind === filter) && (!query || `${e.title} ${e.subtitle} ${e.venue} ${e.city}`.toLowerCase().includes(query)),
  );

  return (
    <section id="fixtures" aria-labelledby="fixtures-title" className="mx-auto w-full max-w-[1240px] px-5 pb-28 pt-16 md:px-8 md:pt-24">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <h2 id="fixtures-title" className="signage text-6xl font-extrabold md:text-7xl">
          Fixtures
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div role="tablist" aria-label="Kind of event" className="flex rounded-[10px] border border-line p-1">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`flex-1 rounded-[7px] px-3.5 py-1.5 text-sm transition-colors ${filter === f.key ? "bg-flood text-night font-semibold" : "text-dim hover:text-flood"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <label className="relative block sm:w-64">
            <span className="sr-only">Search fixtures</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Team, artist or city"
              className="w-full rounded-[10px] border border-line bg-transparent px-3.5 py-2.5 text-sm outline-none placeholder:text-dim/70 focus:border-dim"
            />
          </label>
        </div>
      </div>

      <ol className="mt-10 border-t border-line">
        {list.map((e) => {
          const d = formatEventDate(e.date);
          const from = Math.min(...Object.values(e.prices));
          const sold = Math.round(e.demand * 100);
          const body = (
            <>
              <div className="flex items-baseline gap-3 md:block">
                <div className="signage tabular text-6xl font-bold md:text-7xl">{d.day}</div>
                <div className="text-sm leading-snug text-dim md:mt-1">
                  {d.monthLong}
                  <span className="max-md:hidden">
                    <br />
                  </span>
                  <span className="md:hidden">, </span>
                  {d.weekdayLong}
                </div>
              </div>

              <div className="min-w-0">
                <h3 className="signage text-[2rem] font-bold leading-[0.95] md:text-[2.5rem]">{e.title}</h3>
                <p className="mt-2 text-sm text-dim">{e.subtitle}</p>
              </div>

              <div className="text-sm leading-relaxed">
                <div>{d.time}</div>
                <div className="text-dim">
                  {e.venue}, {e.city}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 md:flex-col md:items-end md:justify-center">
                <div className="text-sm md:text-right">
                  <div>
                    Seats from <span className="tabular font-semibold">{inr(from)}</span>
                  </div>
                  {!e.comingSoon && <div className={sold >= 70 ? "text-alert" : "text-dim"}>{sold}% sold</div>}
                </div>
                {e.comingSoon ? (
                  <span className="text-sm text-dim">On sale soon</span>
                ) : (
                  <span className="btn-go whitespace-nowrap">Choose seats</span>
                )}
              </div>
            </>
          );
          const grid = "grid gap-4 py-7 md:grid-cols-[7.5rem_minmax(0,1fr)_12rem_11rem] md:items-center md:gap-8";
          return (
            <li key={e.id} className="border-b border-line">
              {e.comingSoon ? (
                <div className={`${grid} opacity-55`}>{body}</div>
              ) : (
                <Link href={`/event/${e.id}`} className={`${grid} -mx-4 rounded-[14px] px-4 transition-colors hover:bg-stand focus-visible:bg-stand`}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      {list.length === 0 && (
        <p className="mt-10 text-dim">
          Nothing matches &ldquo;{q}&rdquo;. Try a team, an artist or a city, or{" "}
          <button className="underline underline-offset-4 hover:text-flood" onClick={() => { setQ(""); setFilter("all"); }}>
            show every fixture
          </button>
          .
        </p>
      )}
    </section>
  );
}
