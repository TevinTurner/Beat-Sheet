import { GoogleSignIn } from "./google-sign-in";

const MESSAGES: Record<string, string> = {
  unauthorized_owner: "That Google account isn't the owner. Access denied and signed out.",
  exchange_failed: "Google sign-in didn't finish. Try again.",
  missing_code: "Google sign-in didn't finish. Try again.",
  not_configured: "The console isn't configured yet. Set the Supabase environment variables.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const message = error ? (MESSAGES[error] ?? "Sign-in failed. Try again.") : null;

  return (
    <main className="flex min-h-dvh items-center justify-center px-5 py-16">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-md rounded-[4px] border border-hairline bg-slate-matte"
      >
        <header className="flex items-center justify-between border-b border-hairline px-6 py-3">
          <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-primary">
            <span className="tally" aria-hidden="true" />
            Restricted access
          </span>
          <span className="font-mono text-[10px] tracking-[0.14em] text-ink-muted">CH-01</span>
        </header>

        <div className="px-6 pb-8 pt-10">
          <h1 id="login-title" className="font-serif text-[56px] leading-none text-ink-primary">
            BeatSheet
          </h1>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
            Owner console // single-user OAuth
          </p>

          {message && (
            <p
              role="alert"
              className="mt-8 flex items-start gap-2 rounded-[3px] border border-tally-red/40 bg-tally-red/5 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-tally-red"
            >
              <span className="tally mt-[5px] shrink-0" aria-hidden="true" />
              {message}
            </p>
          )}

          <GoogleSignIn />

          <p className="mt-6 text-[13px] leading-relaxed text-ink-muted">
            This console opens for one Google account. Any other account is signed out as soon as it returns.
          </p>
        </div>

        <footer className="flex justify-between border-t border-hairline px-6 py-3 font-mono text-[10px] tracking-[0.14em] text-ink-muted">
          <span>AI FINISHING CONSOLE</span>
          <span>v0.2</span>
        </footer>
      </section>
    </main>
  );
}
