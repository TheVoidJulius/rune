"use client";
import { useEffect, useState } from "react";
import { useAccount, type Role, type User } from "@/lib/account";
import { api } from "@/lib/api";

const ROLES: [Role, string][] = [["user", "Fan"], ["organizer", "Organizer"], ["admin", "Admin"]];

/** Admins only: who has an account, and what they may do. */
export default function People({ onBack }: { onBack: () => void }) {
  const me = useAccount((s) => s.user);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ users: User[] }>("GET", "/admin/users").then((r) => setUsers(r.users), (e: Error) => setError(e.message));
  }, []);

  const change = async (id: string, role: Role) => {
    setError("");
    try {
      const { user } = await api<{ user: User }>("PATCH", `/admin/users/${id}/role`, { role });
      setUsers((list) => list.map((u) => (u.id === id ? { ...u, ...user } : u)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <button onClick={onBack} className="btn-quiet">Back to events</button>
      <h1 className="signage mt-6 text-[4.5rem]">People</h1>
      {error && <p role="alert" className="mt-2 text-alert">{error}</p>}
      <ul className="mt-6 divide-y divide-line">
        {users.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="min-w-0"><b className="block">{u.name}</b><span className="break-all text-sm text-dim">{u.email}</span></span>
            <select aria-label={`Role of ${u.name}`} value={u.role} disabled={u.id === me?.id} onChange={(e) => change(u.id, e.target.value as Role)} className="rounded-[10px] border border-line bg-night px-3 py-2 text-sm disabled:opacity-60">
              {ROLES.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
            </select>
          </li>
        ))}
      </ul>
    </>
  );
}
