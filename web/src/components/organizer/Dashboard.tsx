"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import SiteNav from "@/components/home/SiteNav";
import { useAccount } from "@/lib/account";
import { api, remoteEnabled } from "@/lib/api";
import { formatEventDate, inr, type EventItem } from "@/lib/events";
import Attendees from "./Attendees";
import EventForm from "./EventForm";
import People from "./People";

export type ManagedEvent = EventItem & { capacity: number; bookings: number; tickets: number; revenue: number; deletable: boolean };
type View = { name: "list" } | { name: "form"; event?: ManagedEvent } | { name: "attendees"; event: ManagedEvent } | { name: "people" };

export default function Dashboard() {
  const { user, ready } = useAccount();
  const [view, setView] = useState<View>({ name: "list" });
  const back = () => setView({ name: "list" });

  let content: React.ReactNode;
  if (!remoteEnabled) content = <p className="text-dim">This is the demo version of Zen, so there are no events to manage here.</p>;
  else if (!ready) content = <p role="status" className="text-dim">Loading</p>;
  else if (!user) content = <Link href="/login?next=/organizer" className="btn-go">Log in to manage events</Link>;
  else if (user.role === "user") content = <p className="text-dim">Your account books tickets. To run events, sign up as an organizer or ask an admin to change your role.</p>;
  else if (view.name === "form") content = <EventForm event={view.event} onDone={back} />;
  else if (view.name === "attendees") content = <Attendees event={view.event} onBack={back} />;
  else if (view.name === "people") content = <People onBack={back} />;
  else content = <EventList isAdmin={user.role === "admin"} go={setView} />;

  return (
    <>
      <SiteNav active="other" />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-5 pb-32 pt-8 md:px-8 md:pt-12">{content}</main>
    </>
  );
}

function EventList({ isAdmin, go }: { isAdmin: boolean; go: (v: View) => void }) {
  const [events, setEvents] = useState<ManagedEvent[] | null>(null);
  const [error, setError] = useState("");
  const latest = useAccount((s) => s.notices[0]?.id); // a booking came in: refresh the numbers

  const load = useCallback(
    () => api<{ events: ManagedEvent[] }>("GET", "/organizer/events").then((r) => setEvents(r.events), (e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load, latest]);

  const total = (key: "tickets" | "revenue") => (events ?? []).reduce((n, e) => n + e[key], 0);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="signage text-[4.5rem] md:text-[6rem]">{isAdmin ? "All events" : "Your events"}</h1>
        <div className="flex gap-2">
          {isAdmin && <button onClick={() => go({ name: "people" })} className="btn-quiet">People</button>}
          <button onClick={() => go({ name: "form" })} className="btn-go">Add an event</button>
        </div>
      </div>
      {error && <p role="alert" className="mt-6 text-alert">{error}</p>}
      {!events && !error && <p role="status" className="mt-8 text-dim">Loading your events</p>}
      {events && (
        <p className="mt-4 text-lg text-dim">
          <b className="tabular text-flood">{total("tickets").toLocaleString("en-IN")}</b> tickets sold, <b className="tabular text-flood">{inr(total("revenue"))}</b> taken
        </p>
      )}
      {events?.length === 0 && <p className="mt-8">Add your first event and it goes on sale straight away.</p>}
      <ul className="mt-8 border-t border-line">
        {events?.map((e) => <EventRow key={e.id} e={e} go={go} reload={load} />)}
      </ul>
    </>
  );
}

function EventRow({ e, go, reload }: { e: ManagedEvent; go: (v: View) => void; reload: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const d = formatEventDate(e.date);
  const live = e.status === "published";
  const deletable = e.deletable;

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      if (deletable) await api("DELETE", `/events/${e.id}`);
      else await api("POST", `/events/${e.id}/cancel`);
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
    setSure(false);
  };

  const share = e.capacity ? e.tickets / e.capacity : 0;
  return (
    <li className={`border-b border-line py-6 ${live ? "" : "opacity-60"}`}>
      <div className="grid grid-cols-[4.5rem_1fr] items-center gap-x-5 gap-y-4 md:grid-cols-[5.5rem_1fr_15rem_auto]">
        <span className="text-center leading-none">
          <span className="signage block text-[3.4rem]">{Number(d.day)}</span>
          <span className="mt-1 block text-sm font-bold">{d.month.charAt(0) + d.month.slice(1).toLowerCase()}</span>
        </span>
        <div className="min-w-0">
          <h2 className="signage text-[2.2rem] leading-[0.9]">
            <span className="mr-2.5 inline-block h-3.5 w-3.5 rounded-full align-middle" style={{ background: e.block }} aria-hidden />
            {e.title}
          </h2>
          <p className="mt-1.5 text-sm text-dim">
            {d.weekdayLong}, {d.time}. {e.venue}, {e.city}
            {!live && <b className="text-alert"> Cancelled</b>}
          </p>
        </div>
        {/* seats sold: the bar fills with the event's own colour */}
        <div className="col-span-2 md:col-span-1">
          <div className="flex items-baseline justify-between text-sm">
            <b className="tabular text-lg">{inr(e.revenue)}</b>
            <span className="tabular text-dim">
              {e.tickets.toLocaleString("en-IN")} of {e.capacity.toLocaleString("en-IN")} seats
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-stand-2" role="meter" aria-valuemin={0} aria-valuemax={e.capacity} aria-valuenow={e.tickets} aria-label="Seats sold">
            <motion.div
              className="h-full origin-left rounded-full"
              style={{ background: e.block }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: Math.max(share, e.tickets ? 0.015 : 0) }}
              transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
            />
          </div>
        </div>
        <div className="col-span-2 flex flex-wrap gap-2 md:col-span-1 md:justify-end">
          <button onClick={() => go({ name: "attendees", event: e })} className="btn-quiet min-h-11">Attendees</button>
          {live && <button onClick={() => go({ name: "form", event: e })} className="btn-quiet min-h-11">Edit</button>}
          {(live || deletable) && <button onClick={() => setSure(true)} className="btn-quiet min-h-11">{deletable ? "Delete" : "Call off"}</button>}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {sure && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0, transition: { duration: 0.15 } }}
            transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-5 flex flex-wrap items-center gap-3 rounded-[16px] bg-alert/15 px-4 py-3 text-sm">
              <span>{deletable ? "Delete this event for good?" : `Call it off and refund ${e.bookings} ${e.bookings === 1 ? "booking" : "bookings"}? This can't be undone.`}</span>
              <button onClick={remove} disabled={busy} className="press min-h-11 rounded-full bg-alert px-4 font-bold text-ink disabled:opacity-60">{deletable ? "Delete it" : "Call it off"}</button>
              <button onClick={() => setSure(false)} disabled={busy} className="min-h-11 font-semibold underline underline-offset-4">Keep it</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {error && <p role="alert" className="mt-3 text-sm text-alert">{error}</p>}
    </li>
  );
}
