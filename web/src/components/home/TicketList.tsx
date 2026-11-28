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
  if (error) return <p className="mt-12 text-alert">Your tickets didn&apos;t load: {error}. Reload the page to try again.</p>;
  if (!orders) return <p className="mt-12 text-dim" role="status">Loading your tickets</p>;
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
      <div className="mt-12 max-w-md">
        <p className="text-lg">No tickets on this browser yet.</p>
        <p className="mt-1 text-dim">Pick a fixture, choose your seats and they&apos;ll show up here, ready to scan at the gate.</p>
        <Link href="/#fixtures" className="btn-go mt-6">
          See fixtures
        </Link>
      </div>
    );

  return (
    <div className="mt-12 space-y-14 [--notch:#0a1022]">
      {orders.map((o) => (
        <section key={o.id} aria-label={o.eventTitle}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b border-line pb-3">
            <h2 className="signage text-4xl font-bold">{o.eventTitle}</h2>
            <p className="text-sm text-dim">
              Order <span className="tabular text-flood">{o.id}</span>, paid <span className="tabular text-flood">{inr(o.total)}</span>
            </p>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {o.seats.map((s) => (
              <TicketCard key={s.id} order={o} seat={s} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
