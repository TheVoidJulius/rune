"use client";
import { create } from "zustand";
import type { Category, Venue } from "./venue";
import type { EventItem } from "./events";
import { AVAILABLE, HELD, MAX_SEATS, SOLD, findBestSeats, initialStatuses } from "./booking";
import { presoldSeats } from "./seed";
import { remoteEnabled, statusFor, type SeatRow, type Snapshot } from "./remote";

/**
 * The dive: overview (aerial, stands) -> stand -> section (a block) -> closeup
 * (one seat, with its ticket) -> seat (the view from it).
 */
export type ViewMode = "overview" | "stand" | "section" | "closeup" | "seat";

interface BookingState {
  venue: Venue | null;
  event: EventItem | null;
  statuses: Uint8Array;
  statusVersion: number;
  selected: number[];
  hoverSeat: number;
  hoverSection: number;
  pointer: { x: number; y: number };
  mode: ViewMode;
  focusSection: number;
  focusStand: string | null;
  /** seat the camera has dived down to (closeup) */
  closeSeat: number;
  viewSeat: number;
  filter: Category | null;
  toast: { id: number; text: string } | null;
  viewers: number;
  checkoutOpen: boolean;
  /** photoreal panorama currently shown in seat view (rendered in Blender Cycles) */
  pano: { block: string; row: string; seat: number } | null;
  setPano: (p: BookingState["pano"]) => void;

  init: (venue: Venue, event: EventItem) => void;
  toggleSeat: (i: number) => void;
  removeSeat: (i: number) => void;
  clearSelection: () => void;
  setHover: (seat: number, section: number, x: number, y: number) => void;
  focus: (section: number) => void;
  focusStandAt: (stand: string) => void;
  closeup: (seat: number) => void;
  /** one level back up the dive */
  back: () => void;
  overview: () => void;
  viewFromSeat: (i: number) => void;
  setFilter: (c: Category | null) => void;
  bestAvailable: (n: number, c: Category | null) => void;
  simulateTick: () => void;
  /** Supabase: replace all statuses with a fresh load */
  applySnapshot: (snap: Snapshot) => void;
  /** Supabase: one seat changed (row null = freed). mine = this buyer's holder hash */
  applySeat: (index: number, row: SeatRow | null, mine: string) => void;
  setViewers: (n: number) => void;
  showToast: (text: string) => void;
  setCheckoutOpen: (open: boolean) => void;
  markSold: (seats: number[]) => void;
}

const heldUntil = new Map<number, number>();

export const useBooking = create<BookingState>((set, get) => ({
  venue: null,
  event: null,
  statuses: new Uint8Array(0),
  statusVersion: 0,
  selected: [],
  hoverSeat: -1,
  hoverSection: -1,
  pointer: { x: 0, y: 0 },
  mode: "overview",
  focusSection: -1,
  focusStand: null,
  closeSeat: -1,
  viewSeat: -1,
  filter: null,
  toast: null,
  viewers: 0,
  checkoutOpen: false,
  pano: null,
  setPano: (pano) => set({ pano }),

  init: (venue, event) => {
    heldUntil.clear();
    set({
      venue,
      event,
      // With Supabase the database has the same pre-sold seats; showing them
      // straight away avoids an empty stadium while live states load.
      statuses: remoteEnabled ? presoldSeats(venue.sections, venue.rowOf, venue.count, event.id, event.demand) : initialStatuses(venue, event.id, event.demand),
      statusVersion: 1,
      selected: [],
      hoverSeat: -1,
      hoverSection: -1,
      mode: "overview",
      focusSection: -1,
      focusStand: null,
      closeSeat: -1,
      viewSeat: -1,
      filter: null,
      checkoutOpen: false,
      viewers: remoteEnabled ? 1 : 120 + Math.round(event.demand * 400),
    });
  },

  toggleSeat: (i) => {
    const { statuses, selected, venue } = get();
    if (!venue) return;
    if (selected.includes(i)) {
      set({ selected: selected.filter((s) => s !== i) });
      return;
    }
    if (statuses[i] !== AVAILABLE) {
      get().showToast(statuses[i] === SOLD ? "That seat is already sold" : "Someone is checking out with that seat");
      return;
    }
    if (selected.length >= MAX_SEATS) {
      get().showToast(`You can book up to ${MAX_SEATS} seats per order`);
      return;
    }
    set({ selected: [...selected, i] });
  },

  removeSeat: (i) => set({ selected: get().selected.filter((s) => s !== i) }),
  clearSelection: () => set({ selected: [] }),

  setHover: (seat, section, x, y) => {
    const s = get();
    if (s.hoverSeat === seat && s.hoverSection === section) {
      if (seat !== -1) set({ pointer: { x, y } });
      return;
    }
    set({ hoverSeat: seat, hoverSection: section, pointer: { x, y } });
  },

  focus: (section) => {
    const v = get().venue;
    set({
      mode: "section",
      focusSection: section,
      focusStand: v ? v.sections[section].stand : null,
      closeSeat: -1,
      viewSeat: -1,
      hoverSeat: -1,
      hoverSection: -1,
    });
  },
  focusStandAt: (stand) =>
    set({ mode: "stand", focusStand: stand, focusSection: -1, closeSeat: -1, viewSeat: -1, hoverSeat: -1, hoverSection: -1 }),
  closeup: (seat) => {
    const v = get().venue;
    if (!v) return;
    const section = v.sectionOf[seat];
    set({ mode: "closeup", closeSeat: seat, focusSection: section, focusStand: v.sections[section].stand, viewSeat: -1, hoverSeat: -1 });
  },
  back: () => {
    const { mode, focusSection, focusStand, closeSeat } = get();
    if (mode === "seat") {
      if (closeSeat >= 0) get().closeup(closeSeat);
      else get().focus(focusSection);
    } else if (mode === "closeup") get().focus(focusSection);
    else if (mode === "section" && focusStand) get().focusStandAt(focusStand);
    else get().overview();
  },
  overview: () => set({ mode: "overview", focusSection: -1, focusStand: null, closeSeat: -1, viewSeat: -1 }),
  viewFromSeat: (i) => {
    const v = get().venue;
    if (!v) return;
    const section = v.sectionOf[i];
    set({ mode: "seat", viewSeat: i, focusSection: section, focusStand: v.sections[section].stand, hoverSeat: -1, hoverSection: -1 });
  },
  setFilter: (c) => set({ filter: get().filter === c ? null : c }),

  bestAvailable: (n, c) => {
    const { venue, statuses, selected } = get();
    if (!venue) return;
    const seats = findBestSeats(venue, statuses, n, c, new Set(selected));
    if (!seats) {
      get().showToast(`No ${n} seats together${c ? ` in ${c}` : ""}. Try fewer seats or another category.`);
      return;
    }
    set({ selected: seats });
    get().closeup(seats[Math.floor(seats.length / 2)]);
  },

  // Expire other buyers' holds. Without Supabase, also fake live traffic:
  // other buyers hold seats and some of them buy.
  simulateTick: () => {
    const { venue, statuses, selected, statusVersion, viewers } = get();
    if (!venue) return;
    const now = Date.now();
    const mine = new Set(selected);
    let changed = false;
    for (const [i, until] of heldUntil) {
      if (until < now) {
        statuses[i] = !remoteEnabled && Math.random() < 0.6 ? SOLD : AVAILABLE;
        heldUntil.delete(i);
        changed = true;
      }
    }
    if (remoteEnabled) {
      if (changed) set({ statusVersion: statusVersion + 1 });
      return;
    }
    const bursts = 1 + Math.floor(Math.random() * 3);
    for (let b = 0; b < bursts; b++) {
      const start = Math.floor(Math.random() * venue.count);
      const n = 1 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const i = start + k;
        if (i >= venue.count || statuses[i] !== AVAILABLE || mine.has(i)) continue;
        statuses[i] = HELD;
        heldUntil.set(i, now + 6000 + Math.random() * 14000);
        changed = true;
      }
    }
    const drift = Math.round((Math.random() - 0.5) * 12);
    set({ viewers: Math.max(40, viewers + drift), ...(changed ? { statusVersion: statusVersion + 1 } : {}) });
  },

  applySnapshot: ({ statuses, heldUntil: held }) => {
    const { venue, selected, statusVersion } = get();
    if (!venue || statuses.length !== venue.count) return;
    heldUntil.clear();
    for (const [i, t] of held) heldUntil.set(i, t);
    const keep = selected.filter((i) => statuses[i] === AVAILABLE);
    set({ statuses, statusVersion: statusVersion + 1, selected: keep });
    if (keep.length < selected.length) get().showToast("Some of your seats were just taken by another fan");
  },

  applySeat: (index, row, mine) => {
    const { venue, statuses, selected, statusVersion } = get();
    if (!venue || index < 0 || index >= venue.count) return;
    const st = row ? statusFor(row, mine) : AVAILABLE;
    // a deleted row frees the seat unless it was sold before launch; the
    // pre-sold bitmap never changes, so a sold seat stays sold
    if (!row && statuses[index] === SOLD && !heldUntil.has(index)) return;
    if (st === HELD) heldUntil.set(index, Date.parse(row!.held_until!));
    else heldUntil.delete(index);
    if (statuses[index] === st) return;
    statuses[index] = st;
    const patch: Partial<BookingState> = { statusVersion: statusVersion + 1 };
    // (a seat you just bought comes back as sold with your own hash: no toast)
    if (st !== AVAILABLE && selected.includes(index) && row?.holder_hash !== mine) {
      patch.selected = selected.filter((i) => i !== index);
      get().showToast("A seat you picked was just taken by another fan");
    }
    set(patch);
  },

  setViewers: (n) => set({ viewers: Math.max(1, n) }),

  showToast: (text) => set({ toast: { id: Date.now(), text } }),
  setCheckoutOpen: (open) => set({ checkoutOpen: open }),
  markSold: (seats) => {
    const { statuses, statusVersion } = get();
    for (const i of seats) statuses[i] = SOLD;
    set({ statusVersion: statusVersion + 1, selected: [] });
  },
}));
