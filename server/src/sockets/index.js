// Real-time updates with Socket.IO.
//
// Rooms:  event:<slug>  everyone looking at that stadium
//         user:<id>     every open tab of one logged-in person
//
// Browser sends:    event:join (slug), event:leave
// Browser receives: seats:changed, viewers, notification, events:changed
import { Server } from "socket.io";
import { env } from "../config/env.js";
import { Event } from "../models/Event.js";
import { bus } from "../services/bus.js";
import { userFromToken } from "../services/tokens.js";

export function startSockets(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientUrls } });

  // Logging in is optional here: guests can watch the seats live too.
  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth?.token);
      socket.data.userId = user?.id ?? null;
      next();
    } catch (err) {
      next(err);
    }
  });

  const tellViewers = (slug) => {
    const room = `event:${slug}`;
    io.to(room).emit("viewers", { eventId: slug, count: io.sockets.adapter.rooms.get(room)?.size ?? 0 });
  };

  io.on("connection", (socket) => {
    if (socket.data.userId) socket.join(`user:${socket.data.userId}`);

    const leave = () => {
      const slug = socket.data.watching;
      if (!slug) return;
      socket.data.watching = null;
      socket.leave(`event:${slug}`);
      tellViewers(slug);
    };

    socket.on("event:join", async (slug) => {
      const exists = typeof slug === "string" && (await Event.exists({ slug }).catch(() => null));
      if (!exists || !socket.connected) return;
      leave(); // one stadium at a time
      socket.data.watching = slug;
      socket.join(`event:${slug}`);
      tellViewers(slug);
    });
    socket.on("event:leave", leave);
    socket.on("disconnect", leave);
  });

  bus.on("seats.changed", ({ event, seats, status, heldUntil, userId }) => {
    const change = { eventId: event.slug, seats, status, heldUntil };
    // The buyer's own tabs are told separately, so they don't see "someone took your seat".
    io.to(`event:${event.slug}`).except(`user:${userId}`).emit("seats:changed", { ...change, mine: false });
    io.to(`user:${userId}`).emit("seats:changed", { ...change, mine: true });
  });
  bus.on("notification", ({ notification }) => io.to(`user:${notification.user}`).emit("notification", notification.toClient()));
  bus.on("event.changed", ({ event }) => io.emit("events:changed", { eventId: event.slug }));

  return io;
}
