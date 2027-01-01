"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { clock, shotState, type ShotNotes, type ShotNotesRow } from "@/lib/shot-notes";
import s from "./library.module.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type ShotReady = { file_id: string; episode_id: string; problem: string | null; ai_ceiling_usd: number | null };

/**
 * What Claude saw in the episode: it reads each episode on its own once the shots and dialogue are
 * ready, and the notes it brings back were checked by the worker against the shots and the
 * transcript. Read again is the owner's button, with the most it can cost shown first.
 */
export function ShotNotesPanel({
  ready,
  row,
  onChanged,
}: {
  ready: ShotReady;
  row: ShotNotesRow | null;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [about, setAbout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const state = shotState(row, now);
  const ceiling = ready.ai_ceiling_usd;

  // A batch usually takes minutes, so look again now and then while the page is open.
  useEffect(() => {
    if (state !== "working") return;
    const t = setInterval(() => {
      setNow(Date.now());
      onChanged();
    }, 15000);
    return () => clearInterval(t);
  }, [state, onChanged]);

  async function read() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${ready.file_id}/shot-notes`, {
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

  const explain = (
    <p className={s.muted}>
      Claude watches frames from each shot beside the episode&apos;s dialogue, and notes who&apos;s on screen, what
      happens, the line, how charged the shot is, where the story turns and where the ending starts. Everything from the
      ending on is kept out of promos, and so is any shot that gives something away. Every cut uses these notes. Frames
      and dialogue are sent to Anthropic, which keeps them for 30 days under its standard terms. It&apos;s read at half
      price and counts toward this month&apos;s AI cap (
      <Link className={s.link} href="/settings#usage">
        Settings → Usage
      </Link>
      ).
    </p>
  );

  const canRead = !ready.problem && ceiling != null;
  return (
    <section className={s.epCard} aria-labelledby="shots-h">
      <h2 id="shots-h" className={s.h2}>
        What the AI saw
      </h2>

      {state !== "done" && state !== "working" && ready.problem && (
        <p className={s.muted}>
          {ready.problem} Claude reads the episode on its own once its shots and dialogue are ready.
        </p>
      )}

      {(state === "none" || state === "failed" || state === "stuck") && canRead && (
        <>
          {state === "failed" && row?.error && <p className={s.error}>{row.error}</p>}
          {state === "stuck" && <p className={s.error}>The last reading didn&apos;t finish. Nothing was saved.</p>}
          <div className={s.storyAsk}>
            <button className={s.aiButton} disabled={busy} onClick={read}>
              {busy ? "Starting…" : state === "none" ? "Read it now" : "Try again"}
            </button>
            <span className={s.muted}>Up to {formatUsd(ceiling)}, usually much less. Ready in minutes, as a rule.</span>
            <button className={s.link} aria-expanded={about} onClick={() => setAbout(!about)}>
              {about ? "Hide" : "What it does"}
            </button>
          </div>
          {about && explain}
        </>
      )}

      {state === "working" && (
        <p className={s.aiNote} role="status">
          Claude is reading the episode. This usually takes a few minutes, at most a day. You can leave this page.
        </p>
      )}

      {state === "done" && row?.notes && <Shots notes={row.notes} />}
      {state === "done" && canRead && (
        <p className={s.muted}>
          Notes look off?{" "}
          <button className={s.link} disabled={busy} onClick={read}>
            Read it again
          </button>{" "}
          (up to {formatUsd(ceiling)}). A new version of the episode is read on its own.
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

const BEAT_NAMES = { setup: "Set-up", turn: "Turn", ending: "Ending", cliffhanger: "Cliffhanger" } as const;

function Shots({ notes }: { notes: ShotNotes }) {
  const { shots, dropped } = notes;
  const out = shots.filter((x) => x.reveals).length;
  const unchecked = shots.filter((x) => !x.checked).length;
  return (
    <div className={s.storyBody}>
      <p className={s.muted}>
        {plural(shots.length, "shot")} ·{" "}
        {out
          ? `${out} ${out === 1 ? "gives" : "give"} something away, so kept out of promos`
          : "none give anything away"}
        {unchecked > 0 && ` · ${unchecked} not checked by the AI, so kept out to be safe`}
        {notes.ending_at != null && ` · the ending starts at ${clock(notes.ending_at)}`}
      </p>
      {(notes.beats?.length ?? 0) > 0 && (
        <ul className={s.storyList}>
          {notes.beats!.map((b) => (
            <li key={b.kind}>
              <b>
                {BEAT_NAMES[b.kind]} · {clock(b.at)}
              </b>{" "}
              {b.summary}
            </li>
          ))}
        </ul>
      )}
      <ol className={s.shotList}>
        {shots.map((x) => (
          <li key={x.shot} className={x.reveals ? s.shotOut : undefined}>
            <span className={s.shotTime}>
              {clock(x.start)}–{clock(x.end)}
            </span>
            <div className={s.shotBody}>
              <div className={s.shotHead}>
                {x.charge != null && (
                  <span className={s.charge} aria-label={`Charge ${x.charge} of 5`} title={`Charge ${x.charge} of 5`}>
                    {"●".repeat(x.charge)}
                    <span className={s.chargeOff}>{"●".repeat(5 - x.charge)}</span>
                  </span>
                )}
                {x.characters.length > 0 && <span>{x.characters.join(", ")}</span>}
              </div>
              {x.action && <span className={s.aiNote}>{x.action}</span>}
              {x.line_text && <span className={s.shotLine}>“{x.line_text}”</span>}
              {x.reveals && (
                <span className={s.shotWhy}>
                  <b>Kept out of promos.</b> {x.why}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
      {dropped > 0 && (
        <p className={s.muted}>
          {plural(dropped, "detail")} didn&apos;t match the shots or the dialogue and {dropped === 1 ? "was" : "were"}{" "}
          left out.
        </p>
      )}
    </div>
  );
}
