"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Tabs, type Section } from "./tabs";
import lib from "./library/library.module.css";
import s from "./app-header.module.css";

/**
 * The sections for Watermark, Settings and a cut: the sidebar on a computer; on a phone, a top bar
 * (lockup, Sign out behind a menu) and the bottom tabs. Inside a cut no section is highlighted.
 */
export function AppHeader({ current }: { current?: Section }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <>
      <Tabs current={current} />
      <header className={s.top}>
        <Image src="/beat-sheet-lockup.svg" alt="Beat Sheet" width={150} height={39} className={s.mark} priority />
        <form action="/auth/signout" method="post" className={s.signout}>
          <button type="submit" className={lib.ghost}>
            Sign out
          </button>
        </form>
        <div className={s.phoneMenu}>
          <button
            ref={button}
            className={lib.menuButton}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="app-menu"
            onClick={() => setOpen((o) => !o)}
          >
            <span aria-hidden="true" className={lib.burger} />
          </button>
          {open && (
            <div id="app-menu" ref={panel} className={s.menuPanel}>
              <form action="/auth/signout" method="post">
                <button type="submit" className={lib.ghost}>
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
      </header>
    </>
  );
}
