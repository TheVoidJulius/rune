"use client";
// Switches between the blue (cobalt) and dark looks. The choice is saved in
// this browser and applied before paint by the script in app/layout.tsx.
import { useEffect, useState } from "react";

export type Theme = "blue" | "dark";
export const THEME_KEY = "zen.theme";
const META = { blue: "#0b1650", dark: "#0b0c0f" };

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>("blue");

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "blue");
  }, []);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "blue" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", META[next]);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  };

  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to the blue theme" : "Switch to the dark theme"}
      title={dark ? "Blue theme" : "Dark theme"}
      className={`grid h-10 w-10 place-items-center rounded-full bg-stand text-flood transition-colors hover:bg-stand-2 ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        {dark ? (
          // sun: go back to the brighter blue look
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
          </>
        ) : (
          <path d="M20.5 14.2A8.5 8.5 0 019.8 3.5a8.5 8.5 0 1010.7 10.7z" />
        )}
      </svg>
    </button>
  );
}
