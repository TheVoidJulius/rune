import { randomBytes } from "node:crypto";
import { Booking } from "../models/Booking.js";
import { Event } from "../models/Event.js";
import { HttpError } from "../utils/HttpError.js";
import { bus } from "./bus.js";
import { refundPayment, verifyPayment } from "./payments.js";
import { announce, freeBookingSeats, quote, sellSeats } from "./seats.js";

const onSale = (eventId) => Event.exists({ _id: eventId, status: "published", date: { $gt: new Date() } });

/**
 * Turn a finished payment and the user's held seats into a booking.
 * From the moment the payment is verified, every way out either gives the
 * buyer their seats or gives them their money back.
 */
export async function makeBooking(event, user, buyer, payment) {
  const paid = await verifyPayment(payment);
  let booking;
  try {
    if (!(await onSale(event._id))) throw new HttpError(409, "This event is no longer on sale");
    const q = await quote(event, user);
    if (paid.amount !== null && paid.amount !== q.total * 100) throw new HttpError(409, "The amount paid doesn't match your seats");

    // Saved before the seats are sold: paymentRef is unique, so a payment that
    // is sent twice fails right here instead of buying (or refunding) twice.
    booking = await Booking.create({ ref: `ZEN-${randomBytes(5).toString("hex").toUpperCase()}`, user: user._id, event: event._id, ...q, buyer, paymentRef: paid.ref });

    if (!(await sellSeats(booking))) throw new HttpError(409, "Your hold ran out while you were paying");
    booking.status = "confirmed";
    await booking.save();
  } catch (err) {
    if (booking) {
      await freeBookingSeats(booking);
      booking.status = "cancelled";
      booking.refund = await refundPayment(paid.ref);
      await booking.save();
    } else if (!(await Booking.exists({ paymentRef: paid.ref }))) {
      await refundPayment(paid.ref);
    } else {
      throw new HttpError(409, "This payment was already used for a booking");
    }
    if (err instanceof HttpError && paid.amount !== null) err.message += ". Your payment is being refunded.";
    throw err;
  }

  // The organizer may have cancelled the event in the last few milliseconds.
  if (!(await onSale(event._id))) {
    await cancelBookings({ _id: booking._id }, { byOrganizer: true });
    throw new HttpError(409, "This event was just cancelled, so your booking was refunded");
  }

  await booking.populate("event user");
  announce(event, booking.seats.map((s) => s.index), "sold", user._id);
  bus.emit("booking.confirmed", { booking });
  return booking;
}

/** Cancels every confirmed booking that matches, frees its seats and refunds it. */
export async function cancelBookings(filter, { byOrganizer }) {
  const cancelled = [];
  for (;;) {
    // Find and change in one step, so a double click can't refund twice.
    const booking = await Booking.findOneAndUpdate({ ...filter, status: "confirmed" }, { status: "cancelled" }, { returnDocument: "after" }).populate("event user");
    if (!booking) return cancelled;
    booking.refund = await refundPayment(booking.paymentRef);
    await booking.save();
    await freeBookingSeats(booking);
    announce(booking.event, booking.seats.map((s) => s.index), "free", booking.user._id);
    bus.emit("booking.cancelled", { booking, byOrganizer });
    cancelled.push(booking);
  }
}
