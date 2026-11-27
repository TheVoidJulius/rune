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
  let hint = "Drag to rotate · scroll to zoom";
  if (mode === "section" && focusSection >= 0) {
    const s = venue.sections[focusSection];
    title = `${s.stand} · Block ${s.block}`;
    hint = "Click seats to select · drag to look around";
  } else if (mode === "seat" && viewSeat >= 0) {
    const i = seatInfo(venue, viewSeat);
    title = `View from Row ${i.row}, Seat ${i.number}`;
    hint = pano
      ? `Photoreal render from the middle of Block ${i.section.block} (Row ${pano.row}) · drag to look around`
      : "Drag to look around";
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
          className="glass pointer-events-auto flex items-center gap-3 rounded-2xl py-2 pl-4 pr-2"
        >
          <div>
            <div className="text-sm font-semibold">{title}</div>
            <div className="text-[11px] text-white/50">{hint}</div>
          </div>
          {mode === "seat" && (
            <button onClick={() => focus(focusSection)} className="rounded-xl bg-white/10 px-3 py-2 text-sm transition hover:bg-white/15">
              Back to block
            </button>
          )}
          {mode !== "overview" && (
            <button onClick={overview} className="rounded-xl bg-white/10 px-3 py-2 text-sm transition hover:bg-white/15">
              Whole stadium
            </button>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
