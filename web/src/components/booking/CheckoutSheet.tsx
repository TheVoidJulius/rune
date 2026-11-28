"use client";
import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { useBooking } from "@/lib/store";
import { seatInfo, CATEGORY_COLOR } from "@/lib/venue";
import { HOLD_MINUTES, newId, priceBreakdown, saveOrder, seatLabel, type Order } from "@/lib/booking";
import { formatEventDate, inr } from "@/lib/events";
import { confirmOrder, holdSeats, loadSeats, releaseSeats, remoteEnabled, startPayment, type PaymentProof } from "@/lib/remote";
import { payWithRazorpay } from "@/lib/razorpay";
import Money from "@/components/Money";

type Step = "holding" | "details" | "starting" | "paying" | "confirming" | "done";

export default function CheckoutSheet() {
  const open = useBooking((s) => s.checkoutOpen);
  const venue = useBooking((s) => s.venue)!;
  const event = useBooking((s) => s.event)!;
  const selected = useBooking((s) => s.selected);
  const { setCheckoutOpen, markSold, showToast } = useBooking.getState();

  const [step, setStep] = useState<Step>("details");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [touched, setTouched] = useState(false);
  const [order, setOrder] = useState<Order | null>(null);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);

  // Before paint, so the form never flashes ahead of the server hold.
  useLayoutEffect(() => {
    if (open) setStep(remoteEnabled ? "holding" : "details");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setOrder(null);
    const start = Date.now();
    setNow(start);
    const t = setInterval(() => setNow(Date.now()), 1000);
    if (!remoteEnabled) {
      setDeadline(start + HOLD_MINUTES * 60_000);
      return () => clearInterval(t);
    }
    // Supabase: hold the seats on the server before taking any details.
    let alive = true;
    setDeadline(0);
    holdSeats(event.id, useBooking.getState().selected)
      .then(async ({ taken, heldUntil }) => {
        if (!alive) return;
        if (taken.length === 0) {
          setDeadline(heldUntil);
          setStep("details");
          return;
        }
        setCheckoutOpen(false);
        // our view was stale: reload, which also drops the taken seats from the cart
        useBooking.getState().applySnapshot(await loadSeats(event.id, venue.count));
        showToast(taken.length === 1 ? "One of your seats was just taken. Pick another." : `${taken.length} of your seats were just taken. Pick others.`);
      })
      .catch((e: Error) => {
        if (!alive) return;
        setCheckoutOpen(false);
        showToast(`Couldn't hold your seats: ${e.message}`);
      });
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open, event.id, venue.count, setCheckoutOpen, showToast]);

  const left = Math.max(0, deadline - now);
  useEffect(() => {
    if (open && deadline && left === 0 && step !== "done" && step !== "confirming") {
      setCheckoutOpen(false);
      if (remoteEnabled) releaseSeats(event.id).catch(() => {});
      showToast("Your hold expired. The seats were released.");
    }
  }, [left, open, deadline, step, setCheckoutOpen, showToast, event.id]);

  const seats = useMemo(() => selected.map((i) => seatInfo(venue, i)), [selected, venue]);
  const prices = seats.map((s) => event.prices[s.section.category]);
  const { subtotal, fees, total } = priceBreakdown(prices);

  const errors = {
    name: form.name.trim().length < 2 ? "Enter your full name" : "",
    email: /^\S+@\S+\.\S+$/.test(form.email) ? "" : "Enter a valid email",
    phone: /^[6-9]\d{9}$/.test(form.phone.replace(/\D/g, "").slice(-10)) ? "" : "Enter a 10-digit mobile number",
  };
  const valid = !errors.name && !errors.email && !errors.phone;

  const buyer = () => ({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() });

  const pay = async () => {
    setTouched(true);
    if (!valid) return;
    if (!remoteEnabled) {
      setStep("paying");
      return;
    }
    setStep("starting");
    try {
      const start = await startPayment(event.id);
      if (start.mode === "simulated") {
        setStep("paying");
        return;
      }
      const b = buyer();
      const result = await payWithRazorpay({
        ...start,
        description: `${seats.length} ${seats.length === 1 ? "ticket" : "tickets"} · ${event.title}`,
        prefill: { name: b.name, email: b.email, contact: b.phone },
      });
      if (!result.paid) {
        setStep("details");
        showToast(result.reason ? `Payment didn't go through: ${result.reason}` : "Payment cancelled. Your seats are still held.");
        return;
      }
      await finishRemote(result.proof);
    } catch (e) {
      setStep("details");
      showToast((e as Error).message);
    }
  };

  // Supabase: the server checks the payment and confirms the seats.
  const finishRemote = async (proof: PaymentProof) => {
    setStep("confirming");
    try {
      const o = await confirmOrder(
        event.id,
        seats.map((s) => ({ index: s.index, id: s.id, label: seatLabel(venue, s.index) })),
        buyer(),
        proof,
      );
      setOrder(o);
      markSold(seats.map((s) => s.index));
      setStep("done");
    } catch (e) {
      setCheckoutOpen(false);
      showToast((e as Error).message);
    }
  };

  const completePayment = async (ok: boolean) => {
    if (!ok) {
      setStep("details");
      showToast("Payment failed. Your seats are still held.");
      return;
    }
    if (remoteEnabled) return finishRemote({ mode: "simulated" });
    const o: Order = {
      id: newId("TIX"),
      eventId: event.id,
      eventTitle: event.title,
      eventDate: event.date,
      venue: `${event.venue}, ${event.city}`,
      seats: seats.map((s, k) => ({ index: s.index, id: s.id, label: seatLabel(venue, s.index), category: s.section.category, price: prices[k] })),
      subtotal,
      fees,
      total,
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      paymentRef: newId("pay_test"),
      createdAt: new Date().toISOString(),
    };
    saveOrder(o);
    setOrder(o);
    markSold(seats.map((s) => s.index));
    setStep("done");
  };

  const close = () => {
    if (remoteEnabled && step !== "done") releaseSeats(event.id).catch(() => {});
    setCheckoutOpen(false);
  };
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000).toString().padStart(2, "0");
  const d = formatEventDate(event.date);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-night/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={step === "done" ? close : undefined} />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-title"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[460px] flex-col border-l border-line bg-stand"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
              <div>
                <h2 id="checkout-title" className="signage text-3xl font-extrabold">
                  {step === "done" ? "You're going" : "Checkout"}
                </h2>
                {step === "holding" && <p className="mt-1 text-sm text-dim">Holding your seats</p>}
                {step !== "done" && step !== "holding" && (
                  <p className={`mt-1 text-sm ${left < 120_000 ? "text-alert" : "text-dim"}`}>
                    Seats held for you for <span className="tabular font-semibold">{mm}:{ss}</span>
                  </p>
                )}
              </div>
              <button onClick={close} aria-label="Close checkout" className="grid h-9 w-9 place-items-center rounded-[10px] text-dim transition-colors hover:bg-stand-2 hover:text-flood">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5">
              {step !== "done" && (
                <>
                  <div>
                    <p className="signage text-2xl font-bold">{event.title}</p>
                    <p className="mt-1 text-sm text-dim">
                      {d.full}, {d.time}
                      <br />
                      {event.venue}, {event.city}
                    </p>
                  </div>

                  <ul className="mt-5 divide-y divide-line border-y border-line">
                    {seats.map((s, k) => (
                      <li key={s.index} className="flex items-center gap-3 py-2.5">
                        <span className="h-7 w-[3px] rounded-full" style={{ background: CATEGORY_COLOR[s.section.category] }} aria-hidden />
                        <span className="flex-1">
                          <span className="signage block text-lg font-bold">
                            Row {s.row}, Seat {s.number}
                          </span>
                          <span className="block text-xs text-dim">
                            Block {s.section.block}, {s.section.category}
                          </span>
                        </span>
                        <span className="tabular text-sm">{inr(prices[k])}</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="mt-3 space-y-1 text-sm">
                    <Row label="Tickets" value={inr(subtotal)} />
                    <Row label="Booking fee, GST included" value={inr(fees)} />
                    <Row label="You pay" value={<Money value={total} />} bold />
                  </dl>

                  {step === "details" && (
                    <form
                      className="mt-7 space-y-3"
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        pay();
                      }}
                    >
                      <h3 className="text-sm font-semibold">Whose tickets are these?</h3>
                      <Field label="Full name" value={form.name} error={touched ? errors.name : ""} onChange={(v) => setForm({ ...form, name: v })} autoComplete="name" />
                      <Field label="Email" type="email" value={form.email} error={touched ? errors.email : ""} onChange={(v) => setForm({ ...form, email: v })} autoComplete="email" />
                      <Field label="Mobile number" type="tel" value={form.phone} error={touched ? errors.phone : ""} onChange={(v) => setForm({ ...form, phone: v })} autoComplete="tel" />
                      <button type="submit" className="btn-go mt-3 w-full justify-between py-3.5 text-base">
                        <span>Pay</span>
                        <span className="tabular">{inr(total)}</span>
                      </button>
                      <p className="text-center text-xs text-dim">Razorpay test mode: no real money moves.</p>
                    </form>
                  )}

                  {step === "paying" && <TestPayment amount={total} onResult={completePayment} />}
                  {(step === "holding" || step === "starting" || step === "confirming") && (
                    <div className="mt-8 flex items-center justify-center gap-3 text-sm text-dim" role="status">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-score" aria-hidden />
                      {step === "holding" ? "Holding these seats for you" : step === "starting" ? "Opening Razorpay" : "Confirming your booking"}
                    </div>
                  )}
                </>
              )}

              {step === "done" && order && (
                <div>
                  <p className="text-sm text-dim">
                    Order <span className="tabular font-semibold text-flood">{order.id}</span> is confirmed. Show a ticket&apos;s code at the gate; each seat has its own. You&apos;ll find them in My tickets on this browser.
                  </p>
                  <div className="mt-5 space-y-3">
                    {order.seats.map((s) => (
                      <TicketCard key={s.id} order={order} seat={s} />
                    ))}
                  </div>
                  <Link href="/tickets" className="btn-go mt-6 w-full">
                    Open My tickets
                  </Link>
                </div>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function Row({ label, value, bold }: { label: string; value: React.ReactNode; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "pt-1.5 text-base font-semibold" : "text-dim"}`}>
      <dt>{label}</dt>
      <dd className={`tabular ${bold ? "signage text-2xl font-extrabold" : ""}`}>{value}</dd>
    </div>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; error?: string; type?: string; autoComplete?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-dim">{props.label}</span>
      <input
        type={props.type ?? "text"}
        value={props.value}
        autoComplete={props.autoComplete}
        aria-invalid={Boolean(props.error)}
        onChange={(e) => props.onChange(e.target.value)}
        className={`mt-1 w-full rounded-[10px] border bg-night px-3.5 py-2.5 text-sm outline-none transition-colors ${props.error ? "border-alert" : "border-line focus:border-dim"}`}
      />
      {props.error && <span className="mt-1 block text-xs text-alert">{props.error}</span>}
    </label>
  );
}

// Simulated payment, used when no Razorpay keys are set (development only).
function TestPayment({ amount, onResult }: { amount: number; onResult: (ok: boolean) => void }) {
  const [processing, setProcessing] = useState(false);
  const run = (ok: boolean) => {
    setProcessing(true);
    setTimeout(() => onResult(ok), 1200);
  };
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-7 rounded-[14px] border border-dashed border-line p-4">
      <h3 className="text-sm font-semibold">Simulated payment of {inr(amount)}</h3>
      <p className="mt-1 text-xs text-dim">Razorpay keys aren&apos;t set on this server, so choose how the payment ends.</p>
      {processing ? (
        <div className="mt-4 flex items-center gap-3 text-sm text-dim" role="status">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-score" aria-hidden />
          Processing the payment
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => run(true)} className="btn-go">Payment succeeds</button>
          <button onClick={() => run(false)} className="btn-quiet">Payment fails</button>
        </div>
      )}
    </motion.div>
  );
}

/** Splits "North Stand, Block L5, Row H, Seat 27" (or the older "·" form) into parts. */
function seatParts(label: string) {
  const m = label.match(/^(.*?)\s*[·,]\s*Block (\S+)\s*[·,]\s*Row (\S+)\s*[·,]\s*Seat (\d+)/);
  return m ? { stand: m[1], block: m[2], row: m[3], seat: m[4] } : null;
}

export function TicketCard({ order, seat }: { order: Order; seat: Order["seats"][number] }) {
  const d = formatEventDate(order.eventDate);
  const parts = seatParts(seat.label);
  return (
    <article aria-label={`Ticket for ${seat.label}`} className="relative flex overflow-hidden rounded-[14px] bg-flood text-night">
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: CATEGORY_COLOR[seat.category] }} aria-hidden />
      <div className="min-w-0 flex-1 py-4 pl-5 pr-4">
        <p className="signage truncate text-xl font-bold">{order.eventTitle}</p>
        <p className="mt-0.5 text-xs text-night/65">
          {d.weekday} {Number(d.day)} {d.monthLong}, {d.time}
        </p>
        {parts ? (
          <>
            <dl className="mt-3 flex gap-5">
              {[
                ["Block", parts.block],
                ["Row", parts.row],
                ["Seat", parts.seat],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] text-night/55">{k}</dt>
                  <dd className="signage text-4xl font-extrabold">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-1 text-xs text-night/65">
              {parts.stand}, {seat.category}
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm font-semibold">{seat.label}</p>
        )}
      </div>
      {/* perforation: notches cut into the stub edge */}
      <div className="relative grid place-items-center border-l-2 border-dashed border-night/20 px-3.5">
        {/* notches take the colour of whatever the ticket sits on (--notch) */}
        <span className="absolute -left-[9px] -top-2 h-4 w-4 rounded-full bg-[var(--notch,#131c36)]" aria-hidden />
        <span className="absolute -bottom-2 -left-[9px] h-4 w-4 rounded-full bg-[var(--notch,#131c36)]" aria-hidden />
        <QRCodeSVG value={`${order.id}|${seat.id}`} size={88} bgColor="#edeff5" fgColor="#0a1022" />
      </div>
    </article>
  );
}
