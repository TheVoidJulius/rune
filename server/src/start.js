import { createServer } from "node:http";
import { createApp } from "./app.js";
import { connectDb } from "./config/db.js";
import { env } from "./config/env.js";
import { startListeners } from "./services/listeners.js";
import { startSockets } from "./sockets/index.js";

/** Connects to MongoDB, then starts Express and Socket.IO on the same port. */
export async function start({ mongoUri = env.mongoUri, port = env.port } = {}) {
  await connectDb(mongoUri);
  startListeners();
  const server = createServer(createApp());
  const io = startSockets(server);
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, resolve));
  console.log(`Zen API on http://localhost:${server.address().port}`);
  return { server, io };
}
