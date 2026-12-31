"use client";

import { useEffect, useRef, useState } from "react";
import { daysLeft, type Destination } from "@/lib/bulk";
import { formatBytes } from "@/lib/files";
import type { Collection, DeletedSeries, Episode, FileRow, Season, Series } from "./library";
import { Tile } from "./tile";
import s from "./library.module.css";

/**
 * The bar that slides up while files are selected: what can be done to all of them at once.
 * In Recently deleted it offers Restore and Delete for good instead.
 */
export function BulkBar({
  count,
  total,
  deletedView,
  watermarkable,
  busy,
  onSelectAll,
  onClear,
  onMove,
  onCollect,
  onUncollect,
  onWatermark,
  onDownload,
  onDelete,
  onRestore,
  onPurge,
}: {
  count: number;
  total: number;
  deletedView: boolean;
  watermarkable: number;
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onMove: () => void;
  onCollect: () => void;
  /** Only inside a collection: take them out of it (the files stay). */
  onUncollect?: () => void;
  onWatermark: () => void;
  onDownload: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onPurge: () => void;
}) {
  return (
    <div className={s.bulkBar} role="toolbar" aria-label={`${count} selected`}>
      <span className={s.bulkCount}>
        <b>{count}</b> selected
      </span>
      {count < total && (
        <button className={s.link} onClick={onSelectAll}>
          Select all {total}
        </button>
      )}
      <span className={s.bulkGrow} />
      {deletedView ? (
        <>
          <button className={s.ghost} onClick={onRestore} disabled={busy}>
            Restore
          </button>
          <button className={s.danger} onClick={onPurge} disabled={busy}>
            Delete for good
          </button>
        </>
      ) : (
        <>
          <button className={s.ghost} onClick={onMove} disabled={busy}>
            Move to…
          </button>
          {onUncollect ? (
            <button className={s.ghost} onClick={onUncollect} disabled={busy}>
              Remove from collection
            </button>
          ) : (
            <button className={s.ghost} onClick={onCollect} disabled={busy}>
              Add to collection…
            </button>
          )}
          <button
            className={s.ghost}
            onClick={onWatermark}
            disabled={busy || watermarkable === 0}
            title={watermarkable === 0 ? "Only ready stills and episodes can be watermarked." : undefined}
          >
            Watermark{watermarkable > 0 && watermarkable < count ? ` ${watermarkable}` : ""}
          </button>
          <button className={s.ghost} onClick={onDownload} disabled={busy}>
            Download
          </button>
          <button className={s.danger} onClick={onDelete} disabled={busy}>
            Delete
          </button>
        </>
      )}
      <button className={s.bulkClose} onClick={onClear} aria-label="Clear the selection">
        ×
      </button>
    </div>
  );
}

/** A short notice at the bottom of the screen, with Undo when there is something to undo. */
export function Toast({
  message,
  raised,
  onUndo,
  onClose,
}: {
  message: string;
  /** Sits above the bulk bar while that's showing. */
  raised?: boolean;
  onUndo?: () => void;
  onClose: () => void;
}) {
  return (
    <div className={`${s.toast} ${raised ? s.toastRaised : ""}`} role="status" aria-live="polite">
      <span>{message}</span>
      {onUndo && (
        <button className={s.toastUndo} onClick={onUndo}>
          Undo
        </button>
      )}
      <button className={s.bulkClose} onClick={onClose} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}

const NEW = "new";

/**
 * Where the selected files belong: a series, a season or an episode (or a new season or episode).
 * This is their home; collections are separate and stay as they are.
 */
export function MoveDialog({
  count,
  series,
  seasons,
  episodes,
  defaultSeriesId,
  hasScripts,
  onCancel,
  onMove,
}: {
  count: number;
  series: Series[];
  seasons: Season[];
  episodes: Episode[];
  defaultSeriesId: string | null;
  hasScripts: boolean;
  onCancel: () => void;
  onMove: (to: Destination) => Promise<void>;
}) {
  const [seriesId, setSeriesId] = useState(defaultSeriesId ?? series[0]?.id ?? "");
  const [seasonId, setSeasonId] = useState("");
  const [episodeId, setEpisodeId] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [onCancel]);

  const seriesSeasons = seasons.filter((x) => x.series_id === seriesId).sort((a, b) => a.number - b.number);
  const seasonEpisodes = episodes.filter((e) => e.season_id === seasonId).sort((a, b) => a.number - b.number);
  const asksNumber = seasonId === NEW || episodeId === NEW;

  function destination(): Destination | string {
    if (!seriesId) return "Choose a series.";
    const number = Number(newNumber);
    if (seasonId === NEW)
      return Number.isInteger(number) && number >= 1 && number <= 99
        ? { type: "newSeason", seriesId, number }
        : "Enter a season number from 1 to 99.";
    if (!seasonId) return { type: "series", seriesId };
    if (episodeId === NEW)
      return Number.isInteger(number) && number >= 1 && number <= 999
        ? { type: "newEpisode", seasonId, number }
        : "Enter an episode number from 1 to 999.";
    return episodeId ? { type: "episode", episodeId } : { type: "season", seasonId };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const to = destination();
    if (typeof to === "string") return setError(to);
    setBusy(true);
    setError(null);
    try {
      await onMove(to);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't move them. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <form
        className={`${s.sheet} ${s.small}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-title"
        onSubmit={submit}
      >
        <h2 id="move-title" className={s.h2}>
          Move {count} {count === 1 ? "file" : "files"}
        </h2>
        {series.length === 0 ? (
          <p className={s.muted}>Make a series first (+ New in the side list).</p>
        ) : (
          <>
            <label className={s.field}>
              Series
              <select
                ref={first}
                className={s.select}
                value={seriesId}
                onChange={(e) => {
                  setSeriesId(e.target.value);
                  setSeasonId("");
                  setEpisodeId("");
                }}
              >
                {series.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.field}>
              Season
              <select
                className={s.select}
                value={seasonId}
                onChange={(e) => {
                  setSeasonId(e.target.value);
                  setEpisodeId("");
                }}
              >
                <option value="">For the whole series</option>
                {seriesSeasons.map((x) => (
                  <option key={x.id} value={x.id}>
                    Season {x.number}
                  </option>
                ))}
                <option value={NEW}>New season…</option>
              </select>
            </label>
            {seasonId && seasonId !== NEW && (
              <label className={s.field}>
                Episode
                <select className={s.select} value={episodeId} onChange={(e) => setEpisodeId(e.target.value)}>
                  <option value="">For the whole season</option>
                  {seasonEpisodes.map((x) => (
                    <option key={x.id} value={x.id}>
                      Episode {x.number}
                      {x.title ? `: ${x.title}` : ""}
                    </option>
                  ))}
                  <option value={NEW}>New episode…</option>
                </select>
              </label>
            )}
            {asksNumber && (
              <label className={s.field}>
                {seasonId === NEW ? "Season number" : "Episode number"}
                <input
                  className={s.input}
                  inputMode="numeric"
                  value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  autoFocus
                />
              </label>
            )}
            <p className={s.muted}>
              Watermarked copies move with their originals. Collections stay as they are.
              {hasScripts && " The script and songs always go to the whole series, so any episode can use them."}
            </p>
          </>
        )}

        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          <button type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.primary} disabled={busy}>
            {busy ? "Moving…" : "Move"}
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * Adds the selected files to a collection: one you already have, or a new one named here.
 * A file can be in any number of collections; its series and episode don't change.
 */
export function CollectDialog({
  count,
  collections,
  onCancel,
  onCollect,
}: {
  count: number;
  collections: Collection[];
  onCancel: () => void;
  onCollect: (pick: { id: string } | { name: string }) => Promise<void>;
}) {
  const [choice, setChoice] = useState(collections[0]?.id ?? NEW);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnTo?.focus?.();
    };
  }, [onCancel]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.replace(/\s+/g, " ").trim();
    if (choice === NEW && !clean) return setError("Give the new collection a name.");
    if (choice === NEW && collections.some((c) => c.name.toLowerCase() === clean.toLowerCase()))
      return setError("You already have a collection with that name.");
    setBusy(true);
    setError(null);
    try {
      await onCollect(choice === NEW ? { name: clean } : { id: choice });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add them. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <form
        className={`${s.sheet} ${s.small}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="collect-title"
        onSubmit={submit}
      >
        <h2 id="collect-title" className={s.h2}>
          Add {count} {count === 1 ? "file" : "files"} to a collection
        </h2>
        <label className={s.field}>
          Collection
          <select ref={first} className={s.select} value={choice} onChange={(e) => setChoice(e.target.value)}>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.file_ids.length})
              </option>
            ))}
            <option value={NEW}>New collection…</option>
          </select>
        </label>
        {choice === NEW && (
          <label className={s.field}>
            Name
            <input
              className={s.input}
              value={name}
              maxLength={80}
              placeholder="Instagram picks"
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>
        )}
        <p className={s.muted}>
          A collection is a hand-picked set, like &ldquo;Press kit&rdquo;. A file can be in several, and it stays in its
          episode too.
        </p>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          <button type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.primary} disabled={busy}>
            {busy ? "Adding…" : "Add"}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Asks before something that can't be undone. Cancel has focus, so pressing Enter by habit never confirms. */
export function ConfirmDialog({
  title,
  body,
  action,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => returnTo?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      setBusy(false);
    }
  }

  return (
    <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div
        className={`${s.sheet} ${s.small}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
      >
        <h2 id="confirm-title" className={s.h2}>
          {title}
        </h2>
        <p id="confirm-body" className={s.muted}>
          {body}
        </p>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          <button ref={cancel} type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.danger} onClick={confirm} disabled={busy}>
            {busy ? "Working…" : action}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Files in Recently deleted: how long each has left, and Restore or Delete for good. */
export function DeletedList({
  series = [],
  onRestoreSeries,
  onPurgeSeries,
  files,
  selected,
  onSelect,
  onRestore,
  onPurge,
}: {
  series?: DeletedSeries[];
  onRestoreSeries?: (id: string) => void;
  onPurgeSeries?: (target: DeletedSeries) => void;
  files: FileRow[];
  selected: Set<string>;
  onSelect: (id: string, shift: boolean) => void;
  onRestore: (ids: string[]) => void;
  onPurge: (ids: string[]) => void;
}) {
  if (!files.length && !series.length)
    return (
      <div className={s.empty}>
        <p className={s.emptyTitle}>Nothing in Recently deleted.</p>
        <p className={s.muted}>Deleted files wait here for 30 days before they&apos;re removed for good.</p>
      </div>
    );
  return (
    <>
      <p className={s.muted}>Deleted files wait here for 30 days, then they&apos;re removed for good.</p>
      {series.length > 0 && (
        <ul className={s.files} aria-label="Deleted series">
          {series.map((x) => {
            const left = daysLeft(x.deleted_at);
            return (
              <li key={x.id} className={`${s.file} ${s.seriesRow}`}>
                <span className={s.seriesMark} aria-hidden="true">
                  ▤
                </span>
                <span className={s.fileMain}>
                  <span className={s.fileName} title={x.title}>
                    {x.title}
                  </span>
                  <span className={s.sub}>
                    <span className={s.copyBadge}>Series</span>
                    <span>
                      {x.files} {x.files === 1 ? "file" : "files"} with it
                    </span>
                    <span>{left === 0 ? "Removed today" : `${left} ${left === 1 ? "day" : "days"} left`}</span>
                  </span>
                </span>
                <span className={s.deletedActions}>
                  <button className={s.link} onClick={() => onRestoreSeries?.(x.id)}>
                    Restore series
                  </button>
                  <button className={s.link} onClick={() => onPurgeSeries?.(x)}>
                    Delete for good
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {files.length > 0 && (
        <ul className={s.files}>
          {files.map((f) => {
            const left = f.deleted_at ? daysLeft(f.deleted_at) : 30;
            return (
              <li key={f.id} className={s.file}>
                <Check id={f.id} name={f.original_name} checked={selected.has(f.id)} onSelect={onSelect} />
                <Tile kind={f.kind} url={f.thumb_url} />
                <span className={s.fileMain}>
                  <span className={s.fileName} title={f.original_name}>
                    {f.original_name}
                  </span>
                  <span className={s.sub}>
                    {f.source_file_id && <span className={s.copyBadge}>Watermarked</span>}
                    <span>{left === 0 ? "Removed today" : `${left} ${left === 1 ? "day" : "days"} left`}</span>
                    <span>{formatBytes(f.size_bytes)}</span>
                  </span>
                </span>
                <span className={s.deletedActions}>
                  <button className={s.link} onClick={() => onRestore([f.id])}>
                    Restore
                  </button>
                  <button className={s.link} onClick={() => onPurge([f.id])}>
                    Delete for good
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** A row's tick box. Shift-click selects everything between it and the last one ticked. */
export function Check({
  id,
  name,
  checked,
  onSelect,
  className,
}: {
  id: string;
  name: string;
  checked: boolean;
  onSelect: (id: string, shift: boolean) => void;
  className?: string;
}) {
  return (
    <label className={`${s.check} ${className ?? ""}`}>
      <input
        type="checkbox"
        data-select={id}
        checked={checked}
        aria-label={`Select ${name}`}
        onChange={() => undefined}
        onClick={(e) => onSelect(id, e.shiftKey)}
      />
    </label>
  );
}
