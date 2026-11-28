// Verifies the payment and turns the buyer's held seats into an order.
// If the money was taken but the seats can't be confirmed (for example the
// hold ran out while paying), the payment is refunded.
import {
  CheckoutError,
  capturedPayment,
  confirmOrder,
  quoteHold,
  razorpayEnabled,
  refund,
  signatureValid,
  simulatedAllowed,
} from "@/lib/server/checkout";

interface Body {
  eventId?: string;
  token?: string;
  seats?: { index: number; id: string; label: string }[];
  buyer?: { name: string; email: string; phone: string };
  payment?: { mode: "razorpay"; orderId: string; paymentId: string; signature: string } | { mode: "simulated" };
}

export async function POST(req: Request) {
  let paid: { id: string; amount: number } | null = null;
  try {
    const { eventId, token, seats, buyer, payment } = (await req.json()) as Body;
    if (!eventId || !token || !seats?.length || !buyer || !payment) throw new CheckoutError("Missing checkout details");

    let paymentRef: string;
    let amountPaise: number;
    if (payment.mode === "razorpay") {
      if (!razorpayEnabled) throw new CheckoutError("Razorpay isn't set up on the server", 503);
      if (!signatureValid(payment.orderId, payment.paymentId, payment.signature)) throw new CheckoutError("Payment signature didn't match");
      const p = await capturedPayment(payment.paymentId, payment.orderId);
      paid = { id: p.id, amount: p.amount };
      paymentRef = p.id;
      amountPaise = p.amount;
    } else {
      if (!simulatedAllowed) throw new CheckoutError("Simulated payments are off", 403);
      const quote = await quoteHold(eventId, token);
      paymentRef = `sim_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      amountPaise = quote.amount_paise;
    }

    const order = await confirmOrder({ eventId, token, seats, buyer, paymentRef, amountPaise });
    return Response.json({ order });
  } catch (e) {
    const err = e instanceof CheckoutError ? e : new CheckoutError("Couldn't confirm the booking", 500);
    if (!(e instanceof CheckoutError)) console.error(e);
    if (paid) {
      try {
        await refund(paid.id, paid.amount, err.message);
        return Response.json({ error: `${err.message} Your payment has been refunded.` }, { status: err.status });
      } catch (r) {
        console.error("refund failed", paid.id, r);
        return Response.json(
          { error: `${err.message} We couldn't refund automatically; quote payment ${paid.id} to support.` },
          { status: err.status },
        );
      }
    }
    return Response.json({ error: err.message }, { status: err.status });
  }
}
