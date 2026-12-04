"use client";
// Who is logged in, and their notifications.
import { create } from "zustand";
import { api, ApiError, getToken, remoteEnabled, setToken, whenSessionExpires } from "./api";
import { getSocket, refreshSocket } from "./socket";

export type Role = "user" | "organizer" | "admin";
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Notice {
  id: string;
  text: string;
  link: string;
  read: boolean;
  createdAt: string;
}
interface Session {
  token: string;
  user: User;
}

interface AccountState {
  user: User | null;
  /** false until we know whether a saved login still works */
  ready: boolean;
  notices: Notice[];
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (form: { name: string; email: string; password: string; role: Role }) => Promise<void>;
  /** finish a GitHub login */
  useToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
  markRead: () => void;
}

let started = false;

export const useAccount = create<AccountState>((set, get) => {
  const loadNotices = async () => {
    const { notifications } = await api<{ notifications: Notice[] }>("GET", "/notifications").catch(() => ({ notifications: [] }));
    set({ notices: notifications });
  };
  const enter = ({ token, user }: Session) => {
    setToken(token);
    set({ user, ready: true });
    refreshSocket();
    loadNotices();
  };
  const leave = () => {
    setToken(null);
    set({ user: null, ready: true, notices: [] });
    refreshSocket();
  };

  return {
    user: null,
    ready: !remoteEnabled,
    notices: [],

    init: async () => {
      if (started || !remoteEnabled) return;
      started = true;
      whenSessionExpires(leave);
      getSocket().off("notification").on("notification", (n: Notice) => set({ notices: [n, ...get().notices].slice(0, 20) }));
      if (getToken()) {
        try {
          const { user } = await api<{ user: User }>("GET", "/auth/me");
          set({ user });
          loadNotices();
        } catch (e) {
          // keep the token if the server is only unreachable for a moment
          if ((e as ApiError).status !== 401) started = false;
        }
      }
      set({ ready: true });
    },

    login: async (email, password) => enter(await api<Session>("POST", "/auth/login", { email, password })),
    signup: async (form) => enter(await api<Session>("POST", "/auth/signup", form)),
    useToken: async (token) => {
      setToken(token);
      const { user } = await api<{ user: User }>("GET", "/auth/me");
      enter({ token, user });
    },
    logout: async () => {
      await api("POST", "/auth/logout").catch(() => {});
      leave();
    },
    markRead: () => {
      if (!get().notices.some((n) => !n.read)) return;
      set({ notices: get().notices.map((n) => ({ ...n, read: true })) });
      api("POST", "/notifications/read").catch(() => {});
    },
  };
});
