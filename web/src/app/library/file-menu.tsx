"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import s from "./library.module.css";

type Collection = { id: string; name: string };

/**
 * The ⋯ menu on each file: Open, Edit details, Collections (tick to add, untick to take out), Download,
 * Watermark (stills and episodes), Delete.
 * A small popover on a computer (it opens upward near the bottom of the window); a sheet that
 * slides up from the bottom on a phone. Arrow keys move between items, Esc closes it.
 */
export function FileMenu({
  name,
  inCollections,
  collections,
  canOpen,
  className,
  onOpen,
  onEdit,
  onToggleCollection,
  onDownload,
  onWatermark,
  onReplace,
  onVersions,
  versions,
  onDelete,
}: {
  name: string;
  inCollections: string[];
  collections: Collection[];
  canOpen: boolean;
  className?: string;
  onOpen: () => void;
  onEdit: () => void;
  onToggleCollection: (collectionId: string, add: boolean) => void;
  onDownload: () => void;
  onWatermark?: () => void;
  /** Upload a new version in this file's place (originals only). */
  onReplace?: () => void;
  /** How many versions there are (2 or more shows Earlier versions). */
  versions?: number;
  onVersions?: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"main" | "collections">("main");
  const [up, setUp] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  function items() {
    return Array.from(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])") ?? []);
  }

  function close(returnFocus = true) {
    setOpen(false);
    setPage("main");
    if (returnFocus) button.current?.focus();
  }

  function toggle() {
    if (open) return close();
    const r = button.current?.getBoundingClientRect();
    setUp(!!r && window.innerHeight - r.bottom < 300);
    setPage("main");
    setOpen(true);
  }

  // Focus the first item whenever the menu opens or changes page; close on a click outside.
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) {
        setOpen(false);
        setPage("main");
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open, page]);

  function onKey(e: KeyboardEvent) {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => list[(n + list.length) % list.length]?.focus();
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Escape") {
      e.stopPropagation();
      if (page === "collections") setPage("main");
      else close();
    } else if (e.key === "ArrowLeft" && page === "collections") setPage("main");
    else if (e.key === "Tab") return close(false);
    else return;
    e.preventDefault();
  }

  function pick(action: () => void) {
    close();
    action();
  }

  return (
    <div className={`${s.menuWrap} ${className ?? ""}`}>
      <button
        ref={button}
        className={s.more}
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="5" cy="12" r="1.7" />
          <circle cx="12" cy="12" r="1.7" />
          <circle cx="19" cy="12" r="1.7" />
        </svg>
      </button>
      {open && (
        <>
          <div className={s.menuScrim} aria-hidden="true" />
          <div
            ref={menu}
            role="menu"
            aria-label={name}
            className={`${s.fileMenu} ${up ? s.menuUp : ""}`}
            onKeyDown={onKey}
          >
            <p className={s.menuTitle}>{name}</p>
            {page === "main" ? (
              <>
                {canOpen && (
                  <button role="menuitem" className={s.menuItem} onClick={() => pick(onOpen)}>
                    Open
                  </button>
                )}
                <button role="menuitem" className={s.menuItem} onClick={() => pick(onEdit)}>
                  Edit details
                </button>
                <button
                  role="menuitem"
                  aria-haspopup="menu"
                  className={s.menuItem}
                  onClick={() => setPage("collections")}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      setPage("collections");
                    }
                  }}
                >
                  Collections <span aria-hidden="true">›</span>
                </button>
                {canOpen && (
                  <button role="menuitem" className={s.menuItem} onClick={() => pick(onDownload)}>
                    Download
                  </button>
                )}
                {onWatermark && (
                  <button role="menuitem" className={s.menuItem} onClick={() => pick(onWatermark)}>
                    Watermark
                  </button>
                )}
                {onReplace && (
                  <button role="menuitem" className={s.menuItem} onClick={() => pick(onReplace)}>
                    Replace with a new version…
                  </button>
                )}
                {onVersions && (versions ?? 1) > 1 && (
                  <button role="menuitem" className={s.menuItem} onClick={() => pick(onVersions)}>
                    Earlier versions ({(versions ?? 1) - 1})
                  </button>
                )}
                <hr className={s.menuRule} />
                <button role="menuitem" className={`${s.menuItem} ${s.menuDanger}`} onClick={() => pick(onDelete)}>
                  Delete…
                </button>
              </>
            ) : (
              <>
                <button role="menuitem" className={`${s.menuItem} ${s.menuBack}`} onClick={() => setPage("main")}>
                  <span aria-hidden="true">‹</span> Back
                </button>
                <hr className={s.menuRule} />
                {collections.map((c) => {
                  const on = inCollections.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      role="menuitemcheckbox"
                      aria-checked={on}
                      className={s.menuItem}
                      onClick={() => pick(() => onToggleCollection(c.id, !on))}
                    >
                      {c.name}
                      {on && <span aria-hidden="true">✓</span>}
                    </button>
                  );
                })}
                {collections.length === 0 && (
                  <p className={s.menuEmpty}>
                    No collections yet. Make one with + New in the side list, or tick files and choose Add to
                    collection.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
