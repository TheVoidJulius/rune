import Link from "next/link";
import TicketList from "@/components/home/TicketList";

export const metadata = { title: "My tickets · Stadia" };

export default function TicketsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-8">
      <Link href="/" className="text-sm text-white/60 hover:text-white">
        ← All events
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">My tickets</h1>
      <p className="mt-1 text-sm text-white/50">Show the QR code at the gate. Each seat has its own code.</p>
      <TicketList />
    </div>
  );
}
