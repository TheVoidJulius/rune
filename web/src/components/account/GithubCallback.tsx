"use client";
// GitHub login ends here. The API puts the token (or an error) after the # in the address.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";

export default function GithubCallback() {
  const router = useRouter();
  const [error, setError] = useState("");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const params = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname); // don't leave the token in the address bar
    const token = params.get("token");
    if (!token) return setError(params.get("error") ?? "GitHub login didn't work. Try again.");
    useAccount.getState().useToken(token).then(() => router.replace("/"), (e: Error) => setError(e.message));
  }, [router]);

  return (
    <main className="grid flex-1 place-items-center px-5 text-center">
      {error ? (
        <div>
          <p role="alert">{error}</p>
          <Link href="/login" className="btn-go mt-6">Back to log in</Link>
        </div>
      ) : (
        <p role="status" className="text-dim">Logging you in</p>
      )}
    </main>
  );
}
