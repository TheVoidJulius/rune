import { Router } from "express";
import { checkout, createBooking } from "../controllers/bookings.controller.js";
import * as events from "../controllers/events.controller.js";
import { attendees, checkIn } from "../controllers/organizer.controller.js";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { bookingSchema, checkInSchema, eventSchema, holdSchema } from "./schemas.js";

const { loadEvent, requireEventOwner, requireOnSale } = events;
const organizer = [requireAuth, requireRole("organizer", "admin")];
const owner = [...organizer, loadEvent, requireEventOwner]; // may change this event
const buyer = [requireAuth, loadEvent, requireOnSale]; // may book this event

export const eventRoutes = Router()
  // everyone
  .get("/", events.listEvents)
  .get("/:slug", loadEvent, events.getEvent)
  .get("/:slug/seats", optionalAuth, loadEvent, events.getSeats)
  // logged-in buyers
  .post("/:slug/hold", buyer, validate(holdSchema), events.hold)
  .delete("/:slug/hold", requireAuth, loadEvent, events.release)
  .post("/:slug/checkout", buyer, checkout)
  // makeBooking checks the event itself, because by now the buyer has paid and may need a refund
  .post("/:slug/bookings", requireAuth, loadEvent, validate(bookingSchema), createBooking)
  // organizers (their own events) and admins (all events)
  .post("/", organizer, validate(eventSchema), events.createEvent)
  .put("/:slug", owner, validate(eventSchema), events.updateEvent)
  .post("/:slug/cancel", owner, events.cancelEvent)
  .delete("/:slug", owner, events.deleteEvent)
  .get("/:slug/attendees", owner, attendees)
  .post("/:slug/check-in", owner, validate(checkInSchema), checkIn);
