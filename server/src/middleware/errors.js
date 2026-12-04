import { env } from "../config/env.js";
import { HttpError } from "../utils/HttpError.js";

export function notFound(req, _res, next) {
  next(new HttpError(404, `No route for ${req.method} ${req.originalUrl.split("?")[0]}`));
}

// Express knows this is the error handler because it has four parameters.
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "The request body isn't valid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "The request body is too large" });
  if (err.code === 11000) return res.status(409).json({ error: "That already exists" });
  if (err.name === "ValidationError") return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on the server" });
}
