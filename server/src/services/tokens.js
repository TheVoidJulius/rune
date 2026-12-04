import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";

export function signToken(user) {
  return jwt.sign({ ver: user.tokenVersion }, env.jwtSecret, { subject: user.id, expiresIn: "7d", algorithm: "HS256" });
}

/** The user a token belongs to, or null if it is wrong, expired or logged out. */
export async function userFromToken(token) {
  if (typeof token !== "string" || !token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  return user && user.tokenVersion === payload.ver ? user : null;
}
