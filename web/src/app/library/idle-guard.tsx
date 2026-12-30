"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FRESH_SIGN_IN_COOKIE,
  IDLE_MS,
  LAST_ACTIVE_KEY,
  SIGNED_OUT_KEY,
  countdown,
  idleState,
  readStamp,
} from "@/lib/idle";
import s from "./library.module.css";

const ACTIVITY = ["pointerdown", "keydown", "wheel", "scroll", "touchstart"] as const;

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private windows can refuse storage; the timer still works in this tab.
  }
}
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Tells every other Beat Sheet tab to leave. Called before any sign-out. */
export function announceSignOut() {
  store(SIGNED_OUT_KEY, String(Date.now()));
}

/** Sends the sign-out form, so the session cookie is cleared on the server. */
function signOut(reason: "idle" | "manual") {
  announceSignOut();
  const form = document.createElement("form");
  form.method = "post";
  form.action = "/auth/signout";
  const field = document.createElement("input");
  field.type = "hidden";
  field.name = "reason";
  field.value = reason;
  form.appendChild(field);
  document.body.appendChild(form);
  form.submit();
}

/**
 * Signs you out after 30 minutes with no activity, with a two-minute warning first.
 * An upload in progress (`busy`) or a video or song playing counts as activity. Activity in any
 * Beat Sheet tab keeps every tab signed in, and signing out in one signs them all out.
 */
export function IdleGuard({ busy }: { busy: boolean }) {
  const router = useRouter();
  const [msLeft, setMsLeft] = useState<number | null>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);

  const markActive = useCallback((force = false) => {
    const now = Date.now();
    // Write at most every few seconds; scrolling fires many events. Compares with the shared
    // stamp, not this tab's last write, so another tab's older value never wins.
    const stored = readStamp(read(LAST_ACTIVE_KEY)) ?? 0;
    if (!force && now - stored < 5000) return;
    store(LAST_ACTIVE_KEY, String(now));
  }, []);

  useEffect(() => {
    // A fresh sign-in starts the clock. Otherwise, opening Beat Sheet after a long gap
    // (a browser that kept you signed in overnight) signs out straight away.
    const fresh = document.cookie.split("; ").includes(`${FRESH_SIGN_IN_COOKIE}=1`);
    if (fresh) document.cookie = `${FRESH_SIGN_IN_COOKIE}=; Max-Age=0; Path=/library; SameSite=Lax; Secure`;
    const last = readStamp(read(LAST_ACTIVE_KEY));
    if (fresh || last === null || idleState(last, Date.now()).phase !== "expired") markActive(true);

    const onActivity = () => {
      // While the warning shows, only the buttons count, so a stray scroll doesn't hide it.
      if (document.querySelector("[data-idle-warning]")) return;
      markActive();
    };
    ACTIVITY.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));

    const onStorage = (e: StorageEvent) => {
      if (e.key === SIGNED_OUT_KEY && !leaving.current) {
        leaving.current = true;
        router.replace("/?e=signed-out");
      }
    };
    window.addEventListener("storage", onStorage);

    // The library's own Sign out button tells the other tabs too.
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement | null;
      if (form?.action.endsWith("/auth/signout")) announceSignOut();
    };
    document.addEventListener("submit", onSubmit, true);

    return () => {
      ACTIVITY.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [markActive, router]);

  useEffect(() => {
    const tick = () => {
      if (leaving.current) return;
      const playing = Array.from(document.querySelectorAll<HTMLMediaElement>("video, audio")).some((m) => !m.paused);
      if (busy || playing) markActive();
      const last = readStamp(read(LAST_ACTIVE_KEY)) ?? Date.now();
      const state = idleState(last, Date.now());
      if (state.phase === "expired") {
        leaving.current = true;
        signOut("idle");
      } else setMsLeft(state.phase === "warn" ? state.msLeft : null);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [busy, markActive]);

  const warning = msLeft !== null;
  useEffect(() => {
    if (warning) stayButton.current?.focus();
  }, [warning]);

  if (!warning) return null;
  return (
    <div className={s.scrim} data-idle-warning>
      <div
        className={`${s.sheet} ${s.small}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-title"
        aria-describedby="idle-body"
      >
        <h2 id="idle-title" className={s.h2}>
          Still there?
        </h2>
        <p id="idle-body">
          You&apos;ll be signed out in <strong className={s.countdown}>{countdown(msLeft)}</strong>. Beat Sheet signs
          out after {IDLE_MS / 60000} minutes without activity, to keep your episodes safe.
        </p>
        <div className={s.actions}>
          <button type="button" className={s.ghost} onClick={() => signOut("manual")}>
            Sign out now
          </button>
          <button
            ref={stayButton}
            type="button"
            className={s.primary}
            onClick={() => {
              markActive(true);
              setMsLeft(null);
            }}
          >
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  );
}
