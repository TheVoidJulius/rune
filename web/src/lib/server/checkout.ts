// Server-only checkout helpers: talks to Razorpay with the secret key and to
// Supabase with the shared CHECKOUT_SERVER_KEY. Never import from client code.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SERVER_KEY = process.env.CHECKOUT_SERVER_KEY;
const RZP_ID = process.env.RAZORPAY_KEY_ID;
const RZP_SECRET = process.env.RAZORPAY_KEY_SECRET;

export const razorpayEnabled = Boolean(RZP_ID && RZP_SECRET);
/** The fake payment screen: only without Razorpay keys, and never in production unless asked for. */
export const simulatedAllowed =
  !razorpayEnabled && (process.env.NODE_ENV !== "production" || process.env.ALLOW_SIMULATED_PAYMENTS === "true");

export class CheckoutError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

function db() {
  if (!SUPABASE_URL || !SUPABASE_KEY || !SERVER_KEY) throw new CheckoutError("Checkout isn't configured on the server", 503);
  return createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
}

const KEY_MISMATCH = "Checkout isn't configured: CHECKOUT_SERVER_KEY doesn't match the Supabase Vault secret";
function dbError(error: { message: string; code?: string }, status: number) {
  return error.code === "42501" ? new CheckoutError(KEY_MISMATCH, 503) : new CheckoutError(error.message, status);
}

export interface Quote {
  seats: number;
  amount_paise: number;
  held_until: string | null;
  title?: string;
}

export async function quoteHold(eventId: string, token: string): Promise<Quote> {
  const { data, error } = await db().rpc("quote_hold", { p_server_key: SERVER_KEY, p_event: eventId, p_token: token });
  if (error) throw dbError(error, 400);
  return data as Quote;
}

export async function confirmOrder(args: {
  eventId: string;
  token: string;
  seats: { index: number; id: string; label: string }[];
  buyer: { name: string; email: string; phone: string };
  paymentRef: string;
  amountPaise: number;
}) {
  const { data, error } = await db().rpc("confirm_order", {
    p_server_key: SERVER_KEY,
    p_event: args.eventId,
    p_token: args.token,
    p_seats: args.seats,
    p_name: args.buyer.name,
    p_email: args.buyer.email,
    p_phone: args.buyer.phone,
    p_payment_ref: args.paymentRef,
    p_amount_paid: args.amountPaise,
  });
  if (error) throw dbError(error, 409);
  return data;
}

// ---------------------------------------------------------------- Razorpay
async function rzp<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Basic ${Buffer.from(`${RZP_ID}:${RZP_SECRET}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new CheckoutError(`Razorpay: ${json?.error?.description ?? res.statusText}`, 502);
  return json as T;
}

export const razorpayKeyId = () => RZP_ID!;

export function createRazorpayOrder(amountPaise: number, receipt: string, notes: Record<string, string>) {
  return rzp<{ id: string; amount: number; currency: string }>("/orders", {
    method: "POST",
    body: { amount: amountPaise, currency: "INR", receipt: receipt.slice(0, 40), notes },
  });
}

/** Checkout's signature is HMAC-SHA256(order_id + "|" + payment_id) with the key secret. */
export function signatureValid(orderId: string, paymentId: string, signature: string) {
  const want = createHmac("sha256", RZP_SECRET!).update(`${orderId}|${paymentId}`).digest();
  const got = Buffer.from(signature, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

interface Payment {
  id: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed";
  order_id: string;
  amount: number;
  currency: string;
}

/** Fetch the payment and make sure the money is captured. */
export async function capturedPayment(paymentId: string, orderId: string): Promise<Payment> {
  let p = await rzp<Payment>(`/payments/${encodeURIComponent(paymentId)}`);
  if (p.order_id !== orderId) throw new CheckoutError("This payment belongs to a different order");
  if (p.currency !== "INR") throw new CheckoutError("Unexpected payment currency");
  if (p.status === "authorized") {
    p = await rzp<Payment>(`/payments/${encodeURIComponent(paymentId)}/capture`, {
      method: "POST",
      body: { amount: p.amount, currency: p.currency },
    });
  }
  if (p.status !== "captured") throw new CheckoutError(`Payment is ${p.status}, not captured`);
  return p;
}

export async function refund(paymentId: string, amountPaise: number, reason: string) {
  return rzp<{ id: string }>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    body: { amount: amountPaise, speed: "normal", notes: { reason: reason.slice(0, 250) } },
  });
}
