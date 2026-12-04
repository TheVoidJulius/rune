"use client";
// Fixtures as colour blocks: each fixture gets its own colour, its stadium
// breaking out of the card, and the matchup set huge.
import Link from "next/link";
import { useState } from "react";
import { artFor, formatEventDate, inr, type EventItem, type EventKind } from "@/lib/events";
import { useEvents } from "@/lib/useEvents";

const FILTERS: { key: EventKind | "all"; label: string; icon: React.ReactNode; tint: string }[] = [
  { key: "all", label: "Everything", tint: "#d7f75b", icon: <path d="M4 12h16M12 4v16" /> },
  {
    key: "cricket",
    label: "Cricket",
    tint: "#ffd23f",
    icon: (
      <>
        <circle cx="12" cy="12" r="7" />
        <path d="M8 7.5c2 2.5 2 6.5 0 9M16 7.5c-2 2.5-2 6.5 0 9" />
      </>
    ),
  },
  {
    key: "football",
    label: "Football",
    tint: "#6ec8ff",
    icon: (
      <>
        <circle cx="12" cy="12" r="7.5" />
        <path d="M12 8.5l3 2.2-1.1 3.6h-3.8L9 10.7z" />
      </>
    ),
  },
  {
    key: "concert",
    label: "Concerts",
    tint: "#ff86c8",
    icon: (
      <>
        <rect x="9" y="3.5" width="6" height="10" rx="3" />
        <path d="M6 11a6 6 0 0012 0M12 17v3.5" />
      </>
    ),
  },
];

export default function EventBrowser() {
  const [filter, setFilter] = useState<EventKind | "all">("all");
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const events = useEvents();
  const list = events.filter(
    (e) => (filter === "all" || e.kind === filter) && (!query || `${e.title} ${e.subtitle} ${e.venue} ${e.city}`.toLowerCase().includes(query)),
  );

  return (
    <section id="fixtures" aria-labelledby="fixtures-title" className="mx-auto w-full max-w-[1240px] scroll-mt-6 px-5 pb-32 pt-14 md:px-8 md:pt-20">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <h2 id="fixtures-title" className="signage text-[4.5rem] md:text-[6rem]">
          Fixtures
        </h2>
        <label id="search" className="relative block scroll-mt-24 md:w-80">
          <span className="sr-only">Search fixtures</span>
          <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-dim" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Team, artist or city"
            className="w-full rounded-full bg-stand py-3 pl-11 pr-4 text-[0.95rem] outline-none placeholder:text-dim focus:ring-2 focus:ring-score"
          />
        </label>
      </div>

      <div role="tablist" aria-label="Kind of event" className="no-scrollbar -mx-5 mt-6 flex gap-2 overflow-x-auto px-5 md:mx-0 md:px-0">
        {FILTERS.map((f) => (
          <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)} className="chip shrink-0">
            <span className="grid h-8 w-8 place-items-center rounded-full text-ink" style={{ background: f.tint }} aria-hidden>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {f.icon}
              </svg>
            </span>
            {f.label}
          </button>
        ))}
      </div>

      <ul className="mt-8 grid gap-x-4 gap-y-14 pt-10 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((e) => (
          <li key={e.id}>
            <FixtureCard e={e} />
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <p className="mt-6 text-dim">
          Nothing matches &ldquo;{q}&rdquo;. Try a team, an artist or a city, or{" "}
          <button className="font-semibold text-flood underline underline-offset-4" onClick={() => { setQ(""); setFilter("all"); }}>
            show every fixture
          </button>
          .
        </p>
      )}
    </section>
  );
}

function FixtureCard({ e }: { e: EventItem }) {
  const d = formatEventDate(e.date);
  const from = Math.min(...Object.entries(e.prices).filter(([c]) => c !== "VIP").map(([, p]) => p));
  const sold = Math.round(e.demand * 100);
  const card = (
    <article className="group relative flex h-[25.5rem] flex-col rounded-[var(--radius-card)] px-5 pb-5 text-ink transition-transform duration-200 hover:-translate-y-1" style={{ background: e.block }}>
      {/* the stadium breaks out of the top of the card */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={artFor(e)}
        alt=""
        className="pointer-events-none absolute -top-14 left-1/2 w-[86%] -translate-x-1/2 drop-shadow-[0_22px_22px_rgba(11,22,80,0.35)] transition-transform duration-300 group-hover:scale-[1.03]"
      />
      <div className="mt-auto">
        <p className="text-[0.95rem] font-semibold">
          {d.weekday} {Number(d.day)} {d.month.charAt(0) + d.month.slice(1).toLowerCase()}, {d.time}
        </p>
        <h3 className="signage mt-1 text-[3.1rem]">
          {e.headline[0]}
          <br />
          {e.headline[1]}
        </h3>
        <p className="mt-2 text-sm font-medium text-ink/70">
          {e.venue}, {e.city}
          {sold >= 70 && <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-score">{sold}% sold</span>}
        </p>
        <div className="mt-4 flex items-center justify-between rounded-full bg-ink/10 py-1.5 pl-4 pr-1.5">
          <span className="text-[0.95rem] font-semibold">
            {e.comingSoon ? "On sale soon" : <>Seats from <span className="tabular">{inr(from)}</span></>}
          </span>
          {!e.comingSoon && (
            <span className="grid h-10 w-10 place-items-center rounded-full bg-ink text-flood transition-transform group-hover:translate-x-0.5" aria-hidden>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </span>
          )}
        </div>
      </div>
    </article>
  );
  if (e.comingSoon) return <div className="opacity-60">{card}</div>;
  return (
    <Link href={`/event/${e.id}`} aria-label={`${e.title}: choose seats`} className="block rounded-[var(--radius-card)]">
      {card}
    </Link>
  );
}
