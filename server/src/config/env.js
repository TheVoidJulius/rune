// Every setting the server uses, read once from the environment (.env locally).
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";

const envFile = new URL("../../.env", import.meta.url);
if (existsSync(envFile) && process.env.NODE_ENV !== "test") process.loadEnvFile(envFile);

// Values pasted into a hosting dashboard often bring a space or line break along, so trim them.
const e = Object.fromEntries(Object.entries(process.env).map(([key, value]) => [key, value.trim()]));
const production = e.NODE_ENV === "production";

// Render tells the server its own public address.
const serverUrl = e.SERVER_URL || e.RENDER_EXTERNAL_URL;

if (production) {
  if (!serverUrl) throw new Error("SERVER_URL must be set in production");
  for (const key of ["MONGODB_URI", "JWT_SECRET", "CLIENT_URL"]) {
    if (!e[key]) throw new Error(`${key} must be set in production`);
  }
  if (e.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
}

const trim = (url) => url.trim().replace(/\/$/, "");
const clientUrls = (e.CLIENT_URL || "http://localhost:3000").split(",").map(trim);

export const env = {
  production,
  test: e.NODE_ENV === "test",
  port: Number(e.PORT) || 4000,
  mongoUri: e.MONGODB_URI || "mongodb://127.0.0.1:27017/zen",
  // In development a random secret is fine: restarting just logs everyone out.
  jwtSecret: e.JWT_SECRET || randomBytes(48).toString("hex"),
  clientUrls,
  clientUrl: clientUrls[0],
  serverUrl: trim(serverUrl || `http://localhost:${Number(e.PORT) || 4000}`),
  github: { id: e.GITHUB_CLIENT_ID, secret: e.GITHUB_CLIENT_SECRET },
  smtp: { host: e.SMTP_HOST, port: Number(e.SMTP_PORT) || 587, user: e.SMTP_USER, pass: e.SMTP_PASS },
  mailFrom: e.MAIL_FROM || "Zen Tickets <tickets@example.com>",
  razorpay: { id: e.RAZORPAY_KEY_ID, secret: e.RAZORPAY_KEY_SECRET },
  allowSimulatedPayments: !production || e.ALLOW_SIMULATED_PAYMENTS === "true",
};
