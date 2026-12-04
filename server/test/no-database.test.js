// Checks that need no MongoDB: input validation, refusals, and seat numbering.
process.env.NODE_ENV = "test";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";

const { createApp } = await import("../src/app.js");
const { getVenue, presoldSeats, seatInfo, toBitmap } = await import("../src/services/venues.js");
const site = await import("../../web/src/lib/seed.ts");

let server, base;
before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const call = async (method, path, body, headers = {}) => {
  const res = await fetch(base + path, { method, body, headers: { "Content-Type": "application/json", ...headers } });
  return { status: res.status, body: await res.json(), headers: res.headers };
};

test("health says when the database is missing", async () => {
  assert.equal((await call("GET", "/api/health")).status, 503);
});

test("signup and login refuse bad input before touching the database", async () => {
  const bad = await call("POST", "/api/auth/signup", JSON.stringify({ name: "A", email: "nope", password: "short" }));
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ["email", "name", "password"]);
  assert.equal((await call("POST", "/api/auth/signup", JSON.stringify({ name: "Evil Admin", email: "e@zen.test", password: "password-1", role: "admin" }))).status, 400);
  assert.equal((await call("POST", "/api/auth/login", JSON.stringify({ email: { $ne: null }, password: { $ne: null } }))).status, 400);
  assert.equal((await call("POST", "/api/auth/login", "{broken")).status, 400);
});

test("protected routes refuse missing and forged tokens", async () => {
  for (const [method, path] of [["GET", "/api/bookings"], ["POST", "/api/events"], ["GET", "/api/admin/users"], ["GET", "/api/organizer/events"], ["POST", "/api/auth/logout"]]) {
    assert.equal((await call(method, path)).status, 401, path);
    assert.equal((await call(method, path, undefined, { Authorization: "Bearer forged.token.here" })).status, 401, path);
  }
});

test("unknown routes get a JSON 404, and other sites get no CORS access", async () => {
  assert.equal((await call("GET", "/api/nothing")).status, 404);
  const other = await call("GET", "/", undefined, { Origin: "https://evil.example" });
  assert.notEqual(other.headers.get("access-control-allow-origin"), "https://evil.example");
});

test("the API and the 3D site agree on every seat", () => {
  const events = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url), "utf8"));
  const files = { "riverside-oval": "stadium-layout.json", "harbour-park": "football-layout.json" };
  for (const e of events) {
    const layout = JSON.parse(readFileSync(new URL(`../../web/public/models/${files[e.venueId]}`, import.meta.url), "utf8"));
    const rowOf = [];
    let start = 0;
    const sections = layout.sections.map((s) => {
      s.rows.forEach(([, n], r) => rowOf.push(...Array(n).fill(r)));
      const out = { category: s.category, rows: s.rows, start, count: s.count };
      start += s.count;
      return out;
    });
    assert.equal(getVenue(e.venueId).count, start);
    assert.deepEqual(Buffer.from(presoldSeats(e)), Buffer.from(site.presoldSeats(sections, rowOf, start, e.slug, e.demand)), e.slug);
  }
  const bits = toBitmap(presoldSeats(events[0]));
  assert.equal(site.bitAt(bits, 12345), presoldSeats(events[0])[12345]);
  assert.equal(seatInfo(getVenue("harbour-park"), 50681).label.includes("Skybox"), true);
  assert.equal(seatInfo(getVenue("riverside-oval"), 0).label.startsWith("Lakeview End, Block L2, Row "), true);
});
