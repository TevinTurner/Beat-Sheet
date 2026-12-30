"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatBytes, viewAs } from "@/lib/files";
import s from "./library.module.css";

export type Viewable = {
  id: string;
  kind: string;
  original_name: string;
  size_bytes: number;
  note?: string | null;
};

async function linkFor(id: string, download = false): Promise<string> {
  const res = await fetch(`/api/files/${id}/link${download ? "?download=1" : ""}`, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Couldn't open the file. Try again.");
  return json.url as string;
}

/** Downloads a file under its current name, through a fresh short-lived link. */
export async function downloadFile(id: string) {
  const signed = await linkFor(id, true);
  const a = document.createElement("a");
  a.href = signed;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Opens one file in a popup over the Library (full screen on a phone): stills full size, videos and songs in a player, scripts as typed text.
 * Arrows step through the list it was opened from. Every view and download asks for a fresh short-lived link.
 */
export function Viewer({
  files,
  startId,
  onClose,
  onEdit,
}: {
  files: Viewable[];
  startId: string;
  onClose: () => void;
  /** Shows an Edit details button (the Library has one; Home doesn't). */
  onEdit?: (id: string) => void;
}) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      files.findIndex((f) => f.id === startId),
    ),
  );
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<Element | null>(null);
  const file = files[index];

  const step = useCallback(
    (by: number) => {
      if (files.length < 2) return;
      setError(null);
      setIndex((i) => (i + by + files.length) % files.length);
    },
    [files.length],
  );

  // Focus moves into the viewer and back to the file you opened when it closes.
  useEffect(() => {
    returnTo.current = document.activeElement;
    closeButton.current?.focus();
    return () => (returnTo.current as HTMLElement | null)?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      const typing = (e.target as HTMLElement | null)?.closest("video, audio, input, select, textarea");
      if (typing) return;
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, step]);

  async function download() {
    if (!file) return;
    setDownloading(true);
    try {
      await downloadFile(file.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't download the file.");
    } finally {
      setDownloading(false);
    }
  }

  if (!file) return null;
  return (
    <div className={s.viewerScrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      {files.length > 1 && (
        <button className={`${s.viewerStep} ${s.viewerPrev}`} onClick={() => step(-1)} aria-label="Previous file">
          ‹
        </button>
      )}
      <div className={s.viewerBox} role="dialog" aria-modal="true" aria-labelledby="viewer-title">
        <header className={s.viewerBar}>
          <div className={s.viewerTitle}>
            <h2 id="viewer-title" className={s.viewerName} title={file.original_name}>
              {file.original_name}
            </h2>
            <span className={s.muted}>
              {formatBytes(file.size_bytes)}
              {files.length > 1 && ` · ${index + 1} of ${files.length}`}
            </span>
          </div>
          <div className={s.viewerActions}>
            {onEdit && (
              <button className={s.ghost} onClick={() => onEdit(file.id)}>
                Edit details
              </button>
            )}
            <button className={s.ghost} onClick={download} disabled={downloading}>
              {downloading ? "Preparing…" : "Download"}
            </button>
            <button ref={closeButton} className={s.ghost} onClick={onClose}>
              Close
            </button>
          </div>
        </header>
        {file.note && <p className={s.viewerNote}>Note: {file.note}</p>}

        <div className={s.viewerStage}>
          {error ? (
            <p className={s.error} role="alert">
              {error}
            </p>
          ) : (
            <Stage key={file.id} file={file} />
          )}
        </div>
      </div>
      {files.length > 1 && (
        <button className={`${s.viewerStep} ${s.viewerNext}`} onClick={() => step(1)} aria-label="Next file">
          ›
        </button>
      )}
    </div>
  );
}

type Loaded = { url: string; text?: string } | { error: string };

/** One file's picture, player or script. Keyed by file, so it starts fresh for each one. */
function Stage({ file }: { file: Viewable }) {
  const as = viewAs(file.kind, file.original_name);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [playError, setPlayError] = useState(false);

  useEffect(() => {
    let live = true;
    linkFor(file.id)
      .then(async (url) => {
        if (as !== "text") return { url };
        const res = await fetch(url);
        if (!res.ok) throw new Error("Couldn't read the script. Try again.");
        return { url, text: await res.text() };
      })
      .then(
        (result) => live && setLoaded(result),
        (err) =>
          live &&
          setLoaded({
            error: err instanceof Error ? err.message : "Couldn't open the file.",
          }),
      );
    return () => {
      live = false;
    };
  }, [file.id, as]);

  if (!loaded) return <p className={s.muted}>Opening…</p>;
  if ("error" in loaded)
    return (
      <p className={s.error} role="alert">
        {loaded.error}
      </p>
    );
  if (as === "text")
    return (
      <pre className={s.viewerScript} tabIndex={0} aria-label="Script">
        {loaded.text}
      </pre>
    );
  if (as === "image")
    // A signed, short-lived link: next/image can't optimise or cache it, so a plain img is right here.
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={s.viewerImage} src={loaded.url} alt={file.original_name} />;
  if (as === "video")
    return playError ? (
      <p className={s.muted}>This browser can&apos;t play this video. Download it to watch.</p>
    ) : (
      <video
        className={s.viewerVideo}
        src={loaded.url}
        controls
        playsInline
        preload="metadata"
        onError={() => setPlayError(true)}
      />
    );
  if (as === "audio") return <audio className={s.viewerAudio} src={loaded.url} controls preload="metadata" />;
  return <p className={s.muted}>No preview for this file. Download it to open.</p>;
}
