// Starts payment for the seats this buyer holds. The amount comes from the
// database, never from the browser.
import { CheckoutError, createRazorpayOrder, quoteHold, razorpayEnabled, razorpayKeyId, simulatedAllowed } from "@/lib/server/checkout";

export async function POST(req: Request) {
  try {
    const { eventId, token } = (await req.json()) as { eventId?: string; token?: string };
    if (!eventId || !token) throw new CheckoutError("Missing event or buyer");

    const quote = await quoteHold(eventId, token);
    if (!quote.seats) throw new CheckoutError("Your hold expired. Pick your seats again.", 409);

    if (razorpayEnabled) {
      const order = await createRazorpayOrder(quote.amount_paise, `${eventId}-${Date.now().toString(36)}`, {
        event_id: eventId,
        seats: String(quote.seats),
      });
      return Response.json({
        mode: "razorpay",
        keyId: razorpayKeyId(),
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        title: quote.title,
      });
    }
    if (simulatedAllowed) return Response.json({ mode: "simulated", amount: quote.amount_paise });
    throw new CheckoutError("Payments aren't set up yet", 503);
  } catch (e) {
    const err = e instanceof CheckoutError ? e : new CheckoutError("Couldn't start the payment", 500);
    if (!(e instanceof CheckoutError)) console.error(e);
    return Response.json({ error: err.message }, { status: err.status });
  }
}
