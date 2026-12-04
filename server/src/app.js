// The Express app: middleware first, then routes, then error handling.
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { api } from "./routes/index.js";

export function createApp() {
  const app = express();
  if (env.production) app.set("trust proxy", 1); // the host's proxy passes on the visitor's IP
  app.use(helmet());
  app.use(cors({ origin: env.clientUrls })); // only our site may call the API from a browser
  app.use(express.json({ limit: "20kb" }));
  app.get("/", (_req, res) => res.json({ name: "Zen API", health: "/api/health" }));
  app.use("/api", api);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
