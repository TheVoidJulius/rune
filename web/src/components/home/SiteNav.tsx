import Link from "next/link";
import AccountMenu from "@/components/account/AccountMenu";
import ThemeToggle from "@/components/ThemeToggle";

/** Top bar on every page; on phones a floating pill nav sits at the bottom too. */
export default function SiteNav({ active = "home" }: { active?: "home" | "tickets" | "other" }) {
  return (
    <>
      <header className="relative z-20 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 pb-2 pt-5 md:px-8">
        <Link href="/" aria-label="Zen home" className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-score text-score-ink" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <ellipse cx="12" cy="12" rx="9" ry="6" />
              <ellipse cx="12" cy="12" rx="4.5" ry="2.6" />
            </svg>
          </span>
          <span className="signage text-[2rem]">Zen</span>
        </Link>
        <div className="flex items-center gap-2">
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          <Link href="/#fixtures" className={`press grid min-h-11 place-items-center rounded-full px-4 text-[0.95rem] font-semibold ${active === "home" ? "bg-stand" : "text-dim hover:text-flood"}`}>
            Fixtures
          </Link>
          <Link href="/tickets" className={`press grid min-h-11 place-items-center rounded-full px-4 text-[0.95rem] font-semibold ${active === "tickets" ? "bg-stand" : "text-dim hover:text-flood"}`}>
            My tickets
          </Link>
        </nav>
        <ThemeToggle />
        <AccountMenu />
        </div>
      </header>

      {/* phones: floating pill nav, thumb-reachable */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-4 z-40 flex justify-center md:hidden">
        <div className="flex items-center gap-1 rounded-full p-1.5 shadow-[0_18px_40px_-12px_rgba(3,8,40,0.9)] backdrop-blur-xl [background:color-mix(in_oklab,var(--color-stand)_82%,transparent)]">
          <NavIcon href="/" label="Fixtures" on={active === "home"}>
            <path d="M3 11l9-7 9 7v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z" />
          </NavIcon>
          <NavIcon href="/tickets" label="My tickets" on={active === "tickets"}>
            <path d="M3 8a2 2 0 002-2h14a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 00-2 2H5a2 2 0 00-2-2v-2a2 2 0 000-4z" />
            <path d="M14 6v12" strokeDasharray="2 2" />
          </NavIcon>
          <NavIcon href="/#search" label="Search fixtures" on={false}>
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </NavIcon>
        </div>
      </nav>
    </>
  );
}

function NavIcon({ href, label, on, children }: { href: string; label: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={on ? "page" : undefined}
      className={`grid h-12 w-14 place-items-center rounded-full transition-colors ${on ? "bg-flood text-ink" : "text-flood hover:bg-stand-2"}`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
        {children}
      </svg>
    </Link>
  );
}
