import { Suspense } from "react";
import { notFound } from "next/navigation";
import { EVENTS, getEvent } from "@/lib/events";
import BookingExperience from "@/components/booking/BookingExperience";

export function generateStaticParams() {
  return EVENTS.filter((e) => !e.comingSoon).map((e) => ({ id: e.id }));
}

export async function generateMetadata(props: PageProps<"/event/[id]">) {
  const { id } = await props.params;
  const e = getEvent(id);
  return { title: e ? `${e.title} · Choose seats` : "Event not found" };
}

export default function EventPage(props: PageProps<"/event/[id]">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-[#060a13]" />}>
      <EventBooking params={props.params} />
    </Suspense>
  );
}

async function EventBooking({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEvent(id);
  if (!event || event.comingSoon) notFound();
  return <BookingExperience eventId={id} />;
}
