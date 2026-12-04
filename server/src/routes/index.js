import { Router } from "express";
import mongoose from "mongoose";
import { listUsers, setRole } from "../controllers/admin.controller.js";
import { cancelMyBooking, myBookings } from "../controllers/bookings.controller.js";
import { listNotifications, markAllRead } from "../controllers/notifications.controller.js";
import { dashboard } from "../controllers/organizer.controller.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { authRoutes } from "./auth.routes.js";
import { eventRoutes } from "./events.routes.js";
import { roleSchema } from "./schemas.js";

export const api = Router()
  .get("/health", (_req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok, database: ok ? "connected" : "not connected" });
  })
  .use("/auth", authRoutes)
  .use("/events", eventRoutes)
  .get("/bookings", requireAuth, myBookings)
  .post("/bookings/:ref/cancel", requireAuth, cancelMyBooking)
  .get("/notifications", requireAuth, listNotifications)
  .post("/notifications/read", requireAuth, markAllRead)
  .get("/organizer/events", requireAuth, requireRole("organizer", "admin"), dashboard)
  .get("/admin/users", requireAuth, requireRole("admin"), listUsers)
  .patch("/admin/users/:id/role", requireAuth, requireRole("admin"), validate(roleSchema), setRole);
