"use client";

import { useEffect, useState } from "react";
import { clock, type DailiesItem } from "@/lib/dailies";
import { matchFootage, type PastCutsResponse, type SavedCut } from "@/lib/past-cuts";

const WHEN = new Intl.DateTimeFormat(undefined, { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : WHEN.format(d).toUpperCase();
}

/** The archive: every cut Auto-direct saved, newest first. Opening one brings its plan back. */
export function PastCuts({
  refreshKey,
  openId,
  onOpen,
}: {
  refreshKey: number;
  openId: string | null;
  onOpen: (cut: SavedCut, monthUsd: number, capUsd: number) => void;
}) {
  const [data, setData] = useState<PastCutsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/cuts", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as (PastCutsResponse & { error?: string }) | null;
        if (!res.ok || !body) throw new Error(body?.error ?? "Couldn't load your past cuts.");
        if (live) {
          setData(body);
          setError(null);
        }
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : "Couldn't load your past cuts."));
    return () => {
      live = false;
    };
  }, [refreshKey]);

  const cuts = data?.cuts ?? [];
  const shown = all ? cuts : cuts.slice(0, 5);

  return (
    <section aria-labelledby="past-cuts-title" className="rounded-[4px] border border-hairline bg-slate-matte">
      <div className="flex items-center justify-between border-b border-hairline px-5 py-3">
        <h2 id="past-cuts-title" className="font-mono text-[11px] tracking-[0.18em] text-amber-tungsten">
          PAST CUTS // ARCHIVE
        </h2>
        {data && (
          <span className="font-mono text-[10px] tracking-[0.14em] text-ink-muted">
            {String(cuts.length).padStart(2, "0")} SAVED · MONTH ${data.monthUsd.toFixed(2)} OF ${data.capUsd}
          </span>
        )}
      </div>
      {error ? (
        <p role="alert" className="px-5 py-4 text-[13px] text-tally-red">
          {error}
        </p>
      ) : !data ? (
        <p className="px-5 py-4 font-mono text-[11px] tracking-[0.12em] text-ink-muted">LOADING THE ARCHIVE…</p>
      ) : cuts.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-ink-muted">
          Nothing here yet. Every cut Auto-direct makes is saved here, so you can come back to it.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-hairline">
            {shown.map((cut) => {
              const open = cut.id === openId;
              return (
                <li
                  key={cut.id}
                  className={`grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 ${
                    open ? "bg-amber-tungsten/[0.06]" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">
                      {when(cut.created_at)} · {cut.cut_format.toUpperCase()} · {cut.genre_trope.toUpperCase()} ·{" "}
                      {cut.aspect_ratio}
                    </p>
                    <p className="mt-1 truncate text-[14px] text-ink-primary">{cut.poster_plan_json.tagline}</p>
                    <p className="mt-1 truncate font-mono text-[10px] tracking-[0.1em] text-ink-muted">
                      {cut.edl_json.edl.length} BEATS · ${cut.costUsd.toFixed(2)}
                      {cut.director_note ? ` · NOTE “${cut.director_note}”` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="key"
                    aria-pressed={open}
                    aria-label={`Open the cut from ${when(cut.created_at)}: ${cut.poster_plan_json.tagline}`}
                    onClick={() => onOpen(cut, data.monthUsd, data.capUsd)}
                  >
                    {open ? "Opened" : "Open"}
                  </button>
                </li>
              );
            })}
          </ul>
          {cuts.length > 5 && (
            <div className="border-t border-hairline px-5 py-2">
              <button
                type="button"
                className="font-mono text-[10px] tracking-[0.14em] text-ink-muted hover:text-ink-primary"
                onClick={() => setAll((a) => !a)}
              >
                {all ? "SHOW THE LATEST 5" : `SHOW ALL ${cuts.length}`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Shown while a past cut is open: which clips it needs, which are in the tray, and the way to
 * screening. Footage never leaves the browser, so a saved cut needs its clips dropped in again.
 */
export function ReopenBanner({
  cut,
  items,
  fetching,
  error,
  onScreen,
  onClose,
}: {
  cut: SavedCut;
  items: DailiesItem[];
  fetching: string | null;
  error: string | null;
  onScreen: () => void;
  onClose: () => void;
}) {
  const clips = cut.edl_json.clips;
  const matched = matchFootage(clips, items);
  const linked = clips.filter((c) => items.some((i) => i.id === c.id)).length;
  const reading = items.some((i) => i.kind === "video" && i.status === "reading");
  const extras = [
    cut.edl_json.score && { what: "SCORE", file: cut.edl_json.score, have: items.some((i) => i.kind === "audio") },
    cut.edl_json.stamp && { what: "STAMP", file: cut.edl_json.stamp, have: items.some((i) => i.kind === "image") },
  ].filter(Boolean) as { what: string; file: { name: string }; have: boolean }[];
  const ready = linked === clips.length;

  return (
    <section
      aria-labelledby="reopen-title"
      className="rounded-[4px] border border-amber-tungsten/40 bg-console-elevated px-5 py-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p id="reopen-title" className="font-mono text-[11px] tracking-[0.18em] text-amber-tungsten">
            REOPENING // {when(cut.created_at)} · {cut.cut_format.toUpperCase()}
          </p>
          <p className="mt-1 text-[14px] text-ink-primary">{cut.poster_plan_json.tagline}</p>
          <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-muted">
            {ready
              ? "All its footage is in the tray. Open it to watch, re-roll or make posters."
              : fetching
                ? "Bringing its footage back from your storage."
                : "Some of its footage isn't in your storage (it was made before footage was saved, or the file was over 50 MB or deleted). Drop the same clip in the tray once and it's saved from then on. The beats and social copy open now."}
          </p>
          {(fetching || error) && (
            <p
              role={error ? "alert" : "status"}
              className={`mt-2 font-mono text-[10px] tracking-[0.12em] ${error ? "text-tally-red" : "text-amber-tungsten"}`}
            >
              {error ?? fetching}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="key" onClick={onClose}>
            Close
          </button>
          <button type="button" className="shutter h-10 px-4" onClick={onScreen}>
            {ready ? "Open in 02 Screening" : "Open without footage"}
          </button>
        </div>
      </div>
      <ul className="mt-3 grid gap-1.5 font-mono text-[11px] tracking-[0.08em]">
        {clips.map((c) => {
          const on = items.some((i) => i.id === c.id) || matched.has(c.id);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3">
              <span aria-hidden="true" className={on ? "text-amber-tungsten" : "text-ink-muted"}>
                {on ? "●" : "○"}
              </span>
              <span className="text-ink-primary">{c.label}</span>
              <span className="text-ink-muted">
                {c.name ?? "file name not saved"} · {clock(c.durationSec)}
              </span>
              <span className={on ? "text-amber-tungsten" : "text-ink-muted"}>
                {on ? "LINKED" : reading ? "READING THE TRAY…" : "DROP IT IN THE TRAY"}
              </span>
            </li>
          );
        })}
        {extras.map((e) => (
          <li key={e.what} className="flex flex-wrap items-center gap-x-3">
            <span aria-hidden="true" className={e.have ? "text-amber-tungsten" : "text-ink-muted"}>
              {e.have ? "●" : "○"}
            </span>
            <span className="text-ink-primary">{e.what}</span>
            <span className="text-ink-muted">{e.file.name}</span>
            <span className="text-ink-muted">{e.have ? "IN THE TRAY" : "OPTIONAL"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
