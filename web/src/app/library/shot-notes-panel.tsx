"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { clock, shotState, type Shot, type ShotNotes, type ShotNotesRow } from "@/lib/shot-notes";
import { NO_MARKS, shotVerdicts, spoilerPoints, usableSeconds, type ShotCall, type SpoilerMarks } from "@/lib/spoilers";
import s from "./library.module.css";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type ShotReady = {
  file_id: string;
  episode_id: string;
  problem: string | null;
  ai_ceiling_usd: number | null;
  /** The shots the app found, and the video's length, once found. */
  shots?: Shot[] | null;
  duration?: number | null;
  /** The owner's spoiler marks, if they've set any. */
  marks?: SpoilerMarks | null;
};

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
  const notes = state === "done" ? (row?.notes ?? null) : null;
  const [saved, setSaved] = useState<SpoilerMarks>(ready.marks ?? NO_MARKS);
  const [marks, setMarks] = useState<SpoilerMarks>(ready.marks ?? NO_MARKS);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState(false);
  const dirty = JSON.stringify(marks) !== JSON.stringify(saved);

  async function saveMarks() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${ready.file_id}/spoilers`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(marks),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't save your marks. Try again.");
      setSaved(marks);
      setSavedNote(true);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save your marks. Try again.");
    } finally {
      setSaving(false);
    }
  }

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
        What promos can show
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

      {notes && <Beats notes={notes} />}
      {ready.shots && ready.shots.length > 0 && (
        <Spoilers
          shots={ready.shots}
          duration={ready.duration ?? ready.shots.at(-1)!.end}
          notes={notes}
          marks={marks}
          onChange={(m) => {
            setMarks(m);
            setSavedNote(false);
          }}
        />
      )}
      {(dirty || savedNote) && (
        <div className={s.storyAsk} role="status">
          {dirty ? (
            <>
              <button className={s.primary} disabled={saving} onClick={saveMarks}>
                {saving ? "Saving…" : "Save marks"}
              </button>
              <button className={s.link} disabled={saving} onClick={() => setMarks(saved)}>
                Undo changes
              </button>
              <span className={s.muted}>Cuts made from now on use them.</span>
            </>
          ) : (
            <span className={s.muted}>
              Saved. New cuts use your marks; to use them in a cut you&apos;ve already made, make its first cut again.
            </span>
          )}
        </div>
      )}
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

function Beats({ notes }: { notes: ShotNotes }) {
  const unchecked = notes.shots.filter((x) => !x.checked).length;
  return (
    <div className={s.storyBody}>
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
      {(unchecked > 0 || notes.dropped > 0) && (
        <p className={s.muted}>
          {unchecked > 0 && `${plural(unchecked, "shot")} not checked by the AI, so kept out to be safe. `}
          {notes.dropped > 0 &&
            `${plural(notes.dropped, "detail")} didn't match the shots or the dialogue and ${notes.dropped === 1 ? "was" : "were"} left out.`}
        </p>
      )}
    </div>
  );
}

/** "0:09.9": a marker's time, to a tenth of a second. */
const tenths = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

/**
 * The episode as a strip of shots, with the turn and the ending as markers you can move, and
 * "show" or "keep out" on each shot. What a promo can use follows the same rules the worker uses.
 */
function Spoilers({
  shots,
  duration,
  notes,
  marks,
  onChange,
}: {
  shots: Shot[];
  duration: number;
  notes: ShotNotes | null;
  marks: SpoilerMarks;
  onChange: (m: SpoilerMarks) => void;
}) {
  const episode = shotVerdicts(shots, notes, marks, "episode", duration);
  const setup = shotVerdicts(shots, notes, marks, "setup", duration);
  const ai = spoilerPoints(shots, notes, null, duration);
  const now = spoilerPoints(shots, notes, marks, duration);
  const bySid = new Map((notes?.shots ?? []).map((n) => [n.shot, n]));
  const pct = (t: number) => `${Math.min(100, Math.max(0, (t / duration) * 100))}%`;
  const setCall = (sid: string, call: ShotCall | "auto") => {
    const next = { ...marks.shots };
    if (call === "auto") delete next[sid];
    else next[sid] = call;
    onChange({ ...marks, shots: next });
  };

  const marker = (key: "turn_at" | "ending_at", label: string, value: number | null, aiValue: number | null) => (
    <div className={s.markRow}>
      <label className={s.markLabel} htmlFor={`mark-${key}`}>
        {label}
      </label>
      {value != null ? (
        <>
          <input
            id={`mark-${key}`}
            className={s.markRange}
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={value}
            aria-valuetext={tenths(value)}
            onChange={(e) => onChange({ ...marks, [key]: Number(e.target.value) })}
          />
          <output className={s.markTime} htmlFor={`mark-${key}`}>
            {tenths(value)}
          </output>
        </>
      ) : (
        <span className={s.muted}>{notes ? "The AI didn't find one." : "Not set."}</span>
      )}
      {marks[key] != null ? (
        <button className={s.link} onClick={() => onChange({ ...marks, [key]: null })}>
          {aiValue != null ? "Use the AI's" : "Remove"}
        </button>
      ) : (
        value == null && (
          <button className={s.link} onClick={() => onChange({ ...marks, [key]: Math.round(duration * 50) / 100 })}>
            Add one
          </button>
        )
      )}
    </div>
  );

  return (
    <div className={s.storyBody}>
      <p className={s.muted}>
        Teasers and episode promos can use <b>{usableSeconds(episode)} s</b> of this episode; trailers, which may show
        the set-up up to the ending, <b>{usableSeconds(setup)} s</b>. Nothing from a marker on ever goes in, and a shot
        that runs into one is trimmed back to where it starts.
      </p>
      <div className={s.strip} aria-hidden="true">
        {episode.map((v) => (
          <span
            key={v.sid}
            className={`${s.stripShot} ${v.safe ? s.stripSafe : ""}`}
            style={{ left: pct(v.start), width: pct(v.end - v.start) }}
          >
            {v.safe && v.usableEnd < v.end && (
              <span
                className={s.stripCut}
                style={{ left: `${((v.usableEnd - v.start) / (v.end - v.start)) * 100}%` }}
              />
            )}
          </span>
        ))}
        {now.turn != null && <span className={s.stripMark} style={{ left: pct(now.turn) }} title="Turn" />}
        {now.ending != null && (
          <span className={`${s.stripMark} ${s.stripEnd}`} style={{ left: pct(now.ending) }} title="Ending" />
        )}
      </div>
      {marker("turn_at", "Story turns at", now.turn, ai.turn)}
      {marker("ending_at", "Ending starts at", now.ending, ai.ending)}

      <ol className={s.shotList}>
        {episode.map((v, i) => {
          const x = bySid.get(v.sid);
          const call = marks.shots[v.sid];
          return (
            <li key={v.sid} className={v.safe ? undefined : s.shotOut}>
              <span className={s.shotTime}>
                {clock(v.start)}–{clock(v.end)}
              </span>
              <div className={s.shotBody}>
                <div className={s.shotHead}>
                  {x?.charge != null && (
                    <span className={s.charge} aria-label={`Charge ${x.charge} of 5`} title={`Charge ${x.charge} of 5`}>
                      {"●".repeat(x.charge)}
                      <span className={s.chargeOff}>{"●".repeat(5 - x.charge)}</span>
                    </span>
                  )}
                  {x && x.characters.length > 0 && <span>{x.characters.join(", ")}</span>}
                </div>
                {x?.action && <span className={s.aiNote}>{x.action}</span>}
                {x?.line_text && <span className={s.shotLine}>“{x.line_text}”</span>}
                {!v.safe ? (
                  <span className={s.shotWhy}>
                    <b>Kept out of promos.</b> {v.why}
                    {setup[i].safe && " Trailers can use it."}
                  </span>
                ) : (
                  v.usableEnd < v.end && (
                    <span className={s.muted}>
                      Usable up to {tenths(v.usableEnd)}, where the {v.usableEnd === now.turn ? "turn" : "ending"}{" "}
                      starts.
                    </span>
                  )
                )}
              </div>
              <select
                className={s.shotCall}
                aria-label={`Shot ${i + 1}, ${clock(v.start)}`}
                value={call ?? "auto"}
                onChange={(e) => setCall(v.sid, e.target.value as ShotCall | "auto")}
              >
                <option value="auto">{notes ? "The AI's call" : "Automatic"}</option>
                <option value="show">Show in promos</option>
                <option value="hide">Keep out</option>
              </select>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
