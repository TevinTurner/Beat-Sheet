"use client";

import { useState } from "react";
import { PARSER_VERSION } from "@/lib/fountain";
import { matchEpisodes, scriptSeason, type EpisodeMatch, type Outline } from "@/lib/script-outline";
import type { StoryNotesRow } from "@/lib/story-notes";
import type { Episode, FileRow, Season } from "./library";
import { StoryNotesPanel } from "./story-notes-panel";
import s from "./library.module.css";

export type ScriptReadingRow = {
  file_id: string;
  parser: number;
  outline: Outline;
  warnings: string[];
  read_at: string;
  /** The most an AI reading of this script can cost (Read with AI), worked out on the server. */
  ai_ceiling_usd: number;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function post(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
}

/**
 * What the series script contains, read in plain code when it was uploaded: its season, each
 * episode with its scenes and lines, who speaks, and anything worth fixing in the script. Then
 * each script episode is matched to a Library episode by number, and the owner confirms it.
 */
export function ScriptPanel({
  file,
  reading,
  notes,
  seasons,
  episodes,
  onChanged,
}: {
  file: FileRow;
  reading: ScriptReadingRow | null;
  notes: StoryNotesRow | null;
  seasons: Season[];
  episodes: Episode[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);

  async function run(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await post(url, body);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const readAgain = () => run(`/api/files/${file.id}/reading`, {});
  const confirm = (numbers: number[]) => run(`/api/files/${file.id}/reading/confirm`, { episodes: numbers });

  if (!reading)
    return (
      <section className={s.season} aria-labelledby="script-h">
        <h2 id="script-h" className={s.h2}>
          The script
        </h2>
        <div className={s.epCard}>
          <p className={s.muted}>
            <b>{file.original_name}</b> hasn&apos;t been read yet. Reading it finds the episodes, scenes and who speaks.
            It&apos;s plain code, so it costs nothing.
          </p>
          <div>
            <button className={s.ghostSmall} disabled={busy} onClick={readAgain}>
              {busy ? "Reading…" : "Read the script"}
            </button>
          </div>
          {error && (
            <p className={s.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </section>
    );

  const { outline } = reading;
  const season = scriptSeason(outline, seasons);
  const matches = matchEpisodes(outline, seasons, episodes);
  const waiting = matches.filter((m) => m.state !== "confirmed");
  const c = outline.counts;
  // Once every episode is matched there's nothing to do here, so it folds to one line.
  const allMatched = matches.length > 0 && waiting.length === 0;
  const folded = allMatched && !details;
  const facts = [
    // The title page usually names the season already.
    outline.title?.includes(`Season ${season}`) ? null : `Season ${season}`,
    plural(c.episodes, "episode"),
    plural(c.scenes, "scene"),
    plural(c.lines, "spoken line"),
    c.flashbacks ? plural(c.flashbacks, "flashback") : null,
    c.dreams ? plural(c.dreams, "dream or imagined scene", "dream or imagined scenes") : null,
    c.offscreen ? `${plural(c.offscreen, "voice-over or off-screen line")}` : null,
  ].filter(Boolean);

  return (
    <section className={s.season} aria-labelledby="script-h">
      <h2 id="script-h" className={s.h2}>
        What the script contains
      </h2>
      <div className={s.epCard}>
        <p className={s.scriptFacts}>
          {outline.title && <b>{outline.title}. </b>}
          {facts.join(" · ")}
        </p>
        {folded && (
          <p className={s.muted}>
            <span className={s.ok}>
              ✓ {matches.length === 1 ? "Its episode is" : `All ${matches.length} episodes are`} matched.
            </span>{" "}
            <button className={s.link} aria-expanded={false} onClick={() => setDetails(true)}>
              Show details
            </button>
          </p>
        )}
        {!folded && !outline.season && c.episodes > 0 && (
          <p className={s.muted}>The script doesn&apos;t say its season, so it&apos;s matched to Season {season}.</p>
        )}
        {!folded && outline.characters.length > 0 && (
          <p className={s.muted}>
            <b>Who speaks:</b> {outline.characters.map((x) => `${x.name} (${x.lines})`).join(", ")}
          </p>
        )}

        {!folded && matches.length > 0 && (
          <>
            <div className={s.epHead}>
              <h3 className={s.epName}>Episodes in the script</h3>
              <span className={s.grow} />
              {waiting.length > 1 && (
                <button
                  className={s.ghostSmall}
                  disabled={busy}
                  onClick={() => confirm(waiting.map((m) => m.script.number))}
                >
                  Confirm all {waiting.length}
                </button>
              )}
            </div>
            <ol className={s.scriptEps}>
              {matches.map((m) => (
                <MatchRow
                  key={m.script.number}
                  m={m}
                  season={season}
                  busy={busy}
                  onConfirm={() => confirm([m.script.number])}
                />
              ))}
            </ol>
            <p className={s.muted}>
              Confirming ties each script episode to its place in the Library, so its video can be checked against the
              script later. An episode the Library doesn&apos;t have yet is added, and an empty title takes the
              script&apos;s.
              {allMatched && (
                <>
                  {" "}
                  <button className={s.link} aria-expanded={true} onClick={() => setDetails(false)}>
                    Hide details
                  </button>
                </>
              )}
            </p>
          </>
        )}

        {c.episodes > 0 && reading.parser >= PARSER_VERSION && (
          <StoryNotesPanel
            fileId={file.id}
            row={notes}
            ceilingUsd={reading.ai_ceiling_usd}
            titles={Object.fromEntries(outline.episodes.map((e) => [e.number, e.title]))}
            onChanged={onChanged}
          />
        )}

        {!folded && reading.warnings.length > 0 && (
          <div>
            <button className={s.link} aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? "Hide" : "Show"} {plural(reading.warnings.length, "note")} on the script
            </button>
            {open && (
              <ul className={s.scriptNotes}>
                {reading.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {reading.parser < PARSER_VERSION && (
          <p className={s.muted}>
            The reader has improved since this script was read.{" "}
            <button className={s.link} disabled={busy} onClick={readAgain}>
              Read it again
            </button>
          </p>
        )}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}

function MatchRow({
  m,
  season,
  busy,
  onConfirm,
}: {
  m: EpisodeMatch;
  season: number;
  busy: boolean;
  onConfirm: () => void;
}) {
  const e = m.script;
  const extras = [
    plural(e.scenes, "scene"),
    plural(e.lines, "line"),
    e.flashbacks ? plural(e.flashbacks, "flashback") : null,
    e.dreams ? plural(e.dreams, "dream") : null,
  ].filter(Boolean);
  return (
    <li className={m.state === "confirmed" ? s.scriptEpDone : undefined}>
      <span>
        <b>
          Episode {e.number}
          {e.title && `: ${e.title}`}
        </b>{" "}
        <span className={s.muted}>{extras.join(", ")}</span>
      </span>
      {m.state === "confirmed" ? (
        <span className={s.ok}>✓ Matched</span>
      ) : (
        <span className={s.scriptAsk}>
          <span className={s.muted}>
            {m.state === "missing"
              ? `Season ${season} has no Episode ${e.number} in the Library yet.`
              : m.state === "changed"
                ? `This version changes it. Still Season ${season}, Episode ${e.number}?`
                : `This is Season ${season}, Episode ${e.number}?`}
            {m.fillTitle && m.state !== "missing" && ` Its title becomes “${m.fillTitle}”.`}
          </span>
          <button className={s.ghostSmall} disabled={busy} onClick={onConfirm}>
            {m.state === "missing" ? "Add it" : "Yes"}
          </button>
        </span>
      )}
    </li>
  );
}
