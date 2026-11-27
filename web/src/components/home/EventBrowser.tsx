"use client";
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EVENTS, formatEventDate, inr, type EventKind } from "@/lib/events";

const FILTERS: { key: EventKind | "all"; label: string }[] = [
  { key: "all", label: "All events" },
  { key: "cricket", label: "Cricket" },
  { key: "football", label: "Football" },
  { key: "concert", label: "Concerts" },
];

const KIND_ICON: Record<EventKind, string> = { cricket: "🏏", football: "⚽", concert: "🎤" };

export default function EventBrowser() {
  const [filter, setFilter] = useState<EventKind | "all">("all");
  const [q, setQ] = useState("");
  const list = EVENTS.filter(
    (e) => (filter === "all" || e.kind === filter) && (q === "" || `${e.title} ${e.venue} ${e.city}`.toLowerCase().includes(q.toLowerCase())),
  );

  return (
    <>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-1.5 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`relative whitespace-nowrap rounded-full px-4 py-2 text-sm transition ${filter === f.key ? "text-black" : "text-white/70 hover:text-white"}`}
            >
              {filter === f.key && <motion.span layoutId="filter-pill" className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", damping: 30, stiffness: 400 }} />}
              <span className="relative">{f.label}</span>
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search events, venues, cities"
          className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm outline-none placeholder:text-white/35 focus:border-white/25 md:w-72"
        />
      </div>

      <motion.div layout className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {list.map((e, i) => {
            const d = formatEventDate(e.date);
            const from = Math.min(...Object.values(e.prices));
            const card = (
              <motion.article
                layout
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.3, delay: i * 0.04 }}
                className={`group relative flex h-full flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03] transition ${e.comingSoon ? "opacity-60" : "hover:-translate-y-1 hover:border-white/20"}`}
              >
                <div className="relative h-40 overflow-hidden" style={{ background: `linear-gradient(135deg, ${e.gradient[0]}, ${e.gradient[1]})` }}>
                  <StadiumGlyph />
                  <div className="absolute left-4 top-4 rounded-xl bg-black/30 px-3 py-1.5 text-center backdrop-blur">
                    <div className="text-lg font-semibold leading-none">{d.day}</div>
                    <div className="mt-0.5 text-[10px] font-semibold tracking-wider text-white/80">{d.month}</div>
                  </div>
                  <div className="absolute right-4 top-4 rounded-full bg-black/30 px-2.5 py-1 text-xs backdrop-blur">
                    {KIND_ICON[e.kind]} {e.kind[0].toUpperCase() + e.kind.slice(1)}
                  </div>
                  {e.demand > 0.7 && !e.comingSoon && (
                    <div className="absolute bottom-3 left-4 rounded-full bg-[#ff2e63] px-2.5 py-1 text-[11px] font-semibold">Selling fast</div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="text-lg font-semibold leading-snug">{e.title}</h3>
                  <p className="mt-1 text-sm text-white/55">{e.subtitle}</p>
                  <p className="mt-3 text-sm text-white/70">
                    {d.weekday} · {d.time} · {e.venue}, {e.city}
                  </p>
                  <div className="mt-auto flex items-end justify-between pt-5">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-white/40">From</div>
                      <div className="text-lg font-semibold">{inr(from)}</div>
                    </div>
                    <span className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${e.comingSoon ? "bg-white/10 text-white/60" : "bg-white text-black group-hover:bg-[#ff2e63] group-hover:text-white"}`}>
                      {e.comingSoon ? "Coming soon" : "Choose seats"}
                    </span>
                  </div>
                </div>
              </motion.article>
            );
            return e.comingSoon ? (
              <div key={e.id}>{card}</div>
            ) : (
              <Link key={e.id} href={`/event/${e.id}`} className="block">
                {card}
              </Link>
            );
          })}
        </AnimatePresence>
      </motion.div>
      {list.length === 0 && <p className="mt-10 text-center text-white/50">No events match that search.</p>}
    </>
  );
}

function StadiumGlyph() {
  return (
    <svg viewBox="0 0 200 100" className="absolute -bottom-6 left-1/2 w-[120%] -translate-x-1/2 opacity-30 transition duration-500 group-hover:scale-105 group-hover:opacity-45" fill="none" stroke="white">
      <ellipse cx="100" cy="70" rx="95" ry="38" strokeWidth="1.5" />
      <ellipse cx="100" cy="70" rx="78" ry="30" strokeWidth="1" />
      <ellipse cx="100" cy="70" rx="60" ry="22" strokeWidth="1" />
      <ellipse cx="100" cy="70" rx="42" ry="14" strokeWidth="1.5" fill="white" fillOpacity="0.15" />
      <rect x="96" y="66" width="8" height="8" fill="white" fillOpacity="0.5" stroke="none" />
    </svg>
  );
}
