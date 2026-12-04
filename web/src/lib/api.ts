// Talks to the Express API in ../server. Without NEXT_PUBLIC_API_URL the site
// runs as a demo: everything is simulated in this browser (see ./booking.ts).
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const remoteEnabled = Boolean(API_URL);

const TOKEN_KEY = "zen.token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** a message per form field, when the server refused the input */
    public fields: Record<string, string> = {},
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

let onExpired = () => {};
/** Called when the server no longer accepts our token. */
export const whenSessionExpires = (fn: () => void) => {
  onExpired = fn;
};

export async function api<T = void>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers: { ...(body !== undefined && { "Content-Type": "application/json" }), ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the Zen server. Check your connection and try again.", 0);
  }
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && token === getToken()) onExpired();
    throw new ApiError(json.error ?? `Request failed (${res.status})`, res.status, json.fields, json);
  }
  return json as T;
}
