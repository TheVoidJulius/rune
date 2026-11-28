"use client";
import { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useBooking } from "@/lib/store";
import { seatInfo } from "@/lib/venue";

/** Where you are in the dive (stadium > stand > block > seat), with a way back up. */
export default function ModeBar() {
  const venue = useBooking((s) => s.venue)!;
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const focusStand = useBooking((s) => s.focusStand);
  const closeSeat = useBooking((s) => s.closeSeat);
  const viewSeat = useBooking((s) => s.viewSeat);
  const pano = useBooking((s) => s.pano);
  const { overview, focusStandAt, focus, closeup, back } = useBooking.getState();

  // Esc climbs back up one level, like closing a layer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || useBooking.getState().checkoutOpen) return;
      if (useBooking.getState().mode !== "overview") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [back]);

  const seat = mode === "seat" ? viewSeat : mode === "closeup" ? closeSeat : -1;
  const info = seat >= 0 ? seatInfo(venue, seat) : null;
  const section = focusSection >= 0 ? venue.sections[focusSection] : null;
  const crumbs: { label: string; go?: () => void }[] = [{ label: venue.name, go: mode === "overview" ? undefined : overview }];
  if (focusStand) crumbs.push({ label: focusStand, go: mode === "stand" ? undefined : () => focusStandAt(focusStand) });
  if (section && mode !== "stand") crumbs.push({ label: section.kind === "skybox" ? section.block : `Block ${section.block}`, go: mode === "section" ? undefined : () => focus(section.index) });
  if (info) crumbs.push({ label: `Row ${info.row}, Seat ${info.number}`, go: mode === "closeup" ? undefined : () => closeup(seat) });

  const hint =
    mode === "overview"
      ? "Pick a stand to fly in. Drag to turn, scroll to zoom."
      : mode === "stand"
        ? "Pick a block. Prices and free seats show as you hover."
        : mode === "section"
          ? "Tap a seat to pick it. We'll take you down to it."
          : mode === "closeup"
            ? "Your seat is lit up. See the view from it, or pick another."
            : pano
              ? `Rendered from the middle of ${section?.kind === "skybox" ? section.block : `block ${section?.block}`}, row ${pano.row}. Drag to look around.`
              : "Drag to look around.";

  return (
    <div className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4 max-md:top-[8.75rem] max-md:justify-start ${mode === "closeup" ? "max-md:hidden md:top-24" : "bottom-4 max-md:bottom-auto"}`}>
      <AnimatePresence mode="wait">
        <motion.nav
          key={`${mode}-${focusStand}-${focusSection}-${seat}-${pano ? 1 : 0}`}
          aria-label="Where you are in the stadium"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.2 }}
          className={`panel pointer-events-auto flex max-w-full items-center gap-3 py-2 pl-2 pr-4`}
        >
          {mode !== "overview" && (
            <button onClick={back} aria-label="Back one level" className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-dim transition-colors hover:bg-stand-2 hover:text-flood">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
          )}
          <div className={`min-w-0 ${mode === "overview" ? "pl-2" : ""}`}>
            <ol className="flex flex-wrap items-baseline gap-x-1.5">
              {crumbs.map((c, i) => (
                <li key={i} className="flex items-baseline gap-1.5">
                  {i > 0 && <span className="text-dim" aria-hidden>›</span>}
                  {c.go ? (
                    <button onClick={c.go} className="signage text-lg font-bold text-dim transition-colors hover:text-flood">
                      {c.label}
                    </button>
                  ) : (
                    <span className="signage text-xl font-bold" aria-current="location">
                      {c.label}
                    </span>
                  )}
                </li>
              ))}
            </ol>
            <div className="text-xs text-dim">{hint}</div>
          </div>
        </motion.nav>
      </AnimatePresence>
    </div>
  );
}
