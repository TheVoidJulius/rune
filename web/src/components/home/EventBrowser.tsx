"use client";
// Fixtures as a stadium board: one row per match. Pointing at a row floods it
// with the fixture's colour and rolls its stadium in; on phones the colour shows anyway.
import Link from "next/link";
import { useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { artFor, formatEventDate, inr, type EventItem, type EventKind } from "@/lib/events";
import { useEvents } from "@/lib/useEvents";

const FILTERS: { key: EventKind | "all"; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "cricket", label: "Cricket" },
  { key: "football", label: "Football" },
  { key: "concert", label: "Concerts" },
];

export default function EventBrowser() {
  const [filter, setFilter] = useState<EventKind | "all">("all");
  const [q, setQ] = useState("");
  const events = useEvents();
  const query = q.trim().toLowerCase();
  const list = events
    .filter((e) => !e.comingSoon)
    .filter((e) => (filter === "all" || e.kind === filter) && (!query || `${e.title} ${e.subtitle} ${e.venue} ${e.city}`.toLowerCase().includes(query)))
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <section id="fixtures" aria-labelledby="fixtures-title" className="mx-auto w-full max-w-[1240px] scroll-mt-6 px-5 pb-32 pt-16 md:px-8 md:pt-24">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <h2 id="fixtures-title" className="signage text-[4.5rem] md:text-[6.5rem]">
          Fixtures
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <LayoutGroup id="fixture-filter">
            <div role="tablist" aria-label="Kind of event" className="flex rounded-full bg-stand p-1">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  role="tab"
                  aria-selected={filter === f.key}
                  onClick={() => setFilter(f.key)}
                  className={`press relative min-h-11 rounded-full px-3.5 text-sm font-semibold sm:px-4 ${filter === f.key ? "text-score-ink" : "text-dim hover:text-flood"}`}
                >
                  {filter === f.key && <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-full bg-score" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
                  <span className="relative">{f.label}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>
          <label id="search" className="relative block scroll-mt-24 sm:w-56">
            <span className="sr-only">Search fixtures</span>
            <svg className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-dim" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4.5 4.5" />
            </svg>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Team, artist or city" className="w-full rounded-full bg-stand py-2.5 pl-11 pr-4 text-[0.95rem] outline-none placeholder:text-dim focus:ring-2 focus:ring-score" />
          </label>
        </div>
      </div>

      <ul className="mt-10 border-t border-line">
        {list.map((e, i) => (
          <li key={e.id} className="border-b border-line">
            <FixtureRow e={e} index={i} />
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <p className="mt-8 text-dim">
          Nothing matches &ldquo;{q || FILTERS.find((f) => f.key === filter)?.label}&rdquo;.{" "}
          <button className="font-semibold text-flood underline underline-offset-4" onClick={() => { setQ(""); setFilter("all"); }}>
            Show every fixture
          </button>
        </p>
      )}
    </section>
  );
}

/** One fixture on the board. `preview` shows it lit, as a plain box, for the organizer's event form. */
export function FixtureRow({ e, preview = false }: { e: EventItem; index?: number; preview?: boolean }) {
  const reduce = useReducedMotion();
  const [hovered, setOn] = useState(false);
  const on = preview || hovered;
  const d = formatEventDate(e.date);
  const from = Math.min(...Object.entries(e.prices).filter(([c]) => c !== "VIP").map(([, p]) => p));
  const sold = Math.round(e.demand * 100);

  const Box = preview ? PreviewBox : Link;
  return (
    <Box
      href={`/event/${e.id}`}
      aria-label={`${e.title}, ${d.weekdayLong} ${Number(d.day)} ${d.monthLong} at ${d.time}, ${e.venue}. Seats from ${inr(from)}`}
      onPointerEnter={(ev) => ev.pointerType === "mouse" && setOn(true)}
      onPointerLeave={() => setOn(false)}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
      className="group relative isolate grid min-h-[8.5rem] grid-cols-[4.5rem_1fr] items-center gap-x-5 overflow-hidden px-2 py-5 outline-none sm:grid-cols-[6rem_1fr_auto] md:grid-cols-[6.5rem_1fr_14rem_auto] md:px-4"
    >
      {/* the fixture's colour floods in from the left */}
      <motion.span
        aria-hidden
        className="absolute inset-0 -z-10 origin-left"
        style={{ background: e.block }}
        initial={false}
        animate={{ scaleX: on ? 1 : 0 }}
        transition={on ? { duration: reduce ? 0 : 0.38, ease: [0.77, 0, 0.175, 1] } : { duration: reduce ? 0 : 0.22, ease: [0.23, 1, 0.32, 1] }}
      />
      {/* its stadium rolls in behind the price */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <motion.img
        src={artFor(e)}
        alt=""
        aria-hidden
        className="pointer-events-none absolute -bottom-10 right-28 -z-10 w-[19rem] max-md:hidden"
        initial={false}
        animate={on ? { x: 0, opacity: 1, rotate: 0 } : { x: reduce ? 0 : 120, opacity: 0, rotate: reduce ? 0 : 8 }}
        transition={on ? { duration: reduce ? 0 : 0.45, ease: [0.23, 1, 0.32, 1] } : { duration: 0.18 }}
      />
      <span className={`absolute inset-y-4 left-0 w-1.5 rounded-full transition-opacity md:hidden`} style={{ background: e.block }} aria-hidden />

      <span className={`text-center leading-none transition-colors duration-300 ${on ? "text-ink" : ""}`}>
        <span className="signage block text-[3.4rem] sm:text-[4rem]">{Number(d.day)}</span>
        <span className="mt-1 block text-sm font-bold">{d.month.charAt(0) + d.month.slice(1).toLowerCase()}</span>
        <span className={`block text-xs font-semibold ${on ? "text-ink/70" : "text-dim"}`}>{d.weekday}</span>
      </span>

      <span className={`min-w-0 transition-colors duration-300 ${on ? "text-ink" : ""}`}>
        <span className="signage block text-[2.3rem] leading-[0.9] sm:text-[2.9rem]">{e.title}</span>
        <span className={`mt-1.5 block text-[0.95rem] ${on ? "text-ink/75" : "text-dim"}`}>
          {d.time}, {e.venue}, {e.city}
          {sold >= 70 && <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-bold ${on ? "bg-ink text-score" : "bg-score text-score-ink"}`}>{sold}% sold</span>}
        </span>
      </span>

      <span className={`hidden text-[0.95rem] transition-opacity duration-200 md:block ${on ? "opacity-0" : "text-dim"}`}>{e.subtitle}</span>

      <span className={`col-start-2 mt-3 flex items-center gap-3 sm:col-start-auto sm:mt-0 ${on ? "text-ink" : ""}`}>
        <span className="text-right leading-tight">
          <span className="block text-xs font-semibold opacity-70">from</span>
          <span className="tabular block text-lg font-bold">{inr(from)}</span>
        </span>
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full transition-colors duration-300 ${on ? "bg-ink text-flood" : "bg-score text-score-ink"}`} aria-hidden>
          <motion.svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" animate={{ x: on && !reduce ? 3 : 0 }}>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </motion.svg>
        </span>
      </span>
      <span className="pointer-events-none absolute inset-0 rounded-[4px] ring-0 ring-score group-focus-visible:ring-3" aria-hidden />
    </Box>
  );
}

function PreviewBox({ children, className }: { children: React.ReactNode; className?: string; href?: string } & Record<string, unknown>) {
  return (
    <div className={className} aria-hidden>
      {children}
    </div>
  );
}
