"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getOrders, type Order } from "@/lib/booking";
import { inr } from "@/lib/events";
import { TicketCard } from "@/components/booking/CheckoutSheet";
import { myOrders, remoteEnabled } from "@/lib/remote";

const EMPTY: Order[] = [];
let snapshot: { raw: string | null; orders: Order[] } = { raw: null, orders: EMPTY };

function read(): Order[] {
  const raw = localStorage.getItem("tix.orders.v1");
  if (raw !== snapshot.raw) snapshot = { raw, orders: getOrders() };
  return snapshot.orders;
}

export default function TicketList() {
  return remoteEnabled ? <RemoteTicketList /> : <LocalTicketList />;
}

function RemoteTicketList() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    myOrders()
      .then((o) => alive && setOrders(o))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);
  if (error) return <p className="mt-10 text-center text-sm text-red-300">Couldn&apos;t load your tickets: {error}</p>;
  if (!orders) return <p className="mt-10 text-center text-sm text-white/50">Loading your tickets…</p>;
  return <Orders orders={orders} />;
}

function LocalTicketList() {
  const orders = useSyncExternalStore(
    (cb) => {
      window.addEventListener("storage", cb);
      return () => window.removeEventListener("storage", cb);
    },
    read,
    () => EMPTY,
  );
  return <Orders orders={orders} />;
}

function Orders({ orders }: { orders: Order[] }) {
  if (orders.length === 0)
    return (
      <div className="mt-10 rounded-3xl border border-dashed border-white/15 p-10 text-center">
        <p className="text-white/60">No tickets yet.</p>
        <Link href="/" className="btn-primary mt-4 inline-block">
          Find an event
        </Link>
      </div>
    );

  return (
    <div className="mt-8 space-y-10">
      {orders.map((o) => (
        <section key={o.id}>
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h2 className="font-semibold">{o.eventTitle}</h2>
              <p className="text-xs text-white/50">
                {o.venue} · Order <span className="font-mono">{o.id}</span>
              </p>
            </div>
            <span className="text-sm font-semibold tabular-nums">{inr(o.total)}</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {o.seats.map((s) => (
              <TicketCard key={s.id} order={o} seat={s} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
