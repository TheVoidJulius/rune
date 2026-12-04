// Razorpay when its keys are set, otherwise a simulated payment.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "../config/env.js";
import { HttpError } from "../utils/HttpError.js";

const { id: keyId, secret } = env.razorpay;
const razorpayOn = Boolean(keyId && secret);

async function razorpay(path, body) {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString("base64")}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Razorpay: ${json.error?.description ?? res.statusText}`);
  return json;
}

export async function startPayment(event, total) {
  if (!razorpayOn) {
    if (!env.allowSimulatedPayments) throw new HttpError(503, "Payments aren't set up on this server");
    return { mode: "simulated", amount: total * 100 };
  }
  const order = await razorpay("/orders", { amount: total * 100, currency: "INR", receipt: event.slug.slice(0, 40) });
  return { mode: "razorpay", keyId, orderId: order.id, amount: order.amount, currency: order.currency };
}

/** Checks the money really arrived. Returns its reference and, for real payments, the amount in paise. */
export async function verifyPayment(payment) {
  if (!razorpayOn) {
    if (!env.allowSimulatedPayments || payment.mode !== "simulated") throw new HttpError(400, "This payment can't be accepted");
    return { ref: `pay_test_${randomBytes(8).toString("hex")}`, amount: null };
  }
  if (payment.mode !== "razorpay") throw new HttpError(400, "Pay with Razorpay to book");
  // Only Razorpay and this server know the secret, so a correct signature can't be forged.
  const expected = createHmac("sha256", secret).update(`${payment.orderId}|${payment.paymentId}`).digest();
  const given = Buffer.from(payment.signature, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new HttpError(400, "The payment signature is wrong");

  let p = await razorpay(`/payments/${encodeURIComponent(payment.paymentId)}`);
  if (p.order_id !== payment.orderId || p.currency !== "INR") throw new HttpError(400, "This payment is for something else");
  if (p.status === "authorized") p = await razorpay(`/payments/${p.id}/capture`, { amount: p.amount, currency: p.currency });
  if (p.status !== "captured") throw new HttpError(402, `The payment is ${p.status}`);
  return { ref: p.id, amount: p.amount };
}

/** Returns what happened: "simulated", "refunded" or "failed". */
export async function refundPayment(ref) {
  if (ref.startsWith("pay_test_")) return "simulated";
  try {
    await razorpay(`/payments/${ref}/refund`, { speed: "normal" });
    return "refunded";
  } catch (err) {
    console.error(`Refund of ${ref} failed:`, err.message);
    return "failed";
  }
}
