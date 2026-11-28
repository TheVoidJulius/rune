import Link from "next/link";

export default function SiteNav({ overlay = false }: { overlay?: boolean }) {
  return (
    <nav className={`${overlay ? "absolute inset-x-0 top-0 z-20" : "relative"} mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 md:px-8`}>
      <Link href="/" className="signage text-3xl font-extrabold">
        Stadia
      </Link>
      <div className="flex items-center gap-2">
        {overlay && (
          <a href="#fixtures" className="hidden px-3 py-2 text-sm text-flood/85 hover:text-flood sm:block">
            Fixtures
          </a>
        )}
        <Link href="/tickets" className="btn-quiet bg-night/40 backdrop-blur">
          My tickets
        </Link>
      </div>
    </nav>
  );
}
