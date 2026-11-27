import Link from "next/link";
import EventBrowser from "@/components/home/EventBrowser";

export default function Home() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_at_top,rgba(255,46,99,0.22),transparent_60%)]" />
      <div className="pointer-events-none absolute -right-40 top-40 h-[420px] w-[420px] rounded-full bg-sky-500/10 blur-3xl" />

      <nav className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#ff2e63] text-sm font-bold">S</span>
          Stadia
        </Link>
        <Link href="/tickets" className="rounded-xl bg-white/5 px-4 py-2 text-sm transition hover:bg-white/10">
          My tickets
        </Link>
      </nav>

      <header className="relative z-10 mx-auto max-w-6xl px-5 pb-10 pt-10 md:pt-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ff7a9a]">Pick your seat in 3D</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight md:text-6xl">
          See the view before you buy the seat.
        </h1>
        <p className="mt-4 max-w-xl text-base text-white/60 md:text-lg">
          Fly around the stadium, choose your exact seat, and check the view from it in first person. Then pay in seconds.
        </p>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-5 pb-24">
        <EventBrowser />
      </main>
    </div>
  );
}
