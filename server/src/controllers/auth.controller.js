import { randomBytes } from "node:crypto";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { signToken } from "../services/tokens.js";
import { HttpError } from "../utils/HttpError.js";

const session = (user) => ({ token: signToken(user), user: user.toClient() });

export async function signup(req, res) {
  const { name, email, password, role } = req.body;
  if (await User.exists({ email })) throw new HttpError(409, "An account with this email already exists", { fields: { email: "Already registered. Log in instead." } });
  const user = new User({ name, email, role });
  await user.setPassword(password);
  await user.save();
  res.status(201).json(session(user));
}

export async function login(req, res) {
  const user = await User.findOne({ email: req.body.email }).select("+passwordHash");
  // Same answer for a wrong email and a wrong password.
  if (!user || !(await user.checkPassword(req.body.password))) throw new HttpError(401, "Wrong email or password");
  res.json(session(user));
}

export async function logout(req, res) {
  req.user.tokenVersion += 1; // every token issued before now stops working
  await req.user.save();
  res.status(204).end();
}

export function me(req, res) {
  res.json({ user: req.user.toClient() });
}

// ---------------------------------------------------------------- GitHub OAuth
// 1. /api/auth/github sends the browser to GitHub with a random `state`.
// 2. GitHub sends it back to /api/auth/github/callback with a one-time `code`.
// 3. We swap the code for an access token, read the profile, and log the user in.
const STATE_COOKIE = "zen_oauth_state";
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: env.production, path: "/api/auth/github" };
const callbackUrl = () => `${env.serverUrl}/api/auth/github/callback`;

export function githubStart(_req, res) {
  if (!env.github.id || !env.github.secret) return backToSite(res, { error: "GitHub login isn't set up on this server yet" });
  const state = randomBytes(24).toString("hex");
  res.cookie(STATE_COOKIE, state, { ...cookieOptions, maxAge: 10 * 60_000 });
  const query = new URLSearchParams({ client_id: env.github.id, redirect_uri: callbackUrl(), scope: "read:user user:email", state });
  res.redirect(`https://github.com/login/oauth/authorize?${query}`);
}

export async function githubCallback(req, res) {
  const cookie = req.get("cookie")?.match(new RegExp(`(?:^|; )${STATE_COOKIE}=([a-f0-9]+)`))?.[1];
  res.clearCookie(STATE_COOKIE, cookieOptions);
  const { code, state } = req.query;
  // The state must match the one this browser was given, or somebody else started this login.
  if (typeof code !== "string" || !cookie || state !== cookie) return backToSite(res, { error: "GitHub login was cancelled or expired. Try again." });
  try {
    const user = await userFromGithub(code);
    backToSite(res, { token: signToken(user) });
  } catch (err) {
    if (!(err instanceof HttpError)) console.error("GitHub login failed:", err.message);
    backToSite(res, { error: err instanceof HttpError ? err.message : "GitHub login didn't work. Try again." });
  }
}

// The part after # is never sent to a server, so the token stays out of logs.
function backToSite(res, params) {
  res.redirect(`${env.clientUrl}/auth/callback#${new URLSearchParams(params)}`);
}

async function userFromGithub(code) {
  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: env.github.id, client_secret: env.github.secret, code, redirect_uri: callbackUrl() }),
  });
  const { access_token: accessToken } = await tokenRes.json();
  if (!accessToken) throw new HttpError(401, "GitHub didn't accept the login. Try again.");

  const github = async (path) => {
    const r = await fetch(`https://api.github.com${path}`, { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/vnd.github+json", "User-Agent": "zen-tickets" } });
    if (!r.ok) throw new Error(`GitHub ${path} answered ${r.status}`);
    return r.json();
  };
  const [profile, emails] = await Promise.all([github("/user"), github("/user/emails")]);

  const known = await User.findOne({ githubId: String(profile.id) });
  if (known) return known;
  const email = emails.find((m) => m.primary && m.verified)?.email.toLowerCase();
  if (!email) throw new HttpError(400, "Your GitHub account needs a verified email");
  // We don't verify emails at signup, so linking automatically could hand a
  // GitHub user an account that somebody else registered with their address.
  if (await User.exists({ email })) throw new HttpError(409, "This email already has a Zen password. Log in with that instead.");
  return User.create({ name: (profile.name || profile.login).slice(0, 80), email, githubId: String(profile.id) });
}
