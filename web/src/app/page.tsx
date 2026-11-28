import EventBrowser from "@/components/home/EventBrowser";
import FixtureHero from "@/components/home/FixtureHero";
import SeatViewHero, { type HeroSeat } from "@/components/home/SeatViewHero";
import SiteNav from "@/components/home/SiteNav";
import { EVENTS } from "@/lib/events";
import views from "../../public/views/index.json";

// One seat per price category, spread around the ground.
const PICKS = [
  { block: "L13", label: "L13", stand: "South Stand", tier: "Lower Tier", category: "Premium" },
  { block: "U05", label: "U5", stand: "North Stand", tier: "Upper Tier", category: "Gold" },
  { block: "L08", label: "L8", stand: "Pavilion End", tier: "Lower Tier", category: "Silver" },
  { block: "U16", label: "U16", stand: "Lakeview End", tier: "Upper Tier", category: "Bronze" },
] as const;

export default function Home() {
  const next = EVENTS.filter((e) => !e.comingSoon).sort((a, b) => a.date.localeCompare(b.date))[0];
  const riverside = EVENTS.find((e) => e.venueId === "riverside-oval")!;
  const index = views as Record<string, { row: string; seat: number }>;
  const seats: HeroSeat[] = PICKS.map((p) => ({ ...p, row: index[p.block].row, seat: index[p.block].seat, price: riverside.prices[p.category] }));

  return (
    <>
      <SiteNav />
      <main className="flex-1">
        <FixtureHero e={next} />
        <EventBrowser />
        <SeatViewHero seats={seats} />
        <div className="h-28 md:h-20" />
      </main>
    </>
  );
}
