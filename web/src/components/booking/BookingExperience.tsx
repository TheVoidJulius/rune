"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { getEvent, formatEventDate, type EventItem } from "@/lib/events";
import { loadVenue } from "@/lib/venue";
import { useBooking } from "@/lib/store";
import { useAccount } from "@/lib/account";
import { loadEvent, loadSeats, remoteEnabled, subscribe } from "@/lib/remote";
import StandPicker from "./StandPicker";
import Cart from "./Cart";
import Tooltip from "./Tooltip";
import ModeBar from "./ModeBar";
import CheckoutSheet from "./CheckoutSheet";
import SeatTicket from "./SeatTicket";
import ThemeToggle from "@/components/ThemeToggle";

const Stadium3D = dynamic(() => import("@/components/stadium/Stadium3D"), { ssr: false });

export default function BookingExperience({ eventId }: { eventId: string }) {
  const [event, setEvent] = useState<EventItem | null>(remoteEnabled ? null : getEvent(eventId)!);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!remoteEnabled) return;
    let alive = true;
    useAccount.getState().init();
    loadEvent(eventId).then(
      (e) => {
        if (!alive) return;
        if (e.status === "cancelled") setError("This event was cancelled.");
        else if (Date.parse(e.date) <= Date.now()) setError("This event has already started.");
        else setEvent(e);
      },
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [eventId]);

  if (event) return <EventBooking event={event} />;
  return (
    <main className="fixed inset-0 grid place-items-center bg-night px-6 text-center text-flood">
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <Link href="/#fixtures" className="btn-go mt-6">See other fixtures</Link>
        </div>
      ) : (
        <p role="status" className="text-dim">Finding your event</p>
      )}
    </main>
  );
}

function EventBooking({ event }: { event: EventItem }) {
  const ready = useBooking((s) => s.venue !== null && s.event === event);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    loadVenue(event.venueId)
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

  // Opened from the home page's stadium plan (/event/<id>?block=L05): fly straight to that block.
  useEffect(() => {
    if (!ready) return;
    const id = new URLSearchParams(location.search).get("block");
    const { venue, focus } = useBooking.getState();
    const section = id ? venue?.sections.find((s) => s.id === id) : undefined;
    if (!section) return;
    const t = setTimeout(() => focus(section.index), 900); // after the opening aerial shot settles
    return () => clearTimeout(t);
  }, [ready]);

  // With the API: load the seats on every (re)connection, then follow changes as they happen.
  useEffect(() => {
    if (!ready || !remoteEnabled) return;
    let alive = true;
    const store = useBooking.getState();
    const unsubscribe = subscribe(event.id, {
      seats: store.applySeats,
      viewers: store.setViewers,
      join: () =>
        loadSeats(event.id, store.venue!.count)
          .then((snap) => alive && store.applySnapshot(snap))
          .catch((e: Error) => alive && store.showToast(e.message)),
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [ready, event.id]);

  const d = formatEventDate(event.date);

  return (
    <div className="fixed inset-0 overflow-hidden bg-night text-flood select-none">
      {ready && <Stadium3D />}

      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4 md:p-5">
        <div className="panel pointer-events-auto flex min-w-0 items-center gap-3 py-2 pl-2 pr-4">
          <Link href="/" aria-label="Back to fixtures" className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] text-dim transition-colors hover:bg-stand-2 hover:text-flood">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          </Link>
          <div className="min-w-0">
            <h1 className="signage truncate text-[1.4rem] font-bold md:text-[1.75rem]">{event.title}</h1>
            <p className="mt-0.5 truncate text-xs text-dim">
              <span className="md:hidden">
                {d.weekday} {Number(d.day)} {d.month.charAt(0) + d.month.slice(1).toLowerCase()}, {d.time}
              </span>
              <span className="max-md:hidden">
                {d.weekdayLong} {Number(d.day)} {d.monthLong}, {d.time}. {event.venue}, {event.city}
              </span>
            </p>
          </div>
        </div>
        <div className="pointer-events-auto flex items-start gap-2">
          <LiveBadge />
          <ThemeToggle className="panel !h-11 !w-11" />
        </div>
      </header>

      {ready && (
        <>
          <button
            onClick={() => setPanelOpen((o) => !o)}
            className="panel absolute left-4 top-24 z-20 px-3.5 py-2 text-sm font-medium md:hidden"
          >
            {panelOpen ? "Hide stands" : "Stands and prices"}
          </button>
          <div className={`${panelOpen ? "block" : "hidden"} absolute left-4 top-36 bottom-44 z-20 md:bottom-4 md:left-5 md:top-24 md:block`}>
            <StandPicker onPick={() => setPanelOpen(false)} />
          </div>
          <ModeBar />
          <Cart />
          <SeatTicket />
          <Tooltip />
          <Toast />
          <CheckoutSheet />
        </>
      )}

      <AnimatePresence>
        {!ready && (
          <motion.div
            className="absolute inset-0 z-30 grid place-items-center bg-night"
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
          >
            {error ? (
              <div className="text-center">
                <p>The stadium didn&apos;t load: {error}</p>
                <button onClick={() => location.reload()} className="btn-quiet mt-4">Reload the stadium</button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-5 px-6 text-center">
                <p className="signage text-5xl font-extrabold md:text-6xl">{event.venue}</p>
                <div className="h-[3px] w-40 overflow-hidden rounded-full bg-line">
                  <div className="h-full w-1/3 animate-[gate_1.1s_ease-in-out_infinite] rounded-full bg-score" />
                </div>
                <p className="text-sm text-dim">Building the stadium, seat by seat</p>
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
    <div className="panel pointer-events-auto hidden shrink-0 items-center gap-2.5 px-3.5 py-2.5 text-sm sm:flex">
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-score opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-score" />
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
          role="status"
          className="panel absolute left-1/2 top-44 z-40 max-w-[calc(100vw-2rem)] -translate-x-1/2 px-4 py-2.5 text-sm"
        >
          {visible.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
