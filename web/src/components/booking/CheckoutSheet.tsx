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
          <motion.div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={step === "done" ? close : undefined} />
          <motion.aside
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-white/10 bg-[#0b111d]"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
          >
            <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
              <div>
                <div className="text-base font-semibold">{step === "done" ? "You're in! 🎉" : "Checkout"}</div>
                {step === "holding" && <div className="text-xs text-white/50">Holding your seats…</div>}
                {step !== "done" && step !== "holding" && (
                  <div className={`text-xs ${left < 120_000 ? "text-amber-400" : "text-white/50"}`}>
                    Seats held for you · <span className="tabular-nums">{mm}:{ss}</span>
                  </div>
                )}
              </div>
              <button onClick={close} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-xl bg-white/5 hover:bg-white/10">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="scroll-thin flex-1 overflow-y-auto px-5 py-5">
              {step !== "done" && (
                <>
                  <div className="rounded-2xl p-4" style={{ background: `linear-gradient(135deg, ${event.gradient[0]}, ${event.gradient[1]})` }}>
                    <div className="text-sm font-semibold">{event.title}</div>
                    <div className="mt-0.5 text-xs text-white/80">
                      {d.full} · {d.time}
                    </div>
                    <div className="text-xs text-white/80">
                      {event.venue}, {event.city}
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2">
                    {seats.map((s, k) => (
                      <li key={s.index} className="flex items-center gap-3 text-sm">
                        <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[s.section.category] }} />
                        <span className="flex-1 text-white/80">
                          Block {s.section.block} · Row {s.row} · Seat {s.number}
                        </span>
                        <span className="tabular-nums">{inr(prices[k])}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 space-y-1 border-t border-white/5 pt-3 text-sm">
                    <Row label="Tickets" value={inr(subtotal)} />
                    <Row label="Booking fee (incl. GST)" value={inr(fees)} />
                    <Row label="Total" value={inr(total)} bold />
                  </div>

                  {step === "details" && (
                    <form
                      className="mt-6 space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        pay();
                      }}
                    >
                      <div className="text-xs font-semibold uppercase tracking-[0.14em] text-white/45">Where should we send your tickets?</div>
                      <Field label="Full name" value={form.name} error={touched ? errors.name : ""} onChange={(v) => setForm({ ...form, name: v })} autoComplete="name" />
                      <Field label="Email" type="email" value={form.email} error={touched ? errors.email : ""} onChange={(v) => setForm({ ...form, email: v })} autoComplete="email" />
                      <Field label="Mobile number" type="tel" value={form.phone} error={touched ? errors.phone : ""} onChange={(v) => setForm({ ...form, phone: v })} autoComplete="tel" />
                      <button type="submit" className="btn-primary mt-2 w-full">
                        Pay {inr(total)}
                      </button>
                      <p className="text-center text-[11px] text-white/40">Payments run through Razorpay in test mode. No real money is charged.</p>
                    </form>
                  )}

                  {step === "paying" && <TestPayment amount={total} onResult={completePayment} />}
                  {(step === "holding" || step === "starting" || step === "confirming") && (
                    <div className="mt-6 flex items-center justify-center gap-3 text-sm text-white/60" role="status">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/20 border-t-white/80" />
                      {step === "holding" ? "Locking these seats for you" : step === "starting" ? "Opening secure payment" : "Confirming your booking"}
                    </div>
                  )}
                </>
              )}

              {step === "done" && order && (
                <div>
                  <p className="text-sm text-white/70">
                    Order <span className="font-mono text-white">{order.id}</span> is confirmed. We&apos;ve sent the tickets to {order.email}.
                  </p>
                  <div className="mt-4 space-y-3">
                    {order.seats.map((s) => (
                      <TicketCard key={s.id} order={order} seat={s} />
                    ))}
                  </div>
                  <Link href="/tickets" className="btn-primary mt-5 block w-full text-center">
                    Go to my tickets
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

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "pt-1 text-base font-semibold" : "text-white/60"}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; error?: string; type?: string; autoComplete?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-white/60">{props.label}</span>
      <input
        type={props.type ?? "text"}
        value={props.value}
        autoComplete={props.autoComplete}
        onChange={(e) => props.onChange(e.target.value)}
        className={`mt-1 w-full rounded-xl border bg-white/5 px-3.5 py-2.5 text-sm outline-none transition focus:bg-white/[0.07] ${props.error ? "border-rose-500/70" : "border-white/10 focus:border-white/30"}`}
      />
      {props.error && <span className="mt-1 block text-[11px] text-rose-400">{props.error}</span>}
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
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold">Simulated payment</div>
        <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">TEST</span>
      </div>
      <p className="mt-1 text-xs text-white/50">No Razorpay keys are set, so pick how this payment of {inr(amount)} should end.</p>
      {processing ? (
        <div className="mt-4 flex items-center gap-3 text-sm text-white/70">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/10 border-t-[#ff2e63]" />
          Processing payment…
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button onClick={() => run(true)} className="rounded-xl bg-emerald-500/90 py-2.5 text-sm font-semibold text-black hover:bg-emerald-400">Payment succeeds</button>
          <button onClick={() => run(false)} className="rounded-xl bg-white/10 py-2.5 text-sm hover:bg-white/15">Payment fails</button>
        </div>
      )}
    </motion.div>
  );
}

export function TicketCard({ order, seat }: { order: Order; seat: Order["seats"][number] }) {
  const d = formatEventDate(order.eventDate);
  return (
    <div className="flex overflow-hidden rounded-2xl bg-white text-black">
      <div className="flex-1 p-4">
        <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-black/50">
          <span className="h-2 w-2 rounded-full" style={{ background: CATEGORY_COLOR[seat.category] }} />
          {seat.category}
        </div>
        <div className="mt-1 text-sm font-semibold leading-tight">{order.eventTitle}</div>
        <div className="mt-1 text-xs text-black/60">
          {d.weekday}, {d.day} {d.month} · {d.time}
        </div>
        <div className="mt-2 text-xs font-medium">{seat.label}</div>
      </div>
      <div className="grid place-items-center border-l-2 border-dashed border-black/15 p-3">
        <QRCodeSVG value={`${order.id}|${seat.id}`} size={84} />
      </div>
    </div>
  );
}
