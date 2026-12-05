"use client";
import { useEffect, useRef } from "react";

/**
 * Equirectangular panorama shown as a wrapping strip around the horizon.
 * The middle column faces the pitch; dragging (or a slow drift) pans it.
 */
export default function Panorama({ src, drift, label = "360 degree view from the seat, looking at the pitch" }: { src: string; drift: boolean; label?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const x = useRef(0);
  const drag = useRef<{ start: number; from: number } | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      if (drift && !drag.current) x.current -= dt * 0.012;
      if (el.current) el.current.style.backgroundPositionX = `calc(50% + ${x.current}px)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [drift]);

  return (
    <div
      ref={el}
      role="img"
      aria-label={label}
      className="absolute inset-0 cursor-grab touch-pan-y [--pano-y:72%] [--pano-zoom:125%] active:cursor-grabbing md:[--pano-y:58%] md:[--pano-zoom:165%]"
      style={{
        backgroundImage: `url(${src})`,
        // taller than the box so the strip stays near the horizon, where the projection looks natural
        backgroundSize: "auto var(--pano-zoom)",
        backgroundPositionY: "var(--pano-y)",
        backgroundRepeat: "repeat-x",
      }}
      onPointerDown={(e) => {
        drag.current = { start: e.clientX, from: x.current };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (drag.current) x.current = drag.current.from + (e.clientX - drag.current.start) * 1.4;
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    />
  );
}
