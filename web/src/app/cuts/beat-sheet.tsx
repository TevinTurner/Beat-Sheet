"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import {
  addCard,
  beatGrid,
  captionText,
  move,
  nearestDownbeat,
  setCardLength,
  setCardText,
  setSongMix,
  setSongStart,
  setText,
  shiftStart,
  poolIndex,
  remove,
  setSound,
  snap,
  sourceOf,
  swap,
  swapChoices,
  type PoolShot,
} from "@/lib/cut-edit";
import type { SetupSong } from "@/lib/cut-data";
import {
  cutSeconds,
  FADES,
  itemSeconds,
  MAX_TEXT,
  MODE_INFO,
  songMix,
  TEXT_PLACES,
  type CardItem,
  type CutFile,
  type Mode,
  type Platform,
  type ShotItem,
  type ShotText,
  type SongMix,
  type TextPlace,
} from "@/lib/cuts";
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
  platform,
  angle,
  version,
  firstCut,
  pool,
  beats,
  downbeats,
  hasSong,
  songs,
  songId,
  onSwapSong,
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
  platform: Platform;
  angle: string | null;
  version: Version;
  firstCut: Version | null;
  pool: PoolShot[];
  beats: number[];
  downbeats: number[];
  hasSong: boolean;
  songs: SetupSong[];
  songId: string | null;
  onSwapSong: (songId: string | null) => Promise<void>;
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
  // After the song changes, the saved cut's start may not be one of the new song's downbeats: move it
  // to the first downbeat and snap, as a change to save.
  const [moved] = useState(() => {
    const off =
      hasSong &&
      downbeats.length > 0 &&
      Math.abs(nearestDownbeat(downbeats, version.cut.songStart) - version.cut.songStart) > 0.02;
    return off ? snap(setSongStart(version.cut, downbeats[0]), pool, beatGrid(beats, downbeats[0])) : null;
  });
  const [history, setHistory] = useState<CutFile[]>(moved ? [version.cut, moved] : [version.cut]);
  const [at, setAt] = useState(moved ? 1 : 0);
  const [selected, setSelected] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastMerge, setLastMerge] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const cut = history[at];
  const player = useCutPlayer(cut, media, selected, platform);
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

  /** Applies an edit. Repeated nudges of one slider (`merge`) fold into a single Undo step. */
  function change(next: CutFile, select = selected, merge?: string) {
    player.pause();
    const snapped = snap(next, pool, hasSong ? beatGrid(beats, next.songStart) : []);
    const fold = merge !== undefined && merge === lastMerge && at > 0 && at === history.length - 1;
    setLastMerge(merge);
    if (fold) {
      setHistory([...history.slice(0, at), snapped]);
    } else {
      setHistory([...history.slice(0, at + 1), snapped]);
      setAt(at + 1);
    }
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
      {moved && at === 1 && (
        <p className={s.paperHint} role="status">
          The song changed, so the cut now starts on its first downbeat and every cut is back on a beat. Save to keep
          it.
        </p>
      )}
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
                    <span className={s.blockWhat}>
                      {it.type === "card" ? it.text || "Black card" : p?.action || "A shot"}
                    </span>
                    {it.type === "shot" && it.text && (
                      <span className={s.blockText} title={it.text.text}>
                        T
                      </span>
                    )}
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
            <CardEditor
              key={`${selected}:${at}`}
              item={item}
              beat={beatLength(grid)}
              locked={locked}
              onText={(text) => change(setCardText(cut, selected, text))}
              onLength={(length) => change(setCardLength(cut, selected, length))}
            />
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
              <TextEditor
                key={`${selected}:${at}`}
                item={item}
                line={src?.line ?? null}
                locked={locked}
                onCommit={(text) => change(setText(cut, selected, text))}
              />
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
            <button
              className={s.ghostInk}
              disabled={locked}
              onClick={() => change(addCard(cut, selected, beatLength(grid) * 2 || 1.4), selected + 1)}
            >
              Add a black card after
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

      <SongPanel
        cut={cut}
        songs={songs}
        songId={songId}
        hasSong={hasSong}
        downbeats={downbeats}
        locked={locked}
        dirty={dirty}
        onChange={change}
        onSwap={async (id) => {
          setBusy("song");
          setError(null);
          try {
            await onSwapSong(id);
          } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't change the song. Try again.");
          } finally {
            setBusy(null);
          }
        }}
      />

      <div className={s.buttons}>
        <button
          className={s.primary}
          disabled={!dirty || locked}
          onClick={() => run("save", `/api/cuts/${cutId}/versions`, { cut, madeBy: "edit" })}
        >
          {busy === "save" ? "Saving…" : `Save as version ${version.number + 1}`}
        </button>
        <button
          className={s.ghostInk}
          disabled={at === 0 || locked}
          onClick={() => {
            setAt(at - 1);
            setLastMerge(undefined);
          }}
        >
          Undo
        </button>
        <button
          className={s.ghostInk}
          disabled={at === history.length - 1 || locked}
          onClick={() => {
            setAt(at + 1);
            setLastMerge(undefined);
          }}
        >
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

/** The song under the cut: which song, where in it the cut starts, its volume and fades. */
function SongPanel({
  cut,
  songs,
  songId,
  hasSong,
  downbeats,
  locked,
  dirty,
  onChange,
  onSwap,
}: {
  cut: CutFile;
  songs: SetupSong[];
  songId: string | null;
  hasSong: boolean;
  downbeats: number[];
  locked: boolean;
  dirty: boolean;
  onChange: (next: CutFile, select?: number, merge?: string) => void;
  onSwap: (songId: string | null) => void;
}) {
  const [pick, setPick] = useState(songId ?? "");
  const [draftBar, setDraftBar] = useState<number | null>(null);
  const [draftVolume, setDraftVolume] = useState<number | null>(null);
  const mix = songMix(cut);
  const bars = [...downbeats].sort((a, b) => a - b);
  const bar = draftBar ?? Math.max(0, bars.indexOf(nearestDownbeat(bars, cut.songStart)));
  const volume = draftVolume ?? Math.round(mix.volume * 100);
  const name = songs.find((x) => x.id === songId)?.name;
  const setMix = (next: Partial<SongMix>) => onChange(setSongMix(cut, { ...mix, ...next }));
  const commitBar = () => {
    if (draftBar !== null && bars[draftBar] !== undefined)
      onChange(setSongStart(cut, bars[draftBar]), undefined, "start");
    setDraftBar(null);
  };
  const commitVolume = () => {
    if (draftVolume !== null) onChange(setSongMix(cut, { ...mix, volume: draftVolume / 100 }), undefined, "volume");
    setDraftVolume(null);
  };
  const fadeLabel = (f: number) => (f === 0 ? "None" : `${f} s`);

  return (
    <fieldset className={s.songPanel} disabled={locked}>
      <legend>Song</legend>
      <div className={s.songRow}>
        <select aria-label="Song" value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">No song</option>
          {songs.map((o) => (
            <option key={o.id} value={o.id} disabled={!o.found}>
              {o.name}
              {o.found ? ` · ${o.found}` : " · beats not found yet"}
            </option>
          ))}
        </select>
        {pick !== (songId ?? "") && (
          <button className={s.ghostInk} disabled={dirty} onClick={() => onSwap(pick || null)}>
            Use this song
          </button>
        )}
        {pick !== (songId ?? "") && dirty && <span className={s.paperHint}>Save or discard your changes first.</span>}
      </div>
      {!songId && <p className={s.paperHint}>No song: each shot plays with its own sound.</p>}
      {songId && !hasSong && <p className={s.paperHint}>{name ?? "This song"}&apos;s beats aren&apos;t found yet.</p>}
      {hasSong && (
        <>
          {bars.length > 1 && (
            <div className={s.songRow}>
              <span className={s.songLabel}>Starts at</span>
              <button
                className={s.ghostInk}
                disabled={bar === 0}
                onClick={() => onChange(shiftStart(cut, bars, -1))}
                aria-label="A bar earlier"
              >
                ◀ Bar
              </button>
              <input
                type="range"
                min={0}
                max={bars.length - 1}
                value={bar}
                aria-label="Where in the song the cut starts"
                aria-valuetext={`Bar ${bar + 1}, ${clock(bars[bar])}`}
                onChange={(e) => setDraftBar(Number(e.target.value))}
                onPointerUp={commitBar}
                onKeyUp={commitBar}
                onBlur={commitBar}
              />
              <button
                className={s.ghostInk}
                disabled={bar === bars.length - 1}
                onClick={() => onChange(shiftStart(cut, bars, 1))}
                aria-label="A bar later"
              >
                Bar ▶
              </button>
              <span className={s.cutTime}>
                Bar {bar + 1} · {clock(bars[bar])}
              </span>
            </div>
          )}
          <div className={s.songRow}>
            <label className={s.songLabel} htmlFor="song-volume">
              Volume
            </label>
            <input
              id="song-volume"
              type="range"
              min={0}
              max={100}
              step={5}
              value={volume}
              aria-valuetext={`${volume}%`}
              onChange={(e) => setDraftVolume(Number(e.target.value))}
              onPointerUp={commitVolume}
              onKeyUp={commitVolume}
              onBlur={commitVolume}
            />
            <span className={s.cutTime}>{volume}%</span>
          </div>
          <div className={s.songRow}>
            <label className={s.songLabel}>
              Fade in{" "}
              <select value={mix.fadeIn} onChange={(e) => setMix({ fadeIn: Number(e.target.value) })}>
                {FADES.map((f) => (
                  <option key={f} value={f}>
                    {fadeLabel(f)}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.songLabel}>
              Fade out{" "}
              <select value={mix.fadeOut} onChange={(e) => setMix({ fadeOut: Number(e.target.value) })}>
                {FADES.map((f) => (
                  <option key={f} value={f}>
                    {fadeLabel(f)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className={s.paperHint}>
            Moving the start re-snaps every cut to the beats from there. Each shot&apos;s sound setting still applies on
            top of the volume.
          </p>
        </>
      )}
    </fieldset>
  );
}

/** The usual gap between beats, or 0 without a song. */
function beatLength(grid: number[]): number {
  if (grid.length < 2) return 0;
  const gaps = grid
    .slice(1)
    .map((g, i) => g - grid[i])
    .sort((a, b) => a - b);
  return Math.round(gaps[Math.floor(gaps.length / 2)] * 1000) / 1000;
}

const PLACE_LABEL: Record<TextPlace, string> = { top: "Top", middle: "Middle", bottom: "Bottom" };

/** Words over a shot: type them, or take the shot's line from the script as a caption. */
function TextEditor({
  item,
  line,
  locked,
  onCommit,
}: {
  item: ShotItem;
  line: string | null;
  locked: boolean;
  onCommit: (text: ShotText | null) => void;
}) {
  const length = Math.round((item.out - item.in) * 10) / 10;
  const current: ShotText = item.text ?? { text: "", place: "top", caption: false, from: 0, to: null };
  const [draft, setDraft] = useState(current.text);
  const [from, setFrom] = useState(String(current.from));
  const [to, setTo] = useState(current.to === null ? "" : String(current.to));
  const commit = (next: Partial<ShotText>) => {
    const text = { ...current, text: draft, ...next };
    if (
      text.text !== current.text ||
      next.place !== undefined ||
      next.from !== undefined ||
      "to" in next ||
      next.caption !== undefined
    )
      onCommit(text.text.trim() ? text : null);
  };
  const part = current.to !== null || current.from > 0;

  return (
    <fieldset className={s.textSet} disabled={locked}>
      <legend>Words on screen</legend>
      <textarea
        className={s.ownAngle}
        rows={2}
        maxLength={MAX_TEXT}
        value={draft}
        placeholder="A line, a caption or “Episode 3”"
        aria-label="Words on screen"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== current.text && commit({})}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (draft !== current.text) commit({});
          }
        }}
      />
      <div className={s.textRow}>
        {TEXT_PLACES.map((place) => (
          <label key={place}>
            <input
              type="radio"
              name="text-place"
              checked={current.place === place}
              disabled={!draft.trim()}
              onChange={() => commit({ place })}
            />{" "}
            {PLACE_LABEL[place]}
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={current.caption}
            disabled={!draft.trim()}
            onChange={(e) => commit({ caption: e.target.checked })}
          />{" "}
          Caption style
        </label>
      </div>
      {item.text && (
        <div className={s.textRow}>
          <label>
            <input
              type="checkbox"
              checked={part}
              onChange={(e) => {
                setFrom("0");
                setTo(e.target.checked ? String(length) : "");
                commit(e.target.checked ? { from: 0, to: length } : { from: 0, to: null });
              }}
            />{" "}
            Only part of the shot
          </label>
          {part && (
            <>
              <label>
                from{" "}
                <input
                  className={s.seconds}
                  type="number"
                  min={0}
                  max={length}
                  step={0.1}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  onBlur={() => {
                    const f = Math.min(Math.max(0, Number(from) || 0), length);
                    commit({ from: f, to: current.to === null ? null : Math.max(f, current.to) });
                  }}
                />{" "}
                s
              </label>
              <label>
                to{" "}
                <input
                  className={s.seconds}
                  type="number"
                  min={0}
                  max={length}
                  step={0.1}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  onBlur={() => commit({ to: Math.min(Math.max(current.from, Number(to) || length), length) })}
                />{" "}
                s of {length.toFixed(1)} s
              </label>
            </>
          )}
        </div>
      )}
      <div className={s.textRow}>
        {line && (
          <button
            className={s.paperLink}
            onClick={() => {
              const c = captionText(line);
              setDraft(c.text);
              onCommit(c);
            }}
          >
            Caption from the script
          </button>
        )}
        {item.text && (
          <button
            className={s.paperLink}
            onClick={() => {
              setDraft("");
              onCommit(null);
            }}
          >
            Take the words off
          </button>
        )}
      </div>
      <p className={s.paperHint}>
        Set inside the safe area, clear of the app&apos;s buttons (the dashed box on the preview). Plain font until the
        series fonts arrive.
      </p>
    </fieldset>
  );
}

/** A black card: its words and how long it holds. */
function CardEditor({
  item,
  beat,
  locked,
  onText,
  onLength,
}: {
  item: CardItem;
  beat: number;
  locked: boolean;
  onText: (text: string) => void;
  onLength: (length: number) => void;
}) {
  const [draft, setDraft] = useState(item.text ?? "");
  const lengths = beat > 0 ? [1, 2, 4, 8].map((n) => ({ n, secs: n * beat })) : [1, 2, 3].map((n) => ({ n, secs: n }));
  return (
    <fieldset className={s.textSet} disabled={locked}>
      <legend>Black card</legend>
      <textarea
        className={s.ownAngle}
        rows={2}
        maxLength={MAX_TEXT}
        value={draft}
        placeholder="THIS FRIDAY"
        aria-label="Words on the card"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== (item.text ?? "") && onText(draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (draft !== (item.text ?? "")) onText(draft);
          }
        }}
      />
      <div className={s.textRow}>
        <label>
          Holds for{" "}
          <select
            value={lengths.find((l) => Math.abs(l.secs - item.length) < 0.01)?.secs ?? item.length}
            onChange={(e) => onLength(Number(e.target.value))}
          >
            {!lengths.some((l) => Math.abs(l.secs - item.length) < 0.01) && (
              <option value={item.length}>{item.length.toFixed(1)} s</option>
            )}
            {lengths.map((l) => (
              <option key={l.n} value={l.secs}>
                {beat > 0 ? `${l.n} ${l.n === 1 ? "beat" : "beats"} (${l.secs.toFixed(1)} s)` : `${l.secs} s`}
              </option>
            ))}
          </select>
        </label>
      </div>
    </fieldset>
  );
}
