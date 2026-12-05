"use client";
// Log in and sign up. Beside the form, a real seat view you can drag around,
// so the reason to make an account is on screen the whole time.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";
import SiteNav from "@/components/home/SiteNav";
import Panorama from "@/components/home/Panorama";
import { useAccount } from "@/lib/account";
import { remoteEnabled } from "@/lib/api";
import AuthForm from "./AuthForm";

/** Only ever go back to a page of this site. */
function nextPage() {
  const next = new URLSearchParams(location.search).get("next") ?? "/";
  return /^\/(?![/\\])/.test(next) ? next : "/";
}

// Riverside Oval blocks with a night view, and where they are
const VIEWS = [
  { id: "L13", place: "South Stand, block L13" },
  { id: "U05", place: "North Stand, block U5" },
  { id: "L08", place: "Pavilion End, block L8" },
  { id: "U14", place: "South Stand, block U14" },
];

export default function AccountPage({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const user = useAccount((s) => s.user);
  const reduce = useReducedMotion();
  const [view, setView] = useState<(typeof VIEWS)[number] & { row?: string; seat?: number }>(VIEWS[0]);

  useEffect(() => {
    if (user) router.replace(nextPage());
  }, [user, router]);

  // a different seat each visit, with its real row and seat number
  useEffect(() => {
    const pick = VIEWS[Math.floor(Math.random() * VIEWS.length)];
    fetch("/views/index.json")
      .then((r) => r.json() as Promise<Record<string, { row: string; seat: number }>>)
      .then((index) => setView({ ...pick, ...index[pick.id] }))
      .catch(() => setView(pick));
  }, []);

  return (
    <>
      <SiteNav active="other" />
      <main className="mx-auto grid w-full max-w-[1240px] flex-1 gap-10 px-5 pb-32 pt-8 md:px-8 md:pt-12 lg:grid-cols-[420px_1fr] lg:items-start lg:gap-16">
        <div>
          <h1 className="signage text-[4.5rem] md:text-[5.5rem]">{mode === "login" ? "Log in" : "Join Zen"}</h1>
          <p className="mt-2 text-dim">{mode === "login" ? "Your tickets and bookings are waiting." : "Book seats, keep your tickets, and get your booking emails."}</p>
          <div className="mt-8">
            {remoteEnabled ? <AuthForm start={mode} /> : <p className="text-dim">This is the demo version of Zen. You can book without an account, and your tickets are kept in this browser.</p>}
          </div>
        </div>

        <figure className="relative isolate hidden h-[min(70svh,640px)] overflow-hidden rounded-[32px] bg-stand lg:block">
          <Panorama src={`/views/${view.id}.jpg`} drift={!reduce} label={`The view from ${view.place}. Drag to look around.`} />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-night/90 to-transparent" />
          <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 p-7">
            <p className="signage text-[3.2rem] text-score">{view.row ? `Row ${view.row}, seat ${view.seat}` : view.place}</p>
            <p className="mt-1 text-flood/85">The real view from {view.place} at Riverside Oval. Drag it to look around.</p>
          </figcaption>
        </figure>
      </main>
    </>
  );
}
