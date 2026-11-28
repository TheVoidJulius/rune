import type { Category } from "./venue";

export type EventKind = "cricket" | "concert" | "football";

export interface EventItem {
  id: string;
  kind: EventKind;
  title: string;
  subtitle: string;
  date: string; // ISO, local IST
  venue: string;
  city: string;
  prices: Record<Category, number>;
  demand: number; // share of seats already sold, 0..1
  gradient: [string, string];
  comingSoon?: boolean;
}

// Fictional teams and artists: replace with real data from the database later.
export const EVENTS: EventItem[] = [
  {
    id: "comets-vs-hawks",
    kind: "cricket",
    title: "Coastal Comets vs Highland Hawks",
    subtitle: "T20 League, match 14. Day/night game.",
    date: "2026-12-12T19:30:00+05:30",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { Premium: 4500, Gold: 2500, Silver: 1200, Bronze: 650 },
    demand: 0.58,
    gradient: ["#1e3a8a", "#0ea5e9"],
  },
  {
    id: "test-day-1",
    kind: "cricket",
    title: "Second Test, Day 1",
    subtitle: "Coastal Comets vs Highland Hawks, first of five days.",
    date: "2026-12-20T09:30:00+05:30",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { Premium: 2200, Gold: 1400, Silver: 800, Bronze: 400 },
    demand: 0.31,
    gradient: ["#064e3b", "#22c55e"],
  },
  {
    id: "neon-skyline-live",
    kind: "concert",
    title: "Neon Skyline",
    subtitle: "Stadium tour 2027. Doors open at 5 pm.",
    date: "2027-01-09T19:00:00+05:30",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { Premium: 7999, Gold: 4999, Silver: 2999, Bronze: 1499 },
    demand: 0.72,
    gradient: ["#701a75", "#f43f5e"],
  },
  {
    id: "finals-night",
    kind: "cricket",
    title: "League Final",
    subtitle: "T20 League final. Day/night game.",
    date: "2027-01-24T19:30:00+05:30",
    venue: "Riverside Oval",
    city: "Pune",
    prices: { Premium: 8500, Gold: 4500, Silver: 2200, Bronze: 1100 },
    demand: 0.84,
    gradient: ["#7c2d12", "#f59e0b"],
  },
  {
    id: "derby-day",
    kind: "football",
    title: "City Derby",
    subtitle: "Seat booking opens once Harbour Park is mapped in 3D.",
    date: "2027-02-07T20:00:00+05:30",
    venue: "Harbour Park",
    city: "Mumbai",
    prices: { Premium: 3500, Gold: 2000, Silver: 1000, Bronze: 500 },
    demand: 0.4,
    gradient: ["#312e81", "#6366f1"],
    comingSoon: true,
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
