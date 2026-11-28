"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getEvent, formatEventDate } from "@/lib/events";
import { loadVenue } from "@/lib/venue";
import { useBooking } from "@/lib/store";
import { holderHash, loadSeats, remoteEnabled, subscribe } from "@/lib/remote";
import StandPicker from "./StandPicker";
import Cart from "./Cart";
import Tooltip from "./Tooltip";
import ModeBar from "./ModeBar";
import CheckoutSheet from "./CheckoutSheet";

const Stadium3D = dynamic(() => import("@/components/stadium/Stadium3D"), { ssr: false });

export default function BookingExperience({ eventId }: { eventId: string }) {
  const event = getEvent(eventId)!;
  const ready = useBooking((s) => s.venue !== null && s.event?.id === eventId);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadVenue()
      .then((v) => alive && useBooking.getState().init(v, event))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [event]);

  useEffect(() => {
    if (!ready) return;
    const t = setInterval(() => useBooking.getState().simulateTick(), 2200);
    return () => clearInterval(t);
  }, [ready]);

  // Supabase: load live seat states, then follow changes as they happen.
  useEffect(() => {
    if (!ready || !remoteEnabled) return;
    let alive = true;
    let unsubscribe = () => {};
    const st = useBooking.getState();
    holderHash().then((mine) => {
      if (!alive) return;
      // subscribe first so nothing that changes during the load is missed
      unsubscribe = subscribe(
        event.id,
        (i, row) => useBooking.getState().applySeat(i, row, mine),
        (n) => useBooking.getState().setViewers(n),
      );
      loadSeats(event.id, st.venue!.count)
        .then((snap) => alive && useBooking.getState().applySnapshot(snap))
        .catch((e: Error) => alive && useBooking.getState().showToast(e.message));
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [ready, event.id]);

  const d = formatEventDate(event.date);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#060a13] text-white select-none">
      {ready && <Stadium3D />}

      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4 md:p-5">
        <div className="glass pointer-events-auto flex items-center gap-3 rounded-2xl py-2 pl-2 pr-4">
          <Link href="/" aria-label="Back to events" className="grid h-10 w-10 place-items-center rounded-xl bg-white/5 transition hover:bg-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold md:text-base">{event.title}</div>
            <div className="truncate text-xs text-white/55">
              {d.weekday}, {d.day} {d.month} · {d.time} · {event.venue}, {event.city}
            </div>
          </div>
        </div>
        <LiveBadge />
      </header>

      {ready && (
        <>
          <button
            onClick={() => setPanelOpen((o) => !o)}
            className="glass absolute left-4 top-24 z-20 rounded-xl px-3 py-2 text-sm font-medium md:hidden"
          >
            {panelOpen ? "Hide stands" : "Choose stand"}
          </button>
          <div className={`${panelOpen ? "block" : "hidden"} absolute left-4 top-36 bottom-44 z-20 md:bottom-4 md:left-5 md:top-24 md:block`}>
            <StandPicker onPick={() => setPanelOpen(false)} />
          </div>
          <ModeBar />
          <Cart />
          <Tooltip />
          <Toast />
          <CheckoutSheet />
        </>
      )}

      <AnimatePresence>
        {!ready && (
          <motion.div
            className="absolute inset-0 z-30 grid place-items-center bg-[#060a13]"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
          >
            {error ? (
              <div className="text-center">
                <p className="text-white/80">Couldn&apos;t load the stadium: {error}</p>
                <button onClick={() => location.reload()} className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-sm hover:bg-white/15">Try again</button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <div className="h-12 w-12 animate-spin rounded-full border-2 border-white/10 border-t-[#ff2e63]" />
                <p className="text-sm text-white/60">Opening the gates at {event.venue}…</p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function LiveBadge() {
  const viewers = useBooking((s) => s.viewers);
  if (!viewers) return null;
  return (
    <div className="glass pointer-events-auto hidden items-center gap-2 rounded-full px-3.5 py-2 text-xs text-white/80 sm:flex">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
      </span>
      {viewers === 1 ? "1 person choosing seats" : `${viewers.toLocaleString("en-IN")} people choosing seats`}
    </div>
  );
}

function Toast() {
  const toast = useBooking((s) => s.toast);
  const [visible, setVisible] = useState<typeof toast>(null);
  useEffect(() => {
    if (!toast) return;
    setVisible(toast);
    const t = setTimeout(() => setVisible(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={visible.id}
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          className="glass absolute left-1/2 top-24 z-40 -translate-x-1/2 rounded-full px-4 py-2 text-sm"
        >
          {visible.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
