"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { BEAT_LABEL, storyState, USE_LABEL, type EpisodeNotes, type StoryNotesRow } from "@/lib/story-notes";
import s from "./library.module.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Read with AI, for the season script: nothing is sent until the owner presses it, the most it can
 * cost is shown first, and the notes it brings back were checked against the script by the worker.
 */
export function StoryNotesPanel({
  fileId,
  row,
  ceilingUsd,
  titles,
  onChanged,
}: {
  fileId: string;
  row: StoryNotesRow | null;
  ceilingUsd: number;
  titles: Record<number, string | null>;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [about, setAbout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const state = storyState(row, now);

  // While Claude reads, look again every few seconds.
  useEffect(() => {
    if (state !== "working") return;
    const t = setInterval(() => {
      setNow(Date.now());
      onChanged();
    }, 5000);
    return () => clearInterval(t);
  }, [state, onChanged]);

  async function read() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileId}/story-notes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const cost = (
    <>
      What it costs counts toward this month&apos;s AI cap (
      <Link className={s.link} href="/settings#usage">
        Settings → Usage
      </Link>
      ).
    </>
  );

  return (
    <div className={s.storyNotes}>
      <div className={s.epHead}>
        <h3 className={s.epName}>Story notes</h3>
      </div>

      {(state === "none" || state === "failed" || state === "stuck") && (
        <>
          {state === "failed" && row?.error && <p className={s.error}>{row.error}</p>}
          {state === "stuck" && <p className={s.error}>The last reading didn&apos;t finish. Nothing was saved.</p>}
          <div className={s.storyAsk}>
            <button className={s.aiButton} disabled={busy} onClick={read}>
              {busy ? "Starting…" : state === "none" ? "Read with AI" : "Try again"}
            </button>
            <span className={s.muted}>Up to {formatUsd(ceilingUsd)}, usually much less.</span>
            <button className={s.link} aria-expanded={about} onClick={() => setAbout(!about)}>
              {about ? "Hide" : "What it does"}
            </button>
          </div>
          {about && (
            <p className={s.muted}>
              Claude reads the whole script once and notes each episode&apos;s turning points, what a promo must never
              show, and its strongest lines. Every cut uses these notes. {cost}
            </p>
          )}
        </>
      )}

      {state === "working" && (
        <p className={s.aiNote} role="status">
          Claude is reading the script. This takes a minute or two.
        </p>
      )}

      {state === "done" && row?.notes && <Notes notes={row.notes} titles={titles} />}
      {state === "done" && (
        <p className={s.muted}>
          Notes look off?{" "}
          <button className={s.link} disabled={busy} onClick={read}>
            Read it again
          </button>{" "}
          (up to {formatUsd(ceilingUsd)}). A new version of the script is read on its own.
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Notes({
  notes,
  titles,
}: {
  notes: NonNullable<StoryNotesRow["notes"]>;
  titles: Record<number, string | null>;
}) {
  const memory = notes.memory_scenes ?? [];
  const keptOut = memory.filter((m) => m.reveals).length;
  const unchecked = memory.filter((m) => !m.checked).length;
  return (
    <div className={s.storyBody}>
      {memory.length > 0 && (
        <p className={s.muted}>
          {plural(memory.length, "flashback or dream", "flashbacks and dreams")} checked:{" "}
          {keptOut ? `${keptOut} kept out of promos` : "none give anything away"}.
          {unchecked > 0 && ` ${plural(unchecked, "wasn't", "weren't")} judged by the AI, so kept out to be safe.`}
        </p>
      )}
      {notes.episodes.map((ep) => (
        <EpisodeNotesView key={ep.number} ep={ep} title={titles[ep.number] ?? null} />
      ))}
      {notes.characters.length > 0 && (
        <details className={s.storyEp}>
          <summary>Characters</summary>
          <ul className={s.storyList}>
            {notes.characters.map((c) => (
              <li key={c.name}>
                <b>{c.name}</b> <span className={s.aiNote}>{c.arc}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {(notes.held_back ?? 0) > 0 && (
        <p className={s.muted}>
          {plural(notes.held_back ?? 0, "strong line")} came from a moment kept out of promos, so{" "}
          {notes.held_back === 1 ? "it was" : "they were"} left out.
        </p>
      )}
      {notes.dropped > 0 && (
        <p className={s.muted}>
          {plural(notes.dropped, "suggestion")} didn&apos;t match the script and {notes.dropped === 1 ? "was" : "were"}{" "}
          left out.
        </p>
      )}
    </div>
  );
}

function EpisodeNotesView({ ep, title }: { ep: EpisodeNotes; title: string | null }) {
  return (
    <details className={s.storyEp}>
      <summary>
        Episode {ep.number}
        {title && `: ${title}`}{" "}
        <span className={s.muted}>
          {[
            plural(ep.beats.length, "beat"),
            ep.keep_out.length ? `${ep.keep_out.length} kept out` : null,
            plural(ep.strong_lines.length, "strong line"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </summary>
      {ep.beats.length > 0 && (
        <ul className={s.storyList}>
          {ep.beats.map((b) => (
            <li key={`${b.kind}-${b.scene}`}>
              <b>{BEAT_LABEL[b.kind]}</b> <span className={s.muted}>{b.heading ?? b.scene}</span>{" "}
              <span className={s.aiNote}>{b.summary}</span>
            </li>
          ))}
        </ul>
      )}
      {ep.keep_out.length > 0 && (
        <>
          <h4 className={s.storyHead}>Never in a promo</h4>
          <ul className={s.storyList}>
            {ep.keep_out.map((k) => (
              <li key={k.scene}>
                <span className={s.muted}>
                  {k.heading ?? k.scene}
                  {k.lines.length ? ` (${plural(k.lines.length, "line")})` : " (the whole scene)"}
                </span>{" "}
                <span className={s.aiNote}>{k.why}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {ep.strong_lines.length > 0 && (
        <>
          <h4 className={s.storyHead}>Strong lines</h4>
          <ul className={s.storyList}>
            {ep.strong_lines.map((l) => (
              <li key={l.line}>
                “{l.text}”{" "}
                <span className={s.muted}>
                  {l.speaker ? `${l.speaker}${l.offscreen ? ` (${l.offscreen})` : ""} · ` : ""}
                  {USE_LABEL[l.use]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
