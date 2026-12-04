import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";
import * as auth from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { loginSchema, signupSchema } from "./schemas.js";

// Slows down anyone guessing passwords.
const limit = rateLimit({
  windowMs: 15 * 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.test,
  message: { error: "Too many tries. Wait a few minutes and try again." },
});

export const authRoutes = Router()
  .post("/signup", limit, validate(signupSchema), auth.signup)
  .post("/login", limit, validate(loginSchema), auth.login)
  .post("/logout", requireAuth, auth.logout)
  .get("/me", requireAuth, auth.me)
  .get("/github", limit, auth.githubStart)
  .get("/github/callback", limit, auth.githubCallback);
