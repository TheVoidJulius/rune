// End-to-end tests: the real server, a real (temporary) MongoDB, real HTTP and sockets.
process.env.NODE_ENV = "test";
process.env.CLIENT_URL = "http://localhost:3000";
delete process.env.RAZORPAY_KEY_ID;
delete process.env.RAZORPAY_KEY_SECRET;
delete process.env.GITHUB_CLIENT_ID;

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import { io as connect } from "socket.io-client";

const { start } = await import("../src/start.js");
const { seed } = await import("../scripts/seedData.js");
const { testInbox } = await import("../src/services/mailer.js");
const { SeatState } = await import("../src/models/SeatState.js");
const { Event } = await import("../src/models/Event.js");
const { Booking } = await import("../src/models/Booking.js");

let mongo, app, base;
const tokens = {};
const sockets = [];

async function call(method, path, { as, body, headers } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    redirect: "manual",
    headers: { "Content-Type": "application/json", ...(as && { Authorization: `Bearer ${tokens[as] ?? as}` }), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
}

const signup = async (who, role) => {
  const r = await call("POST", "/auth/signup", { body: { name: `${who} Person`, email: `${who}@zen.test`, password: "password-1", role } });
  assert.equal(r.status, 201);
  tokens[who] = r.body.token;
  return r.body.user;
};

const socket = async (as) => {
  const s = connect(base, { auth: { token: tokens[as] }, transports: ["websocket"], forceNew: true });
  sockets.push(s);
  await new Promise((ok, no) => s.once("connect", ok).once("connect_error", no));
  return s;
};
const next = (s, name) => new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error(`no "${name}" message arrived`)), 4000);
  s.once(name, (data) => (clearTimeout(t), ok(data)));
});
const until = async (check) => {
  for (let i = 0; i < 80; i++) {
    const v = await check();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.fail("timed out waiting");
};

const PRICES = { VIP: 5000, Premium: 2000, Gold: 1000, Silver: 500, Bronze: 200 };
const newEvent = (title = "Test Cup Final", extra = {}) => ({ kind: "cricket", title, subtitle: "", date: "2035-01-01T19:30:00+05:30", venueId: "riverside-oval", prices: PRICES, ...extra });
const buyer = { name: "Asha Rao", email: "asha@example.com", phone: "+91 98765 43210" };
const book = async (as, slug, seats) => {
  assert.equal((await call("POST", `/events/${slug}/hold`, { as, body: { seats } })).status, 200);
  return call("POST", `/events/${slug}/bookings`, { as, body: { buyer, payment: { mode: "simulated" } } });
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  app = await start({ mongoUri: mongo.getUri("zen-test"), port: 0 });
  base = `http://localhost:${app.server.address().port}`;
  await seed("seed-password");
  for (const who of ["admin", "organizer"]) tokens[who] = (await call("POST", "/auth/login", { body: { email: `${who}@zen.test`, password: "seed-password" } })).body.token;
  for (const who of ["fan", "rival"]) await signup(who);
  await signup("promoter", "organizer");
});

after(async () => {
  for (const s of sockets) s.disconnect();
  // if `before` failed, some of these never started
  await app?.io.close();
  await mongoose.disconnect();
  await mongo?.stop();
});

test("signup checks its input and never makes admins", async () => {
  const bad = await call("POST", "/auth/signup", { body: { name: "A", email: "nope", password: "short" } });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ["email", "name", "password"]);
  const admin = await call("POST", "/auth/signup", { body: { name: "Evil Admin", email: "evil@zen.test", password: "password-1", role: "admin" } });
  assert.equal(admin.status, 400);
  assert.equal((await call("POST", "/auth/signup", { body: { name: "Copy Cat", email: "FAN@zen.test", password: "password-1" } })).status, 409);
  assert.equal((await call("POST", "/auth/signup", { body: "{broken" })).status, 400);
});

test("login works, refuses wrong passwords and query injection", async () => {
  const ok = await call("POST", "/auth/login", { body: { email: "Fan@Zen.test", password: "password-1" } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.passwordHash, undefined);
  assert.equal((await call("POST", "/auth/login", { body: { email: "fan@zen.test", password: "wrong" } })).status, 401);
  assert.equal((await call("POST", "/auth/login", { body: { email: { $ne: null }, password: { $ne: null } } })).status, 400);
});

test("logout ends every session of that account", async () => {
  const { body } = await call("POST", "/auth/login", { body: { email: "rival@zen.test", password: "password-1" } });
  assert.equal((await call("GET", "/auth/me", { as: body.token })).status, 200);
  assert.equal((await call("POST", "/auth/logout", { as: body.token })).status, 204);
  assert.equal((await call("GET", "/auth/me", { as: body.token })).status, 401);
  tokens.rival = (await call("POST", "/auth/login", { body: { email: "rival@zen.test", password: "password-1" } })).body.token;
  assert.equal((await call("GET", "/auth/me", { as: "forged.token.here" })).status, 401);
});

test("GitHub login needs the state cookie of the browser that started it", async () => {
  const r = await call("GET", "/auth/github/callback?code=abc&state=123", { headers: { Cookie: "zen_oauth_state=999" } });
  assert.equal(r.status, 302);
  assert.match(r.headers.get("location"), /^http:\/\/localhost:3000\/auth\/callback#error=/);
});

test("roles: fans can't create events, organizers can't touch each other's, admins can", async () => {
  assert.equal((await call("POST", "/events", { body: newEvent() })).status, 401);
  assert.equal((await call("POST", "/events", { as: "fan", body: newEvent() })).status, 403);
  const made = await call("POST", "/events", { as: "promoter", body: newEvent("Lions vs Tigers") });
  assert.equal(made.status, 201);
  assert.equal(made.body.event.id, "lions-vs-tigers");
  assert.deepEqual(made.body.event.headline, ["Lions", "vs Tigers"]);
  assert.equal((await call("PUT", "/events/lions-vs-tigers", { as: "organizer", body: newEvent("Hijacked") })).status, 403);
  assert.equal((await call("GET", "/events/lions-vs-tigers/attendees", { as: "organizer" })).status, 403);
  assert.equal((await call("PUT", "/events/lions-vs-tigers", { as: "admin", body: newEvent("Lions vs Bears") })).body.event.title, "Lions vs Bears");
  assert.equal((await call("GET", "/admin/users", { as: "promoter" })).status, 403);
});

test("events: validation, search, filter and delete", async () => {
  const bad = await call("POST", "/events", { as: "promoter", body: newEvent("Past", { date: "2020-01-01T10:00:00Z", prices: { ...PRICES, Gold: -5 } }) });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ["date", "prices.Gold"]);
  const gig = await call("POST", "/events", { as: "promoter", body: newEvent("Quiet Gig (Live)", { kind: "concert" }) });
  const found = await call("GET", `/events?kind=concert&q=${encodeURIComponent("gig (")}`);
  assert.deepEqual(found.body.events.map((e) => e.id), [gig.body.event.id]);
  assert.equal((await call("DELETE", `/events/${gig.body.event.id}`, { as: "promoter" })).status, 204);
  assert.equal((await call("GET", `/events/${gig.body.event.id}`)).status, 404);
});

test("only one of two fans gets a seat they both want at the same moment", async () => {
  const { body } = await call("POST", "/events", { as: "promoter", body: newEvent("Race Night") });
  const slug = body.event.id;
  for (let seat = 0; seat < 15; seat++) {
    const tries = await Promise.all(["fan", "rival"].map((as) => call("POST", `/events/${slug}/hold`, { as, body: { seats: [seat] } })));
    assert.deepEqual(tries.map((t) => t.status).sort(), [200, 409]);
    assert.deepEqual(tries.find((t) => t.status === 409).body.taken, [seat]);
    for (const as of ["fan", "rival"]) await call("DELETE", `/events/${slug}/hold`, { as });
  }
  assert.equal(await SeatState.countDocuments({ event: (await Event.findOne({ slug }))._id }), 0);
});

test("a hold is all or nothing, and an expired hold can be taken over", async () => {
  const slug = "race-night";
  await call("POST", `/events/${slug}/hold`, { as: "rival", body: { seats: [102] } });
  const r = await call("POST", `/events/${slug}/hold`, { as: "fan", body: { seats: [100, 101, 102] } });
  assert.deepEqual([r.status, r.body.taken], [409, [102]]);
  assert.equal(await SeatState.countDocuments({ seatIndex: { $in: [100, 101] } }), 0);
  await SeatState.updateOne({ seatIndex: 102 }, { heldUntil: new Date(Date.now() - 1000) });
  assert.equal((await call("POST", `/events/${slug}/bookings`, { as: "rival", body: { buyer, payment: { mode: "simulated" } } })).status, 409);
  assert.equal((await call("POST", `/events/${slug}/hold`, { as: "fan", body: { seats: [102] } })).status, 200);
  await call("DELETE", `/events/${slug}/hold`, { as: "fan" });
  assert.equal((await call("POST", `/events/${slug}/hold`, { as: "fan", body: { seats: [999999] } })).status, 400);
  assert.equal((await call("POST", `/events/${slug}/hold`, { as: "fan", body: { seats: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] } })).status, 400);
});

test("seats sold before launch can't be held", async () => {
  const { body } = await call("GET", "/events/finals-night/seats");
  const bits = Buffer.from(body.presold, "base64");
  const sold = Array.from({ length: 40200 }, (_, i) => i).find((i) => (bits[i >> 3] >> (i & 7)) & 1);
  assert.equal((await call("POST", "/events/finals-night/hold", { as: "fan", body: { seats: [sold] } })).status, 409);
});

test("booking: server prices it, emails it, notifies both sides and updates everyone live", async () => {
  const { body } = await call("POST", "/events", { as: "promoter", body: newEvent("Live <b>Night</b>") });
  const slug = body.event.id;
  const [watcher, mine, boss] = [await socket(), await socket("fan"), await socket("promoter")];
  const viewers = next(watcher, "viewers");
  watcher.emit("event:join", slug);
  assert.deepEqual(await viewers, { eventId: slug, count: 1 });

  const heldMsg = next(watcher, "seats:changed");
  await call("POST", `/events/${slug}/hold`, { as: "fan", body: { seats: [7, 8] } });
  const held = await heldMsg;
  assert.deepEqual([held.seats, held.status, held.mine, "userId" in held], [[7, 8], "held", false, false]);
  assert.equal((await call("GET", `/events/${slug}/seats`)).body.seats.length, 2);
  assert.equal((await call("GET", `/events/${slug}/seats`, { as: "fan" })).body.seats.length, 0);

  const pay = await call("POST", `/events/${slug}/checkout`, { as: "fan" });
  const messages = [next(watcher, "seats:changed"), next(mine, "seats:changed"), next(mine, "notification"), next(boss, "notification")];
  const r = await call("POST", `/events/${slug}/bookings`, { as: "fan", body: { buyer, payment: { mode: "simulated" }, total: 1, seats: [{ index: 7, price: 1 }] } });
  assert.equal(r.status, 201);
  const b = r.body.booking;
  assert.equal(b.subtotal, b.seats.reduce((n, s) => n + PRICES[s.category], 0));
  assert.equal(b.total, b.subtotal + 71);
  assert.equal(pay.body.amount, b.total * 100);
  assert.equal(b.phone, "9876543210");
  const [sold, own, note, bossNote] = await Promise.all(messages);
  assert.deepEqual([sold.status, sold.mine, own.status, own.mine], ["sold", false, "sold", true]);
  assert.match(note.text, /2 tickets booked/);
  assert.match(bossNote.text, /Asha Rao booked 2 tickets/);

  const mail = await until(() => testInbox.find((m) => m.subject.startsWith("You're going") && m.html.includes(b.id)));
  assert.equal(mail.to, "asha@example.com");
  assert.ok(!mail.html.includes("<b>Night</b>"), "titles must be escaped in emails");

  // paying again without a hold does nothing
  assert.equal((await call("POST", `/events/${slug}/bookings`, { as: "fan", body: { buyer, payment: { mode: "simulated" } } })).status, 409);
  assert.equal((await call("POST", `/events/${slug}/hold`, { as: "rival", body: { seats: [7] } })).status, 409);
});

test("a double click on Pay makes one booking", async () => {
  await call("POST", "/events/race-night/hold", { as: "fan", body: { seats: [300, 301] } });
  const body = { buyer, payment: { mode: "simulated" } };
  const tries = await Promise.all([1, 2, 3].map(() => call("POST", "/events/race-night/bookings", { as: "fan", body })));
  assert.deepEqual(tries.map((t) => t.status).sort(), [201, 409, 409]);
  assert.equal(await SeatState.countDocuments({ seatIndex: { $in: [300, 301] }, status: "sold" }), 2);
  const ref = tries.find((t) => t.status === 201).body.booking.id;
  assert.equal((await Booking.findOne({ ref })).status, "confirmed");
});

test("cancelling frees the seats, refunds once, and is private to the buyer", async () => {
  const { body } = await book("fan", "race-night", [400]);
  const ref = body.booking.id;
  assert.equal((await call("POST", `/bookings/${ref}/cancel`, { as: "rival" })).status, 404);
  const tries = await Promise.all([1, 2].map(() => call("POST", `/bookings/${ref}/cancel`, { as: "fan" })));
  assert.deepEqual(tries.map((t) => t.status).sort(), [200, 409]);
  assert.equal(tries.find((t) => t.status === 200).body.booking.refund, "simulated");
  assert.equal((await call("POST", "/events/race-night/hold", { as: "rival", body: { seats: [400] } })).status, 200);
  assert.equal((await call("GET", "/bookings", { as: "rival" })).body.bookings.length, 0);
});

test("gate check-in works once per ticket, and a used ticket can't be refunded", async () => {
  const { body } = await book("fan", "race-night", [500]);
  const code = `${body.booking.id}|${body.booking.seats[0].id}`;
  assert.equal((await call("POST", "/events/race-night/check-in", { as: "fan", body: { code } })).status, 403);
  const tries = await Promise.all([1, 2].map(() => call("POST", "/events/race-night/check-in", { as: "promoter", body: { code } })));
  assert.deepEqual(tries.map((t) => t.status).sort(), [200, 409]);
  assert.equal((await call("POST", "/events/race-night/check-in", { as: "promoter", body: { code: "ZEN-NOPE|X" } })).status, 404);
  assert.equal((await call("POST", `/bookings/${body.booking.id}/cancel`, { as: "fan" })).status, 409);
});

test("dashboard totals count confirmed bookings only", async () => {
  const row = (await call("GET", "/organizer/events", { as: "promoter" })).body.events.find((e) => e.id === "race-night");
  assert.deepEqual([row.bookings, row.tickets, row.capacity, row.deletable], [2, 3, 40200, false]);
  assert.equal((await call("GET", "/organizer/events", { as: "promoter" })).body.events.some((e) => e.id === "derby-day"), false);
  assert.equal((await call("GET", "/organizer/events", { as: "admin" })).body.events.some((e) => e.id === "derby-day"), true);
});

test("calling off an event refunds everyone and closes sales", async () => {
  assert.equal((await call("DELETE", "/events/race-night", { as: "promoter" })).status, 409);
  assert.equal((await call("PUT", "/events/race-night", { as: "promoter", body: newEvent("Race Night", { venueId: "harbour-park" }) })).status, 409);
  const r = await call("POST", "/events/race-night/cancel", { as: "promoter" });
  assert.deepEqual([r.status, r.body.cancelledBookings], [200, 2]);
  assert.equal((await call("POST", "/events/race-night/hold", { as: "fan", body: { seats: [1] } })).status, 409);
  assert.equal((await call("GET", "/events")).body.events.some((e) => e.id === "race-night"), false);
  await until(() => testInbox.filter((m) => m.subject === "Cancelled: Race Night").length >= 3);
  assert.equal((await call("POST", "/events/race-night/cancel", { as: "promoter" })).status, 409);
});

test("an event with only a cancelled booking can't be deleted, but can be called off", async () => {
  const slug = (await call("POST", "/events", { as: "promoter", body: newEvent("Short Lived") })).body.event.id;
  const row = async () => (await call("GET", "/organizer/events", { as: "promoter" })).body.events.find((e) => e.id === slug);
  assert.equal((await row()).deletable, true);
  const { body } = await book("fan", slug, [10]);
  await call("POST", `/bookings/${body.booking.id}/cancel`, { as: "fan" });
  assert.deepEqual([(await row()).bookings, (await row()).deletable], [0, false]);
  assert.equal((await call("DELETE", `/events/${slug}`, { as: "promoter" })).status, 409);
  assert.equal((await call("POST", `/events/${slug}/cancel`, { as: "promoter" })).status, 200);
});

test("admins change roles, but not their own", async () => {
  const { users } = (await call("GET", "/admin/users", { as: "admin" })).body;
  const id = (email) => users.find((u) => u.email === email).id;
  assert.equal((await call("PATCH", `/admin/users/${id("rival@zen.test")}/role`, { as: "admin", body: { role: "organizer" } })).status, 200);
  assert.equal((await call("POST", "/events", { as: "rival", body: newEvent("Rival Cup") })).status, 201); // works with the old token
  assert.equal((await call("PATCH", `/admin/users/${id("admin@zen.test")}/role`, { as: "admin", body: { role: "user" } })).status, 409);
  assert.equal((await call("PATCH", "/admin/users/not-an-id/role", { as: "admin", body: { role: "user" } })).status, 404);
});
