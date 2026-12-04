// npm run seed: fills the database in MONGODB_URI with the demo accounts and events.
import mongoose from "mongoose";
import { connectDb } from "../src/config/db.js";
import { env } from "../src/config/env.js";
import { seed } from "./seedData.js";

const password = process.env.SEED_PASSWORD ?? "";
if (password.length < 8) {
  console.error("Set SEED_PASSWORD (8 or more characters) in server/.env first. It becomes the admin and organizer password.");
  process.exit(1);
}
await connectDb(env.mongoUri);
const { accounts, events } = await seed(password);
console.log(`Ready: ${events} events, accounts ${accounts.join(" and ")}`);
await mongoose.disconnect();
