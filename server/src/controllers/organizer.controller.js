import { Booking } from "../models/Booking.js";
import { Event } from "../models/Event.js";
import { getVenue } from "../services/venues.js";
import { HttpError } from "../utils/HttpError.js";

/** Every event this person manages, with tickets sold and money taken. */
export async function dashboard(req, res) {
  const filter = req.user.role === "admin" ? {} : { organizer: req.user._id };
  const events = await Event.find(filter).sort("date");
  const totals = await Booking.aggregate([
    { $match: { event: { $in: events.map((e) => e._id) }, status: "confirmed" } },
    { $group: { _id: "$event", bookings: { $sum: 1 }, tickets: { $sum: { $size: "$seats" } }, revenue: { $sum: "$subtotal" } } },
  ]);
  // An event that was ever booked, even if the booking was cancelled, can't be deleted.
  const booked = new Set((await Booking.distinct("event", { event: { $in: events.map((e) => e._id) } })).map(String));
  const byEvent = new Map(totals.map((t) => [String(t._id), t]));
  res.json({
    events: events.map((e) => {
      const t = byEvent.get(e.id);
      return { ...e.toClient(), capacity: getVenue(e.venueId).count, bookings: t?.bookings ?? 0, tickets: t?.tickets ?? 0, revenue: t?.revenue ?? 0, deletable: !booked.has(e.id) };
    }),
  });
}

export async function attendees(req, res) {
  const bookings = await Booking.find({ event: req.event._id, status: { $ne: "pending" } }).sort("-createdAt").populate("event");
  res.json({ event: req.event.toClient(), bookings: bookings.map((b) => b.toClient()) });
}

/** Gate check-in. The ticket's QR code holds "<booking ref>|<seat id>". */
export async function checkIn(req, res) {
  const [ref, seatId] = req.body.code.split("|").map((s) => s.trim());
  const booking = await Booking.findOne({ ref, event: req.event._id });
  const seat = booking?.seats.find((s) => s.id === seatId);
  if (!seat) throw new HttpError(404, "This ticket isn't for this event");
  if (booking.status !== "confirmed") throw new HttpError(409, "This booking was cancelled");
  // Only matches while the seat is unused, so one ticket can't let two people in.
  const r = await Booking.updateOne(
    { _id: booking._id, status: "confirmed", seats: { $elemMatch: { id: seatId, checkedInAt: null } } },
    { $set: { "seats.$.checkedInAt": new Date() } },
  );
  if (!r.modifiedCount) throw new HttpError(409, "This ticket was already used");
  res.json({ name: booking.buyer.name, seat: seat.label });
}
