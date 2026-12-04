import { userFromToken } from "../services/tokens.js";
import { HttpError } from "../utils/HttpError.js";

const bearer = (req) => req.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];

/** Sets req.user when a valid token is sent, and carries on either way. */
export async function optionalAuth(req, _res, next) {
  req.user = await userFromToken(bearer(req));
  next();
}

/** Stops with 401 unless a valid token is sent. */
export async function requireAuth(req, _res, next) {
  req.user = await userFromToken(bearer(req));
  if (!req.user) throw new HttpError(401, "Log in to continue");
  next();
}

/** Use after requireAuth: stops with 403 unless the user has one of these roles. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, "Your account can't do that");
  next();
};
