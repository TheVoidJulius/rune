"use client";
import { useState } from "react";
import Field from "@/components/Field";
import { FixtureRow } from "@/components/home/EventBrowser";
import { api, type ApiError } from "@/lib/api";
import type { EventItem, EventKind } from "@/lib/events";
import { CATEGORIES, VENUES, type Category, type VenueId } from "@/lib/venue";

const KINDS: [EventKind, string][] = [["cricket", "Cricket"], ["football", "Football"], ["concert", "Concert"]];
const COLOURS = ["#ffd23f", "#8ee07a", "#ff86c8", "#ff5a36", "#6ec8ff", "#b79cff"];
const START: Record<Category, number> = { VIP: 9000, Premium: 3000, Gold: 1800, Silver: 900, Bronze: 450 };

/** The date as typed into the form is always Indian time, wherever the organizer is. */
const toInput = (iso: string) => new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 16);

export default function EventForm({ event, onDone }: { event?: EventItem; onDone: () => void }) {
  const [form, setForm] = useState({
    title: event?.title ?? "",
    subtitle: event?.subtitle ?? "",
    kind: event?.kind ?? ("cricket" as EventKind),
    venueId: event?.venueId ?? ("riverside-oval" as VenueId),
    date: event ? toInput(event.date) : "",
    block: event?.block ?? COLOURS[0],
  });
  const [prices, setPrices] = useState(() => Object.fromEntries(CATEGORIES.map((c) => [c, String((event?.prices ?? START)[c])])) as Record<Category, string>);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof form>(key: K) => (v: (typeof form)[K]) => setForm({ ...form, [key]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (form.title.trim().length < 3) found.title = "Enter a title";
    if (!form.date) found.date = "Choose a date and time";
    for (const c of CATEGORIES) if (!/^[1-9]\d*$/.test(prices[c].trim())) found[`prices.${c}`] = "Enter whole rupees";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const body = { ...form, date: `${form.date}:00+05:30`, prices: Object.fromEntries(CATEGORIES.map((c) => [c, Number(prices[c])])) };
      await (event ? api("PUT", `/events/${event.id}`, body) : api("POST", "/events", body));
      onDone();
    } catch (err) {
      const { message, fields } = err as ApiError;
      setErrors(Object.keys(fields ?? {}).length ? fields : { form: message });
      setBusy(false);
    }
  };

  // what fans will see on the fixtures board, updated as the form changes
  const venue = VENUES[form.venueId];
  const title = form.title.trim() || "Your event";
  const versus = title.match(/^(.+?)\s+(vs?\.?\s+.+)$/i);
  const preview: EventItem = {
    id: "preview",
    kind: form.kind,
    title,
    subtitle: form.subtitle.trim(),
    date: form.date ? `${form.date}:00+05:30` : new Date(Date.now() + 30 * 86_400_000).toISOString(),
    venueId: form.venueId,
    venue: venue.name,
    city: venue.city,
    prices: Object.fromEntries(CATEGORIES.map((c) => [c, Number(prices[c]) || 0])) as Record<Category, number>,
    demand: 0,
    gradient: ["#0b1650", form.block],
    block: form.block,
    headline: versus ? [versus[1], versus[2]] : [title, ""],
  };

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl space-y-5">
      <h1 className="signage text-[4rem]">{event ? "Edit event" : "New event"}</h1>
      <div className="sticky top-3 z-10 overflow-hidden rounded-[20px] shadow-[0_18px_40px_-18px_rgb(3_8_40/0.9)]">
        <FixtureRow e={preview} preview />
      </div>
      <p className="text-sm text-dim">This is how fans will see it on the fixtures board.</p>
      <Field label="Title, for example Lions vs Tigers" value={form.title} error={errors.title} onChange={set("title")} />
      <Field label="Short description (optional)" value={form.subtitle} error={errors.subtitle} onChange={set("subtitle")} />
      <div className="grid gap-5 sm:grid-cols-3">
        <Select label="Kind" value={form.kind} options={KINDS} onChange={set("kind")} error={errors.kind} />
        <Select label="Venue" value={form.venueId} options={Object.values(VENUES).map((v): [VenueId, string] => [v.id, `${v.name}, ${v.city}`])} onChange={set("venueId")} error={errors.venueId} />
        <Field label="Starts (India time)" type="datetime-local" value={form.date} error={errors.date} onChange={set("date")} />
      </div>
      <fieldset>
        <legend className="font-semibold">Ticket prices in rupees</legend>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {CATEGORIES.map((c) => (
            <Field key={c} label={c} inputMode="numeric" value={prices[c]} error={errors[`prices.${c}`]} onChange={(v) => setPrices({ ...prices, [c]: v })} />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-semibold">Card colour</legend>
        <div className="mt-2 flex gap-2">
          {COLOURS.map((c, i) => (
            <label key={c} className={`h-11 w-11 cursor-pointer rounded-full has-focus-visible:outline-3 has-focus-visible:outline-score ${form.block === c ? "ring-3 ring-flood ring-offset-3 ring-offset-night" : ""}`} style={{ background: c }}>
              <input type="radio" name="block" checked={form.block === c} onChange={() => set("block")(c)} className="sr-only" aria-label={`Colour ${i + 1}`} />
            </label>
          ))}
        </div>
      </fieldset>
      {errors.form && <p role="alert" className="text-alert">{errors.form}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn-go disabled:opacity-60">{busy ? "Saving" : event ? "Save changes" : "Put on sale"}</button>
        <button type="button" onClick={onDone} className="btn-quiet">Back</button>
      </div>
    </form>
  );
}

function Select<T extends string>({ label, value, options, onChange, error }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; error?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-dim">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} aria-invalid={Boolean(error)} className={`mt-1 w-full rounded-[10px] border bg-night px-3 py-2.5 text-sm ${error ? "border-alert" : "border-line"}`}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
      {error && <span className="mt-1 block text-xs text-alert">{error}</span>}
    </label>
  );
}
