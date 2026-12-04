// Creates the demo accounts and events. Safe to run again: it never touches
// bookings, existing passwords or events you have edited.
import { readFileSync } from "node:fs";
import { Event } from "../src/models/Event.js";
import { User } from "../src/models/User.js";

const ACCOUNTS = [
  { name: "Zen Admin", email: "admin@zen.test", role: "admin" },
  { name: "Riverside Events", email: "organizer@zen.test", role: "organizer" },
];

export async function seed(password) {
  const users = {};
  for (const account of ACCOUNTS) {
    let user = await User.findOne({ email: account.email });
    if (!user) {
      user = new User(account);
      await user.setPassword(password);
      await user.save();
    }
    users[account.role] = user;
  }
  const events = JSON.parse(readFileSync(new URL("../data/events.json", import.meta.url), "utf8"));
  for (const e of events) {
    if (!(await Event.exists({ slug: e.slug }))) await Event.create({ ...e, organizer: users.organizer._id });
  }
  return { accounts: ACCOUNTS.map((a) => a.email), events: events.length };
}
