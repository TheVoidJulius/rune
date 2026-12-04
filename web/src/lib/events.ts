import type { Category, VenueId } from "./venue";

export type EventKind = "cricket" | "concert" | "football";

export interface EventItem {
  id: string;
  kind: EventKind;
  title: string;
  subtitle: string;
  date: string; // ISO, local IST
  venueId: VenueId;
  venue: string;
  city: string;
  prices: Record<Category, number>;
  demand: number; // share of seats already sold, 0..1
  gradient: [string, string];
  /** solid block colour for this fixture's card and ticket art */
  block: string;
  /** the matchup set big, two lines: e.g. ["Comets", "vs Hawks"] */
  headline: [string, string];
  comingSoon?: boolean;
  status?: "published" | "cancelled"; // from the API
}

// Fictional teams and artists. The API is seeded with the same list (server/data/events.json).
export const EVENTS: EventItem[] = [
  {
    id: "comets-vs-hawks",
    kind: "cricket",
    title: "Coastal Comets vs Highland Hawks",
    subtitle: "T20 League, match 14. Day/night game.",
    date: "2026-12-12T19:30:00+05:30",
    venueId: "riverside-oval",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { VIP: 13500, Premium: 4500, Gold: 2500, Silver: 1200, Bronze: 650 },
    demand: 0.58,
    gradient: ["#1e3a8a", "#0ea5e9"],
    block: "#ffd23f",
    headline: ["Comets", "vs Hawks"],
  },
  {
    id: "test-day-1",
    kind: "cricket",
    title: "Second Test, Day 1",
    subtitle: "Coastal Comets vs Highland Hawks, first of five days.",
    date: "2026-12-20T09:30:00+05:30",
    venueId: "riverside-oval",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { VIP: 6600, Premium: 2200, Gold: 1400, Silver: 800, Bronze: 400 },
    demand: 0.31,
    gradient: ["#064e3b", "#22c55e"],
    block: "#8ee07a",
    headline: ["Second Test", "Day one"],
  },
  {
    id: "neon-skyline-live",
    kind: "concert",
    title: "Neon Skyline",
    subtitle: "Stadium tour 2027. Doors open at 5 pm.",
    date: "2027-01-09T19:00:00+05:30",
    venueId: "riverside-oval",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { VIP: 23997, Premium: 7999, Gold: 4999, Silver: 2999, Bronze: 1499 },
    demand: 0.72,
    gradient: ["#701a75", "#f43f5e"],
    block: "#ff86c8",
    headline: ["Neon", "Skyline"],
  },
  {
    id: "finals-night",
    kind: "cricket",
    title: "League Final",
    subtitle: "T20 League final. Day/night game.",
    date: "2027-01-24T19:30:00+05:30",
    venueId: "riverside-oval",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { VIP: 25500, Premium: 8500, Gold: 4500, Silver: 2200, Bronze: 1100 },
    demand: 0.84,
    gradient: ["#7c2d12", "#f59e0b"],
    block: "#ff5a36",
    headline: ["League", "Final"],
  },
  {
    id: "derby-day",
    kind: "football",
    title: "City Derby",
    subtitle: "Harbour Park's first derby night. Kick-off 8 pm.",
    date: "2027-02-07T20:00:00+05:30",
    venueId: "harbour-park",
    venue: "Harbour Park",
    city: "Mumbai",
    prices: { VIP: 10500, Premium: 3500, Gold: 2000, Silver: 1000, Bronze: 500 },
    demand: 0.4,
    gradient: ["#312e81", "#6366f1"],
    block: "#6ec8ff",
    headline: ["City", "Derby"],
  },
  {
    id: "harbour-cup-semi",
    kind: "football",
    title: "Harbour Cup Semi-final",
    subtitle: "Late-afternoon kick-off at 4:30 pm.",
    date: "2027-01-17T16:30:00+05:30",
    venueId: "harbour-park",
    venue: "Harbour Park",
    city: "Mumbai",
    prices: { VIP: 11250, Premium: 3200, Gold: 1800, Silver: 900, Bronze: 450 },
    demand: 0.52,
    gradient: ["#7c2d12", "#ef4444"],
    block: "#b79cff",
    headline: ["Harbour Cup", "Semi-final"],
  },
];

export function getEvent(id: string): EventItem | undefined {
  return EVENTS.find((e) => e.id === id);
}

export const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export function formatEventDate(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-IN", { day: "2-digit", timeZone: "Asia/Kolkata" }),
    month: d.toLocaleDateString("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).toUpperCase(),
    weekday: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" }),
    weekdayLong: d.toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" }),
    monthLong: d.toLocaleDateString("en-IN", { month: "long", timeZone: "Asia/Kolkata" }),
    time: d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
    full: d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }),
  };
}

/** Day games are shown in golden-hour sun, evening games under floodlights. */
export function lightingFor(e: EventItem): "day" | "night" {
  const hour = Number(new Date(e.date).toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  return hour < 18 ? "day" : "night";
}

/** Stadium cut-out rendered in Blender, used as the fixture's art. */
export function artFor(e: { venueId: VenueId }) {
  return `/art/${e.venueId}.webp`;
}
