import SiteNav from "@/components/home/SiteNav";
import TicketList from "@/components/home/TicketList";

export const metadata = { title: "My tickets: Stadia" };

export default function TicketsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-cobalt [--color-dim:#d6defe]">
      <SiteNav active="tickets" />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-5 pb-32 pt-8 md:px-8 md:pt-12">
        <h1 className="signage text-[5.5rem] md:text-[8rem]">My tickets</h1>
        <p className="mt-3 max-w-md text-white/85">Slide a ticket to show its gate code. Each seat has its own.</p>
        <TicketList />
      </main>
    </div>
  );
}
