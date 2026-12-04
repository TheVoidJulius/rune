// Sends emails with Nodemailer. Without SMTP settings each email is saved to
// server/.mail as a .html file you can open, so the flow works on any computer.
import { mkdir, writeFile } from "node:fs/promises";
import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const { host, port, user, pass } = env.smtp;
const transport = host ? nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: env.production, auth: user ? { user, pass } : undefined }) : null;
const outbox = new URL("../../.mail/", import.meta.url);

/** Tests read this instead of sending anything. */
export const testInbox = [];

async function send(to, subject, html) {
  if (env.test) return void testInbox.push({ to, subject, html });
  if (transport) return transport.sendMail({ from: env.mailFrom, to, subject, html });
  if (env.production) return console.warn("Email skipped: SMTP_HOST isn't set");
  await mkdir(outbox, { recursive: true });
  const name = `${Date.now()}-${subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.html`;
  await writeFile(new URL(name, outbox), html);
  console.log(`Email saved to server/.mail/${name}`);
}

// Names and titles are typed by people, so they must never be read as HTML.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const inr = (n) => `₹${n.toLocaleString("en-IN")}`;
const when = (d) => d.toLocaleString("en-IN", { dateStyle: "full", timeStyle: "short", timeZone: "Asia/Kolkata" });

const page = (title, body) => `<!doctype html><meta charset="utf-8">
<div style="background:#0b1650;padding:32px 16px;font-family:Arial,sans-serif">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:20px;padding:28px;color:#0b1650">
    <p style="margin:0;font-weight:bold">ZEN</p>
    <h1 style="margin:12px 0 16px;font-size:26px">${title}</h1>
    ${body}
    <p style="margin:28px 0 8px"><a href="${env.clientUrl}/tickets" style="background:#d7f75b;color:#13200a;padding:12px 20px;border-radius:99px;text-decoration:none;font-weight:bold">Open my tickets</a></p>
  </div>
</div>`;

const line = (label, value, border = "1px solid #dde") =>
  `<tr><td style="padding:8px 0;border-top:${border}">${label}</td><td style="padding:8px 0;border-top:${border};text-align:right">${value}</td></tr>`;

export function sendBookingConfirmed(b) {
  const e = b.event.toClient();
  return send(
    b.buyer.email,
    `You're going: ${e.title}`,
    page(
      "You're going!",
      `<p>Hi ${esc(b.buyer.name)}, your seats for <b>${esc(e.title)}</b> are booked.</p>
       <p>${when(b.event.date)}<br>${esc(e.venue)}, ${esc(e.city)}<br>Booking <b>${b.ref}</b></p>
       <table style="width:100%;border-collapse:collapse">
         ${b.seats.map((s) => line(esc(s.label), inr(s.price))).join("")}
         ${line("Booking fee", inr(b.fees))}
         ${line("<b>Total paid</b>", `<b>${inr(b.total)}</b>`, "2px solid #0b1650")}
       </table>`,
    ),
  );
}

export function sendBookingCancelled(b, byOrganizer) {
  const refund = b.refund === "failed" ? "Your refund needs a manual check, and we'll get back to you." : `Your refund of ${inr(b.total)} is on its way.`;
  const what = byOrganizer ? `the organizer cancelled <b>${esc(b.event.title)}</b>` : `you cancelled your seats for <b>${esc(b.event.title)}</b>`;
  return send(
    b.buyer.email,
    `Cancelled: ${b.event.title}`,
    page(byOrganizer ? "This event was cancelled" : "Your booking is cancelled", `<p>Hi ${esc(b.buyer.name)}, ${what} (booking <b>${b.ref}</b>).</p><p>${refund}</p>`),
  );
}
