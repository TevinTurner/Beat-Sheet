"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import {
  beatGrid,
  move,
  poolIndex,
  remove,
  setSound,
  snap,
  sourceOf,
  swap,
  swapChoices,
  type PoolShot,
} from "@/lib/cut-edit";
import { cutSeconds, itemSeconds, MODE_INFO, type CutFile, type Mode } from "@/lib/cuts";
import { itemAt } from "@/lib/cut-play";
import { clock, post, SOUND_LABEL } from "./cut-ui";
import { useCutPlayer, type PreviewMedia } from "./player";
import s from "./cuts.module.css";

type Version = { number: number; madeBy: string; cut: CutFile };
/** How wide one second of the cut is on the strip, at least. */
const PX_PER_SECOND = 64;
const SOUND_ORDER = ["song", "both", "clip"] as const;

/**
 * The beat sheet: the cut on the song's beat ruler, one block per shot. Pick a block to see what it
 * shows, set its sound, move it, take it out or swap it for another safe shot. Every change snaps the
 * cut back onto the beats. Changes stay here, with Undo, until they're saved as a new version.
 */
export function BeatSheet({
  cutId,
  mode,
  angle,
  version,
  firstCut,
  pool,
  beats,
  hasSong,
  working,
  takeProblem,
  picksCeiling,
  episodeOfFile,
  media,
  previews,
  onAgain,
}: {
  cutId: string;
  mode: Mode;
  angle: string | null;
  version: Version;
  firstCut: Version | null;
  pool: PoolShot[];
  beats: number[];
  hasSong: boolean;
  working: boolean;
  takeProblem: string | null;
  picksCeiling: number;
  episodeOfFile: Record<string, number>;
  media: PreviewMedia;
  /** How the preview copies stand: none asked for yet, being made, all made, or one failed. */
  previews: "none" | "working" | "done" | "failed";
  onAgain: () => void;
}) {
  const router = useRouter();
  const [history, setHistory] = useState<CutFile[]>([version.cut]);
  const [at, setAt] = useState(0);
  const [selected, setSelected] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cut = history[at];
  const player = useCutPlayer(cut, media);
  const onNow = player.playing ? itemAt(cut, player.t)?.index : undefined;
  const dirty = at > 0;
  const grid = useMemo(() => (hasSong ? beatGrid(beats, cut.songStart) : []), [hasSong, beats, cut.songStart]);
  const index = useMemo(() => poolIndex(pool), [pool]);
  const info = MODE_INFO[mode];
  const length = cutSeconds(cut);
  const held = pool.filter((p) => !p.safe).length;
  const several = new Set(Object.values(episodeOfFile)).size > 1;
  const item = cut.items[selected];
  const src = item ? sourceOf(item, index) : undefined;
  const starts = cut.items.map((_, i) => cut.items.slice(0, i).reduce((sum, it) => sum + itemSeconds(it), 0));
  const span = Math.max(length, info.min);
  const ticks = grid.filter((g) => g <= span + 0.001);
  const isFirstCut = firstCut && JSON.stringify(firstCut.cut) === JSON.stringify(version.cut);
  const locked = working || busy !== null;

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Episodes set up before Preview get their copies asked for once; while they're made, look again.
  useEffect(() => {
    if (previews === "none")
      post(`/api/cuts/${cutId}/preview`, {}).then(
        () => router.refresh(),
        () => {},
      );
    if (previews !== "working") return;
    const id = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(id);
  }, [previews, cutId, router]);

  function change(next: CutFile, select = selected) {
    player.pause();
    const snapped = snap(next, pool, grid);
    setHistory([...history.slice(0, at + 1), snapped]);
    setAt(at + 1);
    setSelected(Math.max(0, Math.min(select, snapped.items.length - 1)));
    setSwapping(false);
    setError(null);
  }

  async function run(label: string, url: string, body: unknown) {
    setBusy(label);
    setError(null);
    try {
      await post(url, body);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={s.next} aria-labelledby="sheet-h">
      <h2 id="sheet-h" className={s.h2}>
        Beat sheet
      </h2>
      <p>
        {angle ? (
          <>
            <b>Angle:</b> {angle}
          </>
        ) : (
          "Cut without AI help: the most charged safe shots, in story order."
        )}
      </p>
      <p className={s.paperHint}>
        Version {version.number}
        {dirty ? " with unsaved changes" : ""} · {cut.items.length} shots · {length.toFixed(1)} s
        {length < info.min &&
          ` · shorter than a ${info.label.toLowerCase()} usually runs (${info.min} s): only so much is safe to show`}
        {hasSong ? " · every cut lands on a beat" : " · no song, so the shots keep their own sound"}
      </p>

      {working && (
        <p className={s.working} role="status">
          <span className={s.dot} aria-hidden="true" />
          Making another take. Usually under a minute.
        </p>
      )}
      {error && (
        <p className={s.paperError} role="alert">
          {error}
        </p>
      )}

      {player.view}
      {previews === "failed" && (
        <p className={s.paperError} role="alert">
          The preview copy couldn&apos;t be made.{" "}
          <button className={s.paperLink} onClick={() => run("preview", `/api/cuts/${cutId}/preview`, { again: true })}>
            Try again
          </button>
        </p>
      )}

      <div className={s.track}>
        <div className={s.trackInner} style={{ minWidth: `${Math.ceil(span * PX_PER_SECOND)}px` }}>
          {ticks.length > 0 && (
            <div className={s.ruler} aria-hidden="true">
              {ticks.map((g, i) => (
                <span key={i} className={i % 4 === 0 ? s.downbeat : s.beat} style={{ left: `${(g / span) * 100}%` }} />
              ))}
            </div>
          )}
          <ol className={s.strip} aria-label="Shots in the cut">
            {cut.items.map((it, i) => {
              const p = sourceOf(it, index);
              const secs = itemSeconds(it);
              return (
                <li key={i} style={{ width: `${(secs / span) * 100}%` }}>
                  <button
                    className={`${s.block} ${i === onNow ? s.blockOn : ""}`}
                    aria-pressed={i === selected}
                    disabled={locked}
                    onClick={() => {
                      setSelected(i);
                      setSwapping(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowLeft" && e.altKey && i > 0) change(move(cut, i, i - 1), i - 1);
                      else if (e.key === "ArrowRight" && e.altKey && i < cut.items.length - 1)
                        change(move(cut, i, i + 1), i + 1);
                    }}
                  >
                    <span className={s.blockNum}>{i + 1}</span>
                    <span className={s.blockWhat}>{it.type === "card" ? "Black card" : p?.action || "A shot"}</span>
                    <span className={s.blockLen}>{secs.toFixed(1)} s</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {(player.playing || player.t > 0) && (
            <span
              className={s.playhead}
              aria-hidden="true"
              style={{ left: `calc(10px + ${Math.min(1, player.t / span)} * (100% - 20px))` }}
            />
          )}
          <div className={s.timeline} aria-hidden="true">
            <span>0:00</span>
            <span>{clock(span)}</span>
          </div>
        </div>
      </div>
      <p className={s.paperHint}>
        Pick a shot to change it. On a keyboard, Alt with the arrow keys moves the picked shot.
      </p>

      {item && (
        <div className={s.sheetPage}>
          <div className={s.sheetHead}>
            <span className={s.cutTime}>
              {selected + 1} · {clock(starts[selected])}
            </span>
            {item.type === "shot" && (
              <span className={s.paperHint}>
                {several && `Episode ${episodeOfFile[item.file]}, `}
                {clock(item.in)} to {clock(item.out)} of the episode · {(item.out - item.in).toFixed(1)} s
              </span>
            )}
          </div>
          {item.type === "card" ? (
            <p>A black card, {item.length.toFixed(1)} s.</p>
          ) : (
            <>
              <p className={s.cutWhat}>{src?.action || "No shot notes for this shot yet."}</p>
              {src?.characters.length ? <p className={s.paperHint}>{src.characters.join(", ")}</p> : null}
              {src?.line && (
                <blockquote className={s.line}>
                  {src.speaker && <span className={s.speaker}>{src.speaker}</span>}
                  {src.line}
                </blockquote>
              )}
              {hasSong && (
                <fieldset className={s.soundSet} disabled={locked}>
                  <legend>Sound</legend>
                  {SOUND_ORDER.map((sound) => (
                    <label key={sound}>
                      <input
                        type="radio"
                        name="sound"
                        checked={item.sound === sound}
                        onChange={() => change(setSound(cut, selected, sound))}
                      />{" "}
                      {SOUND_LABEL[sound]}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          <div className={s.sheetButtons}>
            <button className={s.ghostInk} disabled={!player.ready} onClick={() => player.playFrom(starts[selected])}>
              Play from here
            </button>
            <button
              className={s.ghostInk}
              disabled={locked || selected === 0}
              onClick={() => change(move(cut, selected, selected - 1), selected - 1)}
            >
              Move earlier
            </button>
            <button
              className={s.ghostInk}
              disabled={locked || selected === cut.items.length - 1}
              onClick={() => change(move(cut, selected, selected + 1), selected + 1)}
            >
              Move later
            </button>
            {item.type === "shot" && (
              <button className={s.ghostInk} disabled={locked} onClick={() => setSwapping(!swapping)}>
                {swapping ? "Keep this shot" : "Swap for another shot"}
              </button>
            )}
            <button
              className={s.ghostInk}
              disabled={locked || cut.items.length === 1}
              onClick={() => change(remove(cut, selected), selected)}
            >
              Take it out
            </button>
          </div>
          {swapping && (
            <SwapList
              choices={swapChoices(cut, selected, pool)}
              held={held}
              several={several}
              onPick={(p) => change(swap(cut, selected, p))}
            />
          )}
        </div>
      )}

      <div className={s.buttons}>
        <button
          className={s.primary}
          disabled={!dirty || locked}
          onClick={() => run("save", `/api/cuts/${cutId}/versions`, { cut, madeBy: "edit" })}
        >
          {busy === "save" ? "Saving…" : `Save as version ${version.number + 1}`}
        </button>
        <button className={s.ghostInk} disabled={at === 0 || locked} onClick={() => setAt(at - 1)}>
          Undo
        </button>
        <button className={s.ghostInk} disabled={at === history.length - 1 || locked} onClick={() => setAt(at + 1)}>
          Redo
        </button>
        {dirty && (
          <button
            className={s.paperLink}
            disabled={locked}
            onClick={() => {
              setHistory([version.cut]);
              setAt(0);
              setSelected(0);
            }}
          >
            Discard changes
          </button>
        )}
      </div>

      <p className={s.paperHint}>
        {takeProblem ? (
          takeProblem
        ) : (
          <>
            <button
              className={s.paperLink}
              disabled={dirty || locked}
              onClick={() =>
                run("take", `/api/cuts/${cutId}/first-cut`, angle ? { take: true } : { take: true, ai: false })
              }
            >
              Another take
            </button>{" "}
            {angle
              ? `(up to ${formatUsd(picksCeiling)}): Claude cuts the same angle differently.`
              : "(free): a different mix of the safe shots."}
            {dirty && " Save or discard your changes first."}
          </>
        )}
      </p>
      {firstCut && !isFirstCut && (
        <p className={s.paperHint}>
          <button
            className={s.paperLink}
            disabled={dirty || locked}
            onClick={() => run("restore", `/api/cuts/${cutId}/versions`, { cut: firstCut.cut, madeBy: "restore" })}
          >
            Back to the {firstCut.madeBy === "take" ? "last take" : "first cut"}
          </button>{" "}
          (version {firstCut.number}), saved as a new version so nothing is lost.
        </p>
      )}
      <button className={s.paperLink} onClick={onAgain} disabled={dirty || locked}>
        Try another angle
      </button>
    </section>
  );
}

function SwapList({
  choices,
  held,
  several,
  onPick,
}: {
  choices: PoolShot[];
  held: number;
  several: boolean;
  onPick: (p: PoolShot) => void;
}) {
  return (
    <div className={s.swap}>
      {choices.length ? (
        <ul className={s.swapList}>
          {choices.map((p) => (
            <li key={p.id}>
              <button onClick={() => onPick(p)}>
                <span className={s.cutWhat}>{p.action || "A shot"}</span>
                <span className={s.paperHint}>
                  {several && `Episode ${p.episode}, `}
                  {clock(p.start)} to {clock(p.end)} · {(p.end - p.start).toFixed(1)} s
                  {p.characters.length ? ` · ${p.characters.join(", ")}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.paperHint}>Every safe shot is already in the cut.</p>
      )}
      {held > 0 && (
        <p className={s.paperHint}>
          {held === 1 ? "1 shot is" : `${held} shots are`} held back so the cut can&apos;t give anything away.
        </p>
      )}
    </div>
  );
}
