"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { clock, shotState, type ShotNote, type ShotNotesRow } from "@/lib/shot-notes";
import s from "./library.module.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type ShotReady = { file_id: string; episode_id: string; problem: string | null; ai_ceiling_usd: number | null };

/**
 * Read with AI, for one episode's shots: nothing is sent until the owner presses it, the most it can
 * cost is shown first, and the notes it brings back were checked by the worker against the shots,
 * the script and the story notes.
 */
export function ShotNotesPanel({
  ready,
  row,
  seriesHref,
  onChanged,
}: {
  ready: ShotReady;
  row: ShotNotesRow | null;
  seriesHref: string | null;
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
      Claude looks at frames from each shot beside the script and its story notes, and notes the scene, who&apos;s on
      screen, the line, how charged the shot is, and whether it gives something away. Every cut uses these notes. Frames
      are sent to Anthropic, which keeps them for 30 days under its standard terms. It&apos;s read at half price and
      counts toward this month&apos;s AI cap (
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
        Shot notes
      </h2>

      {state !== "done" && state !== "working" && ready.problem && (
        <p className={s.muted}>
          {ready.problem}
          {seriesHref && /series page/.test(ready.problem) && (
            <>
              {" "}
              <Link className={s.link} href={seriesHref}>
                Open the series page
              </Link>
            </>
          )}
        </p>
      )}

      {(state === "none" || state === "failed" || state === "stuck") && canRead && (
        <>
          {state === "failed" && row?.error && <p className={s.error}>{row.error}</p>}
          {state === "stuck" && <p className={s.error}>The last reading didn&apos;t finish. Nothing was saved.</p>}
          <div className={s.storyAsk}>
            <button className={s.aiButton} disabled={busy} onClick={read}>
              {busy ? "Starting…" : state === "none" ? "Read with AI" : "Try again"}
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
          Claude is reading the shots. This usually takes a few minutes, at most a day. You can leave this page.
        </p>
      )}

      {state === "done" && row?.notes && <Shots shots={row.notes.shots} dropped={row.notes.dropped} />}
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

function Shots({ shots, dropped }: { shots: ShotNote[]; dropped: number }) {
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
      </p>
      <ol className={s.shotList}>
        {shots.map((x) => (
          <li key={x.shot} className={x.reveals ? s.shotOut : undefined}>
            <span className={s.shotTime}>
              {clock(x.start)}–{clock(x.end)}
            </span>
            <div className={s.shotBody}>
              <div className={s.shotHead}>
                {x.heading && <span className={s.muted}>{x.heading}</span>}
                {x.charge != null && (
                  <span className={s.charge} aria-label={`Charge ${x.charge} of 5`} title={`Charge ${x.charge} of 5`}>
                    {"●".repeat(x.charge)}
                    <span className={s.chargeOff}>{"●".repeat(5 - x.charge)}</span>
                  </span>
                )}
                {x.characters.length > 0 && <span>{x.characters.join(", ")}</span>}
              </div>
              {x.action && <span className={s.aiNote}>{x.action}</span>}
              {x.line_text && (
                <span className={s.shotLine}>
                  {x.speaker && <b>{x.speaker}:</b>} “{x.line_text}”
                </span>
              )}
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
          {plural(dropped, "detail")} didn&apos;t match the shots or the script and {dropped === 1 ? "was" : "were"}{" "}
          left out.
        </p>
      )}
    </div>
  );
}
