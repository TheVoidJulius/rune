// Opens Razorpay's standard checkout (https://checkout.razorpay.com/v1/checkout.js).
import type { PaymentProof } from "./remote";

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", cb: (r: { error: { description?: string } }) => void): void;
}
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(new Error("Couldn't load Razorpay. Check your connection and try again."));
      };
      document.body.appendChild(s);
    });
  }
  return loading;
}

export type RazorpayResult = { paid: true; proof: PaymentProof } | { paid: false; reason?: string };

/**
 * Resolves when the buyer pays or closes the window. A failed attempt stays
 * inside Razorpay's window so the buyer can retry; its last error is passed
 * back as `reason` if they then close it.
 */
export async function payWithRazorpay(opts: {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  description: string;
  prefill: { name: string; email: string; contact: string };
}): Promise<RazorpayResult> {
  await loadScript();
  return new Promise((resolve) => {
    let lastError: string | undefined;
    const rzp = new window.Razorpay!({
      key: opts.keyId,
      order_id: opts.orderId,
      amount: opts.amount,
      currency: opts.currency,
      name: "Stadia",
      description: opts.description,
      prefill: opts.prefill,
      theme: { color: "#ff2e63" },
      handler: (r: RazorpayResponse) =>
        resolve({
          paid: true,
          proof: { mode: "razorpay", orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature },
        }),
      modal: { ondismiss: () => resolve({ paid: false, reason: lastError }) },
    });
    rzp.on("payment.failed", (r) => {
      lastError = r.error?.description;
    });
    rzp.open();
  });
}
