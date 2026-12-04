// The app's internal announcements. Controllers say what happened; listeners
// decide what to do about it (send an email, save a notification, tell browsers).
//
//   seats.changed      { event, seats, status, heldUntil, userId }
//   booking.confirmed  { booking }                (event and user populated)
//   booking.cancelled  { booking, byOrganizer }   (event and user populated)
//   event.changed      { event }
//   notification       { notification }
import { EventEmitter } from "node:events";

export const bus = new EventEmitter();
