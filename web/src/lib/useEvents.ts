"use client";
import { useEffect, useState } from "react";
import { EVENTS, type EventItem } from "./events";
import { loadEvents, remoteEnabled } from "./remote";
import { getSocket } from "./socket";

/** Events on sale. The built-in fixtures show at once, then the server's list replaces them and stays live. */
export function useEvents(): EventItem[] {
  const [events, setEvents] = useState(EVENTS);
  useEffect(() => {
    if (!remoteEnabled) return;
    let alive = true;
    const load = () => loadEvents().then((e) => alive && setEvents(e)).catch(() => {});
    load();
    const socket = getSocket();
    socket.on("events:changed", load);
    return () => {
      alive = false;
      socket.off("events:changed", load);
    };
  }, []);
  return events;
}
