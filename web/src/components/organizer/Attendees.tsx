"use client";
import { useCallback, useEffect, useState } from "react";
import Field from "@/components/Field";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import type { Order } from "@/lib/booking";
import { inr, type EventItem } from "@/lib/events";

/** Everyone who booked, and checking tickets in at the gate. */
export default function Attendees({ event, onBack }: { event: EventItem; onBack: () => void }) {
  const [bookings, setBookings] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const latest = useAccount((s) => s.notices[0]?.id);

  const load = useCallback(
    () => api<{ bookings: Order[] }>("GET", `/events/${event.id}/attendees`).then((r) => setBookings(r.bookings), (e: Error) => setError(e.message)),
    [event.id],
  );
  useEffect(() => {
    load();
  }, [load, latest]);

  const checkIn = async (value: string) => {
    if (!value.trim()) return;
    try {
      const r = await api<{ name: string; seat: string }>("POST", `/events/${event.id}/check-in`, { code: value });
      setResult({ ok: true, text: `Let in ${r.name}: ${r.seat}` });
      setCode("");
      load();
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    }
  };

  const query = q.trim().toLowerCase();
  const shown = bookings?.filter((b) => !query || `${b.id} ${b.name} ${b.email} ${b.phone}`.toLowerCase().includes(query));
  const seats = (bookings ?? []).filter((b) => b.status === "confirmed").flatMap((b) => b.seats);

  return (
    <>
      <button onClick={onBack} className="btn-quiet">Back to events</button>
      <h1 className="signage mt-6 text-[3.5rem] md:text-[5rem]">{event.title}</h1>
      {bookings && <p className="mt-2 text-dim">{seats.filter((s) => s.checkedInAt).length} of {seats.length} tickets checked in</p>}

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <form onSubmit={(e) => { e.preventDefault(); checkIn(code); }} className="flex items-end gap-2">
          <div className="flex-1"><Field label="Ticket code (type it, or use a QR scanner)" value={code} onChange={setCode} autoComplete="off" /></div>
          <button className="btn-go py-2.5">Check in</button>
        </form>
        <Field label="Find a booking by name, email or number" value={q} onChange={setQ} autoComplete="off" />
      </div>
      <p role="status" className={`mt-3 min-h-6 font-semibold ${result?.ok ? "text-score" : "text-alert"}`}>{result?.text}</p>

      {error && <p role="alert" className="text-alert">{error}</p>}
      {shown?.length === 0 && <p className="mt-4 text-dim">{query ? "No booking matches that." : "No bookings yet. They appear here as they come in."}</p>}
      <ul className="mt-4 space-y-3">
        {shown?.map((b) => (
          <li key={b.id} className="rounded-[18px] bg-stand p-4">
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-1">
              <p className="min-w-0 break-words"><b>{b.name}</b> <span className="text-sm text-dim">{b.email}, {b.phone}</span></p>
              <p className="tabular text-sm">{b.id}, {inr(b.total)} {b.status === "cancelled" && <b className="text-alert">Cancelled{b.refund === "failed" && ", refund failed"}</b>}</p>
            </div>
            {b.status === "confirmed" && (
              <ul className="mt-2 divide-y divide-line">
                {b.seats.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-4 py-2 text-sm">
                    <span>{s.label}</span>
                    {s.checkedInAt ? <span className="shrink-0 font-semibold text-score">Checked in</span> : <button onClick={() => checkIn(`${b.id}|${s.id}`)} className="btn-quiet shrink-0 py-1.5">Check in</button>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
