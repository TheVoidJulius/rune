import { Booking } from "../models/Booking.js";
import { cancelBookings, makeBooking } from "../services/bookings.js";
import { startPayment } from "../services/payments.js";
import { quote } from "../services/seats.js";
import { HttpError } from "../utils/HttpError.js";

/** Step 1 of paying: work out the price of the held seats and open a payment for it. */
export async function checkout(req, res) {
  const { total } = await quote(req.event, req.user);
  res.json(await startPayment(req.event, total));
}

/** Step 2: the payment is done, so check it and turn the held seats into a booking. */
export async function createBooking(req, res) {
  const booking = await makeBooking(req.event, req.user, req.body.buyer, req.body.payment);
  res.status(201).json({ booking: booking.toClient() });
}

export async function myBookings(req, res) {
  const bookings = await Booking.find({ user: req.user._id, status: { $ne: "pending" } }).sort("-createdAt").populate("event");
  res.json({ bookings: bookings.map((b) => b.toClient()) });
}

export async function cancelMyBooking(req, res) {
  const booking = await Booking.findOne({ ref: String(req.params.ref), user: req.user._id }).populate("event");
  if (!booking) throw new HttpError(404, "This booking doesn't exist");
  if (booking.status !== "confirmed") throw new HttpError(409, "This booking is already cancelled");
  if (booking.event.date <= new Date()) throw new HttpError(409, "The event has started, so this booking can't be cancelled");
  // No seat may be checked in yet: a used ticket can't be refunded.
  const unused = { seats: { $not: { $elemMatch: { checkedInAt: { $ne: null } } } } };
  const [cancelled] = await cancelBookings({ _id: booking._id, ...unused }, { byOrganizer: false });
  if (!cancelled) throw new HttpError(409, "A ticket from this booking was already used at the gate");
  res.json({ booking: cancelled.toClient() });
}
