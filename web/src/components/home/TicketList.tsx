"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LayoutGroup, motion } from "framer-motion";
import { useAccount } from "@/lib/account";
import { getOrders, type Order } from "@/lib/booking";
import { formatEventDate, inr } from "@/lib/events";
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

/** The current time, read once in the browser after the page loads (never while prerendering). */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  return now;
}

/** "today", "tomorrow", "in 9 days", or null once it has started. */
function startsIn(iso: string, now: number) {
  const days = Math.floor((new Date(iso).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (Date.parse(iso) <= now) return null;
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

function Orders({ orders, onCancelled }: { orders: Order[]; onCancelled?: (o: Order) => void }) {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const now = useNow();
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

  // until the clock is read in the browser, treat every live booking as upcoming
  const upcoming = orders.filter((o) => o.status !== "cancelled" && Date.parse(o.eventDate) > (now ?? 0)).sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  const past = orders.filter((o) => !upcoming.includes(o));
  const shown = tab === "upcoming" ? upcoming : past;

  return (
    <>
      <LayoutGroup id="ticket-tabs">
        <div role="tablist" aria-label="Which tickets" className="mt-8 inline-flex rounded-full bg-white/10 p-1">
          {([["upcoming", "Upcoming", upcoming.length], ["past", "Past and cancelled", past.length]] as const).map(([key, label, n]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`press relative min-h-11 rounded-full px-4 text-sm font-semibold ${tab === key ? "text-ink" : "text-white/85"}`}>
              {tab === key && <motion.span layoutId="ticket-tab" className="absolute inset-0 rounded-full bg-white" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <span className="relative">
                {label} <span className="tabular opacity-60">{n}</span>
              </span>
            </button>
          ))}
        </div>
      </LayoutGroup>

      {shown.length === 0 && <p className="mt-10 text-white/85">{tab === "upcoming" ? "Nothing coming up. Your next booking will appear here." : "Tickets move here after the event, or when a booking is cancelled."}</p>}

      <div className="mt-10 space-y-16">
        {shown.map((o) => {
          const d = formatEventDate(o.eventDate);
          const soon = now && o.status !== "cancelled" ? startsIn(o.eventDate, now) : null;
          return (
            <section key={o.id} aria-label={o.eventTitle}>
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-5 border-b border-white/20 pb-5">
                <span className="row-span-2 text-center leading-none">
                  <span className="signage block text-[4.2rem]">{Number(d.day)}</span>
                  <span className="mt-1 block text-sm font-bold">{d.month.charAt(0) + d.month.slice(1).toLowerCase()}</span>
                </span>
                <h2 className="signage text-[2.6rem] leading-[0.9] md:text-5xl">{o.eventTitle}</h2>
                <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85">
                  {soon && <span className="rounded-full bg-score px-2.5 py-0.5 font-bold text-score-ink">{soon}</span>}
                  <span>
                    {d.weekdayLong}, {d.time}. {o.venue}
                  </span>
                  <span>
                    Order <span className="tabular font-semibold text-white">{o.id}</span>, paid <span className="tabular font-semibold text-white">{inr(o.total)}</span>
                  </span>
                </p>
              </div>
              {o.status === "cancelled" ? (
                <p className="mt-4 rounded-[16px] bg-white/10 px-4 py-3">
                  Cancelled. {o.refund === "failed" ? "Your refund needs a manual check." : `${inr(o.total)} is being refunded.`}
                </p>
              ) : (
                <>
                  <div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
                    {o.seats.map((s) => (
                      <OrderTicket key={s.id} order={o} seat={s} />
                    ))}
                  </div>
                  {onCancelled && <CancelBooking order={o} onCancelled={onCancelled} />}
                </>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

function CancelBooking({ order, onCancelled }: { order: Order; onCancelled: (o: Order) => void }) {
  const [step, setStep] = useState<"idle" | "sure" | "busy">("idle");
  const [error, setError] = useState("");
  const now = useNow();
  if (!now || Date.parse(order.eventDate) <= now || order.seats.some((s) => s.checkedInAt)) return null;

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
