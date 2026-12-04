"use client";
// A bought seat as a paper ticket. Slide to show the scannable code
// full-screen; the code can also be saved as an image.
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import type { Order } from "@/lib/booking";
import { artFor, formatEventDate, getEvent } from "@/lib/events";
import { PaperTicket, SlideToReveal } from "./PaperTicket";

/** Splits "North Stand, Block L5, Row H, Seat 27" (or the older "·" form) into parts. */
export function seatParts(label: string) {
  const m = label.match(/^(.*?)\s*[·,]\s*(Block \S+|Skybox \d+)\s*[·,]\s*Row (\S+)\s*[·,]\s*Seat (\d+)/);
  return m ? { stand: m[1], block: m[2].replace(/^Block /, ""), skybox: m[2].startsWith("Skybox"), row: m[3], seat: m[4] } : null;
}

export default function OrderTicket({ order, seat }: { order: Order; seat: Order["seats"][number] }) {
  const [open, setOpen] = useState(false);
  const qrWrap = useRef<HTMLDivElement>(null);
  const event = getEvent(order.eventId);
  const d = formatEventDate(order.eventDate);
  const p = seatParts(seat.label);
  const code = `${order.id}|${seat.id}`;

  const download = () => {
    const svg = qrWrap.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zen-${order.id}-${seat.id}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PaperTicket
        art={artFor({ venueId: order.venueId ?? event?.venueId ?? "riverside-oval" })}
        artBg={order.eventBlock ?? event?.block ?? "#ffd23f"}
        title={order.eventTitle}
        subtitle={p ? `${order.venue}, ${p.stand}` : order.venue}
        fields={[
          { label: "Date", value: `${d.weekday} ${Number(d.day)} ${d.month.charAt(0) + d.month.slice(1).toLowerCase()}` },
          { label: "Time", value: d.time, align: "end" },
          { label: p?.skybox ? "Box" : "Block", value: p ? (p.skybox ? p.block : p.block) : "" },
          { label: "Seat", value: p ? `Row ${p.row}, seat ${p.seat}` : seat.label, align: "end" },
        ]}
        code={`${order.id}-${seat.id}`}
        footer={<SlideToReveal label="Show QR code" onReveal={() => setOpen(true)} />}
      />

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`Gate code for ${seat.label}`}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-cobalt p-6 text-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          >
            <button onClick={() => setOpen(false)} autoFocus aria-label="Back to ticket" className="absolute left-5 top-5 grid h-12 w-12 place-items-center rounded-full bg-white/15 transition-colors hover:bg-white/25">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <p className="signage text-5xl">Gate code</p>
            <p className="mt-2 text-center text-white/80">
              {p ? `${p.stand}, ${p.skybox ? p.block : `block ${p.block}`}, row ${p.row}, seat ${p.seat}` : seat.label}
            </p>
            <motion.div
              ref={qrWrap}
              className="mt-8 rounded-[32px] bg-white p-6"
              initial={{ scale: 0.85, rotate: -4 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", damping: 18, stiffness: 220 }}
            >
              <QRCodeSVG value={code} size={260} bgColor="#ffffff" fgColor="#0b1650" level="M" />
            </motion.div>
            <p className="mt-6 max-w-xs text-center text-sm text-white/75">Turn your screen brightness up and hold the code flat to the gate scanner.</p>
            <button onClick={download} className="mt-6 flex items-center gap-3 rounded-full bg-ink py-2 pl-2 pr-5 font-semibold">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-score text-score-ink" aria-hidden>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
              </span>
              Save the code
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
