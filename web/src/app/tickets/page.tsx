import SiteNav from "@/components/home/SiteNav";
import TicketList from "@/components/home/TicketList";

export const metadata = { title: "My tickets: Stadia" };

export default function TicketsPage() {
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-5 pb-24 pt-10 md:px-8 md:pt-16">
        <h1 className="signage text-7xl font-extrabold md:text-8xl">My tickets</h1>
        <p className="mt-3 max-w-md text-dim">Show each seat&apos;s code at the gate. Turn your screen brightness up for the scanner.</p>
        <TicketList />
      </main>
    </>
  );
}
