import EventBrowser from "@/components/home/EventBrowser";
import SiteNav from "@/components/home/SiteNav";
import StadiumHero from "@/components/home/StadiumHero";

export default function Home() {
  return (
    <>
      <SiteNav />
      <main className="flex-1">
        <StadiumHero />
        <EventBrowser />
        <div className="h-16 md:h-6" />
      </main>
    </>
  );
}
