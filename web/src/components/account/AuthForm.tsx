"use client";
import { useState } from "react";
import { useAccount, type Role } from "@/lib/account";
import { API_URL, ApiError } from "@/lib/api";
import Field from "@/components/Field";

/** Log in or sign up. Used on its own pages and inside checkout. */
export default function AuthForm({ start = "login", github = true, onDone }: { start?: "login" | "signup"; github?: boolean; onDone?: () => void }) {
  const [mode, setMode] = useState(start);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [role, setRole] = useState<Role>("user");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { login, signup } = useAccount.getState();
  const isSignup = mode === "signup";
  const set = (key: keyof typeof form) => (v: string) => setForm({ ...form, [key]: v });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (isSignup && form.name.trim().length < 2) found.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = "Enter a valid email";
    if (isSignup ? form.password.length < 8 : !form.password) found.password = isSignup ? "Use at least 8 characters" : "Enter your password";
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      if (isSignup) await signup({ ...form, role });
      else await login(form.email, form.password);
      onDone?.();
    } catch (err) {
      const { message, fields } = err as ApiError;
      setErrors(Object.keys(fields ?? {}).length ? fields : { form: message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <form onSubmit={submit} noValidate className="space-y-3">
        {isSignup && <Field label="Full name" value={form.name} error={errors.name} onChange={set("name")} autoComplete="name" />}
        <Field label="Email" type="email" value={form.email} error={errors.email} onChange={set("email")} autoComplete="email" />
        <Field label="Password" type="password" value={form.password} error={errors.password} onChange={set("password")} autoComplete={isSignup ? "new-password" : "current-password"} />
        {isSignup && (
          <fieldset>
            <legend className="text-xs text-dim">I want to</legend>
            <div className="mt-1 grid grid-cols-2 gap-2">
              {([["user", "Book tickets"], ["organizer", "Run events"]] as const).map(([value, label]) => (
                <label key={value} className={`cursor-pointer rounded-[10px] border px-3.5 py-2.5 text-center text-sm font-semibold has-focus-visible:outline-3 has-focus-visible:outline-score ${role === value ? "border-score text-score" : "border-line"}`}>
                  <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {errors.form && <p role="alert" className="text-sm text-alert">{errors.form}</p>}
        <button type="submit" disabled={busy} className="btn-go w-full disabled:opacity-60">
          {busy ? "One moment" : isSignup ? "Create account" : "Log in"}
        </button>
      </form>
      {github && (
        <a href={`${API_URL}/api/auth/github`} className="btn-quiet mt-3 w-full py-3">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
            <path d="M8 0a8 8 0 00-2.53 15.59c.4.07.55-.17.55-.38v-1.49c-2.23.48-2.7-.95-2.7-.95-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.77-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 014 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 008 0z" />
          </svg>
          Continue with GitHub
        </a>
      )}
      <p className="mt-5 text-center text-sm text-dim">
        {isSignup ? "Already have an account?" : "New to Zen?"}{" "}
        <button type="button" onClick={() => { setMode(isSignup ? "login" : "signup"); setErrors({}); }} className="font-semibold text-flood underline underline-offset-4">
          {isSignup ? "Log in" : "Create an account"}
        </button>
      </p>
    </div>
  );
}
