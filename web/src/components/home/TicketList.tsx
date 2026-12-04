"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAccount } from "@/lib/account";
import { getOrders, type Order } from "@/lib/booking";
import { inr } from "@/lib/events";
import OrderTicket from "@/components/ticket/OrderTicket";
import { cancelOrder, myOrders, remoteEnabled } from "@/lib/remote";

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
  const ready = useAccount((s) => s.ready);
  const userId = useAccount((s) => s.user?.id);
  // a new notification usually means a booking changed, so load the list again
  const latest = useAccount((s) => s.notices[0]?.id);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    myOrders()
      .then((o) => alive && setOrders(o))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [userId, latest]);
  if (ready && !userId)
    return (
      <div className="mt-12">
        <p className="text-xl font-semibold">Log in to see your tickets.</p>
        <Link href="/login?next=/tickets" className="btn-go mt-6">Log in</Link>
      </div>
    );
  if (error) return <p className="mt-12 text-alert">Your tickets didn&apos;t load: {error}. Reload the page to try again.</p>;
  if (!orders) return <p className="mt-12 text-dim" role="status">Loading your tickets</p>;
  return <Orders orders={orders} onCancelled={(o) => setOrders(orders.map((x) => (x.id === o.id ? o : x)))} />;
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

function Orders({ orders, onCancelled }: { orders: Order[]; onCancelled?: (o: Order) => void }) {
  if (orders.length === 0)
    return (
      <div className="mt-12 max-w-md">
        <p className="text-xl font-semibold">{onCancelled ? "No tickets yet." : "No tickets on this browser yet."}</p>
        <p className="mt-2 text-white/80">Pick a fixture, choose your seats, and your tickets land here, ready to scan at the gate.</p>
        <Link href="/#fixtures" className="btn-go mt-6">
          See fixtures
        </Link>
      </div>
    );

  return (
    <div className="mt-10 space-y-14">
      {orders.map((o) => (
        <section key={o.id} aria-label={o.eventTitle}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
            <h2 className="signage text-5xl">{o.eventTitle}</h2>
            <p className="text-sm text-white/80">
              Order <span className="tabular font-semibold text-white">{o.id}</span>, paid <span className="tabular font-semibold text-white">{inr(o.total)}</span>
            </p>
          </div>
          {o.status === "cancelled" ? (
            <p className="mt-3 rounded-[16px] bg-white/10 px-4 py-3">
              Cancelled. {o.refund === "failed" ? "Your refund needs a manual check." : `${inr(o.total)} is being refunded.`}
            </p>
          ) : (
            <>
              <div className="mt-6 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                {o.seats.map((s) => (
                  <OrderTicket key={s.id} order={o} seat={s} />
                ))}
              </div>
              {onCancelled && <CancelBooking order={o} onCancelled={onCancelled} />}
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function CancelBooking({ order, onCancelled }: { order: Order; onCancelled: (o: Order) => void }) {
  const [step, setStep] = useState<"idle" | "sure" | "busy">("idle");
  const [error, setError] = useState("");
  const [now] = useState(Date.now);
  if (Date.parse(order.eventDate) <= now || order.seats.some((s) => s.checkedInAt)) return null;

  const cancel = async () => {
    setStep("busy");
    setError("");
    try {
      onCancelled(await cancelOrder(order.id));
    } catch (e) {
      setError((e as Error).message);
      setStep("idle");
    }
  };

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
      {step === "idle" ? (
        <button onClick={() => setStep("sure")} className="font-semibold underline underline-offset-4">Cancel this booking</button>
      ) : (
        <>
          <span>Cancel {order.seats.length === 1 ? "this ticket" : `all ${order.seats.length} tickets`} and refund {inr(order.total)}?</span>
          <button onClick={cancel} disabled={step === "busy"} className="rounded-full bg-white px-4 py-2 font-bold text-ink disabled:opacity-60">{step === "busy" ? "Cancelling" : "Yes, cancel"}</button>
          <button onClick={() => setStep("idle")} disabled={step === "busy"} className="font-semibold underline underline-offset-4">Keep them</button>
        </>
      )}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}
