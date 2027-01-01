"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function GoogleSignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError("Couldn't reach Google. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={signIn} disabled={busy} className="shutter mt-8 h-12 w-full">
        {busy ? "Opening Google…" : "Sign in with Google (owner only)"}
      </button>
      {error && (
        <p role="alert" className="mt-3 font-mono text-[11px] text-tally-red">
          {error}
        </p>
      )}
    </>
  );
}
