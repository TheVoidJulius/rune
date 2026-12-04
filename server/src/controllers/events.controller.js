import { randomBytes } from "node:crypto";
import { Booking } from "../models/Booking.js";
import { Event } from "../models/Event.js";
import { SeatState } from "../models/SeatState.js";
import { cancelBookings } from "../services/bookings.js";
import { bus } from "../services/bus.js";
import { holdSeats, releaseSeats, takenSeats } from "../services/seats.js";
import { presoldSeats, toBitmap } from "../services/venues.js";
import { HttpError } from "../utils/HttpError.js";

// ---------------------------------------------------------------- middleware for /events/:slug
/** Loads the event named in the URL into req.event. */
export async function loadEvent(req, _res, next) {
  req.event = await Event.findOne({ slug: String(req.params.slug) });
  if (!req.event) throw new HttpError(404, "This event doesn't exist");
  next();
}

/** Organizers manage only their own events; admins manage all of them. */
export function requireEventOwner(req, _res, next) {
  if (req.user.role !== "admin" && !req.event.organizer.equals(req.user._id)) throw new HttpError(403, "This event belongs to another organizer");
  next();
}

export function requireOnSale(req, _res, next) {
  if (req.event.status !== "published") throw new HttpError(409, "This event was cancelled");
  if (req.event.date <= new Date()) throw new HttpError(409, "This event has already started");
  next();
}

// ---------------------------------------------------------------- everyone
export async function listEvents(req, res) {
  const filter = { status: "published", date: { $gt: new Date() } };
  if (typeof req.query.kind === "string") filter.kind = req.query.kind;
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    // Escape regex characters so the search is always treated as plain text.
    const text = new RegExp(req.query.q.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ title: text }, { subtitle: text }];
  }
  const events = await Event.find(filter).sort("date").limit(100);
  res.json({ events: events.map((e) => e.toClient()) });
}

export function getEvent(req, res) {
  res.json({ event: req.event.toClient() });
}

export async function getSeats(req, res) {
  res.json({ presold: toBitmap(presoldSeats(req.event)).toString("base64"), seats: await takenSeats(req.event, req.user) });
}

// ---------------------------------------------------------------- buyers
export async function hold(req, res) {
  const heldUntil = await holdSeats(req.event, req.user, req.body.seats);
  res.json({ heldUntil: heldUntil.toISOString() });
}

export async function release(req, res) {
  await releaseSeats(req.event, req.user);
  res.status(204).end();
}

// ---------------------------------------------------------------- organizers
const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");

/** Splits a title over two lines for the big lettering on cards. */
function headlineFor(title) {
  const versus = title.match(/^(.+?)\s+(vs?\.?\s+.+)$/i);
  if (versus) return [versus[1], versus[2]];
  const words = title.split(/\s+/);
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(" "), words.slice(half).join(" ")];
}

export async function createEvent(req, res) {
  const base = slugify(req.body.title) || "event";
  const slug = (await Event.exists({ slug: base })) ? `${base}-${randomBytes(3).toString("hex")}` : base;
  const event = await Event.create({ ...req.body, slug, headline: headlineFor(req.body.title), organizer: req.user._id });
  bus.emit("event.changed", { event });
  res.status(201).json({ event: event.toClient() });
}

export async function updateEvent(req, res) {
  const { event, body } = req;
  if (event.status !== "published") throw new HttpError(409, "A cancelled event can't be edited");
  if (body.venueId !== event.venueId && ((await SeatState.exists({ event: event._id })) || (await Booking.exists({ event: event._id })))) {
    throw new HttpError(409, "People have already booked seats, so the venue can't change", { fields: { venueId: "Seats are already booked here" } });
  }
  if (body.title !== event.title) event.headline = headlineFor(body.title);
  event.set(body);
  await event.save();
  bus.emit("event.changed", { event });
  res.json({ event: event.toClient() });
}

/** Calls the event off: every booking is cancelled and refunded, and the buyers are told. */
export async function cancelEvent(req, res) {
  // Close sales first, so nobody can book while the refunds run.
  const event = await Event.findOneAndUpdate({ _id: req.event._id, status: "published" }, { status: "cancelled" }, { returnDocument: "after" });
  if (!event) throw new HttpError(409, "This event is already cancelled");
  const cancelled = await cancelBookings({ event: event._id }, { byOrganizer: true });
  bus.emit("event.changed", { event });
  res.json({ event: event.toClient(), cancelledBookings: cancelled.length });
}

export async function deleteEvent(req, res) {
  if (await Booking.exists({ event: req.event._id })) throw new HttpError(409, "This event has bookings. Cancel it instead, so buyers are told and refunded.");
  if (await SeatState.exists({ event: req.event._id, heldUntil: { $gt: new Date() } })) throw new HttpError(409, "Someone is checking out right now. Try again in a few minutes.");
  await req.event.deleteOne();
  bus.emit("event.changed", { event: req.event });
  res.status(204).end();
}
