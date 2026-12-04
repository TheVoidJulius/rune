// What happens after a booking is made or cancelled: an email and a notification.
import { Notification } from "../models/Notification.js";
import { bus } from "./bus.js";
import { sendBookingCancelled, sendBookingConfirmed } from "./mailer.js";

// The booking is already saved, so a broken email must not break the request.
const safely = (what, work) => work().catch((err) => console.error(`${what} failed:`, err.message));

const notify = (user, text, link) =>
  safely("Notification", async () => {
    const notification = await Notification.create({ user, text, link });
    bus.emit("notification", { notification });
  });

const tickets = (n) => `${n} ${n === 1 ? "ticket" : "tickets"}`;

export function startListeners() {
  bus.on("booking.confirmed", ({ booking }) => {
    const { event, user, seats, buyer } = booking;
    safely("Confirmation email", () => sendBookingConfirmed(booking));
    notify(user._id, `You're going to ${event.title}. ${tickets(seats.length)} booked.`, "/tickets");
    if (!event.organizer.equals(user._id)) notify(event.organizer, `${buyer.name} booked ${tickets(seats.length)} for ${event.title}.`, "/organizer");
  });

  bus.on("booking.cancelled", ({ booking, byOrganizer }) => {
    const { event, user, seats, buyer } = booking;
    safely("Cancellation email", () => sendBookingCancelled(booking, byOrganizer));
    notify(user._id, byOrganizer ? `${event.title} was cancelled by the organizer.` : `Your booking for ${event.title} is cancelled.`, "/tickets");
    if (!byOrganizer && !event.organizer.equals(user._id)) notify(event.organizer, `${buyer.name} cancelled ${tickets(seats.length)} for ${event.title}.`, "/organizer");
  });
}
