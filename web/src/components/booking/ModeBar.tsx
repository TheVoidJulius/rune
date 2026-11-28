"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useBooking } from "@/lib/store";
import { seatInfo } from "@/lib/venue";

export default function ModeBar() {
  const venue = useBooking((s) => s.venue)!;
  const mode = useBooking((s) => s.mode);
  const focusSection = useBooking((s) => s.focusSection);
  const viewSeat = useBooking((s) => s.viewSeat);
  const overview = useBooking((s) => s.overview);
  const focus = useBooking((s) => s.focus);
  const pano = useBooking((s) => s.pano);

  let title = "Pick a block to zoom in";
  let hint = "Drag to turn the stadium, scroll to zoom.";
  if (mode === "section" && focusSection >= 0) {
    const s = venue.sections[focusSection];
    title = `Block ${s.block}, ${s.stand}`;
    hint = "Tap a seat to add it. Drag to look around.";
  } else if (mode === "seat" && viewSeat >= 0) {
    const i = seatInfo(venue, viewSeat);
    title = `View from Row ${i.row}, Seat ${i.number}`;
    hint = pano
      ? `Rendered from the middle of block ${i.section.block}, row ${pano.row}. Drag to look around.`
      : "Drag to look around.";
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4 max-md:bottom-auto max-md:top-[8.75rem] max-md:justify-start">
      <AnimatePresence mode="wait">
        <motion.div
          key={`${mode}-${focusSection}-${viewSeat}-${pano ? 1 : 0}`}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: 0.2 }}
          className="panel pointer-events-auto flex max-w-full items-center gap-3 py-2 pl-4 pr-2"
        >
          <div>
            <div className="signage text-xl font-bold">{title}</div>
            <div className="text-xs text-dim">{hint}</div>
          </div>
          {mode === "seat" && (
            <button onClick={() => focus(focusSection)} className="btn-quiet whitespace-nowrap">
              Back to block
            </button>
          )}
          {mode !== "overview" && (
            <button onClick={overview} className="btn-quiet whitespace-nowrap">
              Whole stadium
            </button>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
