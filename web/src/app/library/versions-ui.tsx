"use client";

import { useEffect, useRef } from "react";
import { formatBytes } from "@/lib/files";
import { storageLevel } from "@/lib/versions";
import type { FileRow } from "./library";
import s from "./library.module.css";

const when = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/**
 * A file's versions, newest first. The newest is the one the library shows and the watermark station
 * and script reading use; earlier ones are kept to open, download or delete.
 */
export function VersionsDialog({
  current,
  earlier,
  onClose,
  onOpen,
  onDownload,
  onReplace,
  onDelete,
}: {
  current: FileRow;
  earlier: FileRow[];
  onClose: () => void;
  onOpen: (f: FileRow, list: FileRow[]) => void;
  onDownload: (f: FileRow) => void;
  onReplace: () => void;
  onDelete: (f: FileRow) => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [onClose]);

  const all = [current, ...earlier];
  return (
    <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`${s.sheet} ${s.small}`} role="dialog" aria-modal="true" aria-labelledby="versions-title">
        <h2 id="versions-title" className={s.h2}>
          Versions of {current.original_name}
        </h2>
        <p className={s.muted}>
          The newest is the one the library shows and the watermark station uses. Deleting it brings the one before
          back.
        </p>
        <ol className={s.versions}>
          {all.map((f, i) => (
            <li key={f.id} className={s.versionRow}>
              <span className={s.versionNo}>v{all.length - i}</span>
              <span className={s.fileMain}>
                <span className={s.fileName} title={f.original_name}>
                  {f.original_name}
                </span>
                <span className={s.sub}>
                  {i === 0 ? "Current · " : ""}
                  {when(f.created_at)} · {formatBytes(f.size_bytes)}
                </span>
              </span>
              <span className={s.versionActions}>
                <button className={s.link} onClick={() => onOpen(f, all)}>
                  Open
                </button>
                <button className={s.link} onClick={() => onDownload(f)}>
                  Download
                </button>
                {i > 0 && (
                  <button className={s.link} onClick={() => onDelete(f)}>
                    Delete
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
        <div className={s.actions}>
          <button className={s.ghost} onClick={onReplace}>
            Replace with a new version…
          </button>
          <button ref={close} className={s.primary} onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** How much of the storage plan is used. Recently deleted counts until it's emptied. */
export function StorageMeter({ used, limit }: { used: number; limit: number }) {
  const level = storageLevel(used, limit);
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className={s.meter} data-level={level}>
      <div className={s.meterHead}>
        <span>Storage</span>
        <span>
          {formatBytes(used)} of {formatBytes(limit)}
        </span>
      </div>
      <div
        className={s.meterBar}
        role="meter"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${formatBytes(used)} of ${formatBytes(limit)}`}
      >
        <span style={{ width: `${pct}%` }} />
      </div>
      {level !== "ok" && (
        <p className={s.meterNote}>
          {level === "full" ? "Storage is full." : "Storage is getting full."} Files in Recently deleted still count;
          delete them for good to make room.
        </p>
      )}
    </div>
  );
}
