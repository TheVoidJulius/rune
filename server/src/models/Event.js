import mongoose from "mongoose";
import { getVenue, VENUE_IDS } from "../services/venues.js";

export const KINDS = ["cricket", "football", "concert"];
export const CATEGORIES = ["VIP", "Premium", "Gold", "Silver", "Bronze"];

const price = { type: Number, required: true, min: 1 };

const eventSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true }, // used in links: /event/<slug>
    kind: { type: String, enum: KINDS, required: true },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: "", trim: true },
    date: { type: Date, required: true },
    venueId: { type: String, enum: VENUE_IDS, required: true },
    prices: { VIP: price, Premium: price, Gold: price, Silver: price, Bronze: price },
    // Share of seats shown as already sold (demo events only; 0 for new events).
    demand: { type: Number, default: 0, min: 0, max: 0.95 },
    block: { type: String, default: "#ffd23f" }, // card colour
    headline: { type: [String], required: true }, // the title on two lines
    status: { type: String, enum: ["published", "cancelled"], default: "published" },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true },
);
eventSchema.index({ status: 1, date: 1 });

eventSchema.methods.toClient = function () {
  const venue = getVenue(this.venueId);
  const { VIP, Premium, Gold, Silver, Bronze } = this.prices;
  return {
    id: this.slug,
    kind: this.kind,
    title: this.title,
    subtitle: this.subtitle,
    date: this.date.toISOString(),
    venueId: this.venueId,
    venue: venue.name,
    city: venue.city,
    prices: { VIP, Premium, Gold, Silver, Bronze },
    demand: this.demand,
    block: this.block,
    headline: [...this.headline],
    status: this.status,
  };
};

export const Event = mongoose.model("Event", eventSchema);
