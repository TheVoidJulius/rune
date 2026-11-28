"use client";
import OrderTicket from "@/components/ticket/OrderTicket";
import type { Order } from "@/lib/booking";

const SAMPLE: Order[] = [
  {
    id: "TIX-SAMPLE1",
    eventId: "harbour-cup-semi",
    eventTitle: "Harbour Cup Semi-final",
    eventDate: "2027-01-17T16:30:00+05:30",
    venue: "Harbour Park, Mumbai",
    seats: [
      { index: 5400, id: "107-H-22", label: "North Stand, Block 107, Row H, Seat 22", category: "Premium", price: 3200 },
      { index: 50570, id: "SB06-2-3", label: "North Stand, Skybox 6, Row 2, Seat 3", category: "VIP", price: 11250 },
    ],
    subtotal: 14450,
    fees: 71,
    total: 14521,
    name: "Test Fan",
    email: "fan@example.test",
    phone: "9876543210",
    paymentRef: "pay_test_sample",
    createdAt: "2026-11-28T12:00:00.000Z",
  },
  {
    id: "TIX-SAMPLE2",
    eventId: "comets-vs-hawks",
    eventTitle: "Coastal Comets vs Highland Hawks",
    eventDate: "2026-12-12T19:30:00+05:30",
    venue: "Riverside Oval, Pune",
    seats: [{ index: 120, id: "L05-H-27", label: "North Stand, Block L5, Row H, Seat 27", category: "Premium", price: 4500 }],
    subtotal: 4500,
    fees: 35,
    total: 4535,
    name: "Test Fan",
    email: "fan@example.test",
    phone: "9876543210",
    paymentRef: "pay_test_sample",
    createdAt: "2026-11-28T12:00:00.000Z",
  },
];

export default function TicketPreview() {
  return (
    <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {SAMPLE.flatMap((o) => o.seats.map((s) => <OrderTicket key={s.id} order={o} seat={s} />))}
    </div>
  );
}
