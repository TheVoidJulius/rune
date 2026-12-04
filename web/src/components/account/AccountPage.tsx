"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import SiteNav from "@/components/home/SiteNav";
import { useAccount } from "@/lib/account";
import { remoteEnabled } from "@/lib/api";
import AuthForm from "./AuthForm";

/** Only ever go back to a page of this site. */
function nextPage() {
  const next = new URLSearchParams(location.search).get("next") ?? "/";
  return /^\/(?![/\\])/.test(next) ? next : "/";
}

export default function AccountPage({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const user = useAccount((s) => s.user);
  useEffect(() => {
    if (user) router.replace(nextPage());
  }, [user, router]);

  return (
    <>
      <SiteNav active="other" />
      <main className="mx-auto w-full max-w-[420px] flex-1 px-5 pb-32 pt-10 md:pt-16">
        <h1 className="signage text-[4.5rem]">{mode === "login" ? "Log in" : "Join Zen"}</h1>
        <div className="mt-8">
          {remoteEnabled ? <AuthForm start={mode} /> : <p className="text-dim">This is the demo version of Zen. You can book without an account, and your tickets are kept in this browser.</p>}
        </div>
      </main>
    </>
  );
}
