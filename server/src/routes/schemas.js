// What each request body must look like. Used by the validate() middleware.
import { z } from "zod";
import { CATEGORIES, KINDS } from "../models/Event.js";
import { ROLES } from "../models/User.js";
import { MAX_SEATS } from "../services/seats.js";
import { VENUE_IDS } from "../services/venues.js";

const name = z.string("Enter your full name").trim().min(2, "Enter your full name").max(80, "That name is too long");
const email = z.string("Enter your email").trim().toLowerCase().max(200, "That email is too long").pipe(z.email("Enter a valid email"));

export const signupSchema = z.object({
  name,
  email,
  // bcrypt only looks at the first 72 bytes of a password
  password: z
    .string("Choose a password")
    .min(8, "Use at least 8 characters")
    .refine((p) => Buffer.byteLength(p) <= 72, "Use at most 72 characters"),
  role: z.enum(["user", "organizer"], "Choose fan or organizer").default("user"), // nobody can sign up as admin
});

export const loginSchema = z.object({ email, password: z.string("Enter your password").min(1, "Enter your password").max(200, "That password is too long") });

const price = z.number("Enter a price").int("Use whole rupees").min(1, "Enter a price").max(500_000, "That price is too high");

export const eventSchema = z.object({
  kind: z.enum(KINDS, "Choose a kind of event"),
  title: z.string("Enter a title").trim().min(3, "Enter a title").max(80, "Keep the title under 80 characters"),
  subtitle: z.string().trim().max(160, "Keep the description under 160 characters").default(""),
  date: z.iso
    .datetime({ offset: true, error: "Choose a date and time" })
    .transform((d) => new Date(d))
    .refine((d) => d > new Date(), "Choose a date in the future"),
  venueId: z.enum(VENUE_IDS, "Choose a venue"),
  prices: z.object(Object.fromEntries(CATEGORIES.map((c) => [c, price])), "Enter the prices"),
  block: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, "Choose a colour")
    .default("#ffd23f"),
});

export const holdSchema = z.object({
  seats: z
    .array(z.number().int().min(0), "Pick your seats first")
    .min(1, "Pick your seats first")
    .max(MAX_SEATS, `You can book up to ${MAX_SEATS} seats at once`)
    .transform((s) => [...new Set(s)]),
});

export const bookingSchema = z.object({
  buyer: z.object({
    name,
    email,
    phone: z
      .string("Enter a mobile number")
      .transform((p) => p.replace(/\D/g, "").slice(-10))
      .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number")),
  }),
  payment: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("simulated") }),
    z.object({ mode: z.literal("razorpay"), orderId: z.string().max(100), paymentId: z.string().max(100), signature: z.string().max(200) }),
  ]),
});

export const checkInSchema = z.object({ code: z.string("Enter a ticket code").trim().min(3, "Enter a ticket code").max(100, "That isn't a ticket code") });
export const roleSchema = z.object({ role: z.enum(ROLES, "Choose a role") });
