import { SeatState } from "../models/SeatState.js";
import { HttpError } from "../utils/HttpError.js";
import { bus } from "./bus.js";
import { getVenue, presoldSeats, seatInfo } from "./venues.js";

export const MAX_SEATS = 10;
export const HOLD_MINUTES = 10;

export function announce(event, seats, status, userId, heldUntil = null) {
  if (seats.length) bus.emit("seats.changed", { event, seats, status, heldUntil, userId: String(userId) });
}

/** Seats that aren't free right now. Your own holds count as free for you. */
export async function takenSeats(event, user) {
  const rows = await SeatState.find({
    event: event._id,
    $or: [{ status: "sold" }, { status: "held", heldUntil: { $gt: new Date() }, ...(user && { user: { $ne: user._id } }) }],
  }).lean();
  return rows.map((r) => ({ index: r.seatIndex, status: r.status, heldUntil: r.heldUntil?.toISOString() ?? null }));
}

/**
 * Hold one seat, or return false if somebody else has it.
 *
 * The filter only matches a seat that is already mine or whose hold ran out.
 * If it matches nothing, upsert tries to insert a new document. For a free seat
 * that works. For a taken seat the unique index (event + seatIndex) refuses it
 * with error 11000. MongoDB does this in one step, so when two people click the
 * same seat at the same moment, exactly one of them gets it.
 */
async function holdOne(event, user, seatIndex, heldUntil) {
  const filter = { event: event._id, seatIndex, status: "held", $or: [{ user: user._id }, { heldUntil: { $lte: new Date() } }] };
  try {
    await SeatState.updateOne(filter, { $set: { user: user._id, heldUntil } }, { upsert: true });
    return true;
  } catch (err) {
    if (err.code === 11000) return false;
    throw err;
  }
}

/** Hold all the seats for 10 minutes, or none of them. */
export async function holdSeats(event, user, seats) {
  const venue = getVenue(event.venueId);
  const presold = presoldSeats(event);
  if (seats.some((i) => i >= venue.count)) throw new HttpError(400, "That seat doesn't exist");

  // Drop earlier holds for this event that aren't part of the new choice.
  await releaseSeats(event, user, seats);

  const heldUntil = new Date(Date.now() + HOLD_MINUTES * 60_000);
  const results = await Promise.all(seats.map(async (i) => ({ i, ok: !presold[i] && (await holdOne(event, user, i, heldUntil)) })));
  const taken = results.filter((r) => !r.ok).map((r) => r.i);
  if (taken.length) {
    await releaseSeats(event, user);
    throw new HttpError(409, taken.length === 1 ? "One of your seats was just taken" : `${taken.length} of your seats were just taken`, { taken });
  }
  announce(event, seats, "held", user._id, heldUntil.toISOString());
  return heldUntil;
}

/** Let go of this user's holds for an event, except the ones in `keep`. */
export async function releaseSeats(event, user, keep = []) {
  const filter = { event: event._id, user: user._id, status: "held", seatIndex: { $nin: keep } };
  const rows = await SeatState.find(filter).lean();
  if (!rows.length) return;
  await SeatState.deleteMany({ ...filter, _id: { $in: rows.map((r) => r._id) } });
  announce(event, rows.map((r) => r.seatIndex), "free", user._id);
}

const FEE_PER_TICKET = 30;
const GST_ON_FEE = 0.18;

/** The seats this user holds, priced from the database. The browser never sends a price. */
export async function quote(event, user) {
  const rows = await SeatState.find({ event: event._id, user: user._id, status: "held", heldUntil: { $gt: new Date() } })
    .sort("seatIndex")
    .lean();
  if (!rows.length) throw new HttpError(409, "Your hold ran out. Pick your seats again.");
  const venue = getVenue(event.venueId);
  const seats = rows.map((r) => {
    const info = seatInfo(venue, r.seatIndex);
    return { ...info, price: event.prices[info.category] };
  });
  const subtotal = seats.reduce((sum, s) => sum + s.price, 0);
  const fees = Math.round(seats.length * FEE_PER_TICKET * (1 + GST_ON_FEE));
  return { seats, subtotal, fees, total: subtotal + fees };
}

/** Turn a booking's held seats into sold ones. False if any hold ran out in the meantime. */
export async function sellSeats(booking) {
  const indexes = booking.seats.map((s) => s.index);
  const r = await SeatState.updateMany(
    { event: booking.event, user: booking.user, status: "held", seatIndex: { $in: indexes }, heldUntil: { $gt: new Date() } },
    { $set: { status: "sold", booking: booking._id }, $unset: { heldUntil: 1 } },
  );
  return r.modifiedCount === indexes.length;
}

export const freeBookingSeats = (booking) => SeatState.deleteMany({ booking: booking._id });
