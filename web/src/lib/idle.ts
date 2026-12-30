/** Signing out after a quiet spell. Pure logic, no browser APIs, so it can be tested on its own. */

/** Signed out after this long with no clicks, typing, scrolling or touches. */
export const IDLE_MS = 30 * 60 * 1000;
/** The "Still there?" warning shows for this long before the sign-out. */
export const WARN_MS = 2 * 60 * 1000;

/** Shared by every Beat Sheet tab, so activity in one keeps the others signed in. */
export const LAST_ACTIVE_KEY = "beat-sheet:last-active";
/** Set for one minute by the sign-in callback; read and cleared by the idle timer. */
export const FRESH_SIGN_IN_COOKIE = "bs_fresh";
/** Written when any tab signs out, so the others follow. */
export const SIGNED_OUT_KEY = "beat-sheet:signed-out";

export type IdleState = { phase: "active" } | { phase: "warn"; msLeft: number } | { phase: "expired" };

export function idleState(lastActive: number, now: number, idleMs = IDLE_MS, warnMs = WARN_MS): IdleState {
  const quiet = now - lastActive;
  if (quiet >= idleMs) return { phase: "expired" };
  if (quiet >= idleMs - warnMs) return { phase: "warn", msLeft: idleMs - quiet };
  return { phase: "active" };
}

/** A stored timestamp, or null when it's missing or unreadable. */
export function readStamp(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** "1:05" from 65,000 ms, rounded up so it never shows 0:00 before the end. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
