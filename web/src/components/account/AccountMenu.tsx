"use client";
// Top bar: a log in link, or the bell and the account menu.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { remoteEnabled } from "@/lib/api";

export default function AccountMenu() {
  const { user, ready, notices, init, logout, markRead } = useAccount();
  const [open, setOpen] = useState<"bell" | "me" | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!remoteEnabled || !ready) return null;
  if (!user) return <Link href="/login" className="press grid min-h-11 place-items-center rounded-full bg-score px-4 text-[0.95rem] font-bold text-score-ink">Log in</Link>;

  const unread = notices.filter((n) => !n.read).length;
  const item = "block w-full rounded-[12px] px-3 py-2.5 text-left text-sm font-medium hover:bg-stand-2";
  return (
    <div ref={box} className="relative flex items-center gap-2">
      <button
        onClick={() => { setOpen(open === "bell" ? null : "bell"); markRead(); }}
        aria-expanded={open === "bell"}
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        className="relative grid h-10 w-10 place-items-center rounded-full bg-stand hover:bg-stand-2"
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 10a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7M10 20.5a2.2 2.2 0 004 0" />
        </svg>
        {unread > 0 && <span className="tabular absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-score px-1 text-xs font-bold text-score-ink">{unread}</span>}
      </button>
      <button onClick={() => setOpen(open === "me" ? null : "me")} aria-expanded={open === "me"} aria-label="Your account" className="grid h-10 w-10 place-items-center rounded-full bg-flood font-bold text-ink">
        {user.name[0].toUpperCase()}
      </button>
      {open === "bell" && (
        <div className="panel scroll-thin absolute right-0 top-12 z-50 max-h-96 w-[min(20rem,calc(100vw-2.5rem))] overflow-y-auto p-2">
          {notices.length === 0 && <p className="px-3 py-2.5 text-sm text-dim">Booking updates will show up here.</p>}
          {notices.map((n) => <Link key={n.id} href={n.link} onClick={() => setOpen(null)} className={item}>{n.text}</Link>)}
        </div>
      )}
      {open === "me" && (
        <div className="panel absolute right-0 top-12 z-50 w-60 p-2">
          <p className="truncate px-3 pt-2 text-sm font-bold">{user.name}</p>
          <p className="truncate px-3 pb-2 text-xs text-dim">{user.email}</p>
          <Link href="/tickets" className={item}>My tickets</Link>
          {user.role !== "user" && <Link href="/organizer" className={item}>Manage events</Link>}
          <button onClick={() => { setOpen(null); logout(); }} className={item}>Log out</button>
        </div>
      )}
    </div>
  );
}
