// Dev-only: sample tickets for reviewing the ticket design without buying.
import { notFound } from "next/navigation";
import SiteNav from "@/components/home/SiteNav";
import TicketPreview from "./TicketPreview";

export default function DevTickets() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-screen flex-col bg-cobalt">
      <SiteNav active="tickets" />
      <main className="mx-auto w-full max-w-[1240px] flex-1 px-5 pb-32 pt-8 md:px-8">
        <h1 className="signage text-[5.5rem] md:text-[8rem]">Ticket preview</h1>
        <TicketPreview />
      </main>
    </div>
  );
}
