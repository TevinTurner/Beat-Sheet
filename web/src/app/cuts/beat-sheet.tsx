"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import {
  addCard,
  beatGrid,
  duplicate,
  soundsForSong,
  split,
  trim,
  type Anchor,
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
  PLATFORM_LABEL,
  songMix,
  textWindow,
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
import { Timeline, type Pick } from "./timeline";
import { useWaveform } from "./use-waveform";
import s from "./cuts.module.css";
import e from "./editor.module.css";

type Version = { number: number; madeBy: string; cut: CutFile };
const SOUND_ORDER = ["song", "both", "clip"] as const;

/**
 * The editor, laid out like a desktop video editor: tools and media on the left, the preview in the
 * middle, settings for what's picked on the right, and the timeline along the bottom (text, video and
 * the song with its waveform and beats). Pick a block to see what it shows, set its sound, move it,
 * take it out or swap it for another safe shot. Every change snaps the cut back onto the beats.
 * Changes stay here, with Undo, until they're saved as a new version.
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
  title,
  back,
  cutPanel,
}: {
  title: string;
  /** Where the back arrow goes, and its name. */
  back: { href: string; label: string };
  /** The cut's settings and its delete button, shown in the Cut panel. */
  cutPanel: React.ReactNode;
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
  // After the song changes, the saved cut's start may not be on one of the new song's downbeats, and
  // a cut made with no song has every shot on its own sound: fix both, as one change to save.
  const [moved] = useState(() => {
    const off =
      hasSong &&
      downbeats.length > 0 &&
      Math.abs(nearestDownbeat(downbeats, version.cut.songStart) - version.cut.songStart) > 0.02;
    const heard = hasSong ? soundsForSong(version.cut, pool) : null;
    if (!off && !heard) return null;
    const base = heard ?? version.cut;
    const next = off ? snap(setSongStart(base, downbeats[0]), pool, beatGrid(beats, downbeats[0])) : base;
    return { cut: next, off, heard: Boolean(heard) };
  });
  const [history, setHistory] = useState<CutFile[]>(moved ? [version.cut, moved.cut] : [version.cut]);
  const [at, setAt] = useState(moved ? 1 : 0);
  const [selected, setSelected] = useState(0);
  const [swapping, setSwapping] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lastMerge, setLastMerge] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<"song" | null>(null);
  const [tab, setTab] = useState<Tab>("media");
  const [zoom, setZoom] = useState(1);
  const peaks = useWaveform(media.song);

  const cut = history[at];
  const player = useCutPlayer(cut, media, platform);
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
  function change(next: CutFile, select = selected, merge?: string, anchors?: Record<number, Anchor>) {
    player.pause();
    const snapped = snap(next, pool, hasSong ? beatGrid(beats, next.songStart) : [], anchors);
    const fold = merge !== undefined && merge === lastMerge && at > 0 && at === history.length - 1;
    setLastMerge(merge);
    if (fold) {
      setHistory([...history.slice(0, at), snapped]);
    } else {
      setHistory([...history.slice(0, at + 1), snapped]);
      setAt(at + 1);
    }
    setSelected(Math.max(0, Math.min(select, snapped.items.length - 1)));
    if (select !== selected) setPick(null);
    setSwapping(false);
    setError(null);
  }

  async function swapSong(id: string | null) {
    setBusy("song");
    setError(null);
    try {
      await onSwapSong(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change the song. Try again.");
    } finally {
      setBusy(null);
    }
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

  const picked: Pick = pick === "song" ? "song" : selected;
  const labels = cut.items.map((it) =>
    it.type === "card" ? it.text?.trim() || "Black card" : sourceOf(it, index)?.action || "A shot",
  );
  const songName = songs.find((x) => x.id === songId)?.name;
  const bars = [...downbeats].sort((x, y) => x - y);
  const bar = Math.max(0, bars.indexOf(nearestDownbeat(bars, cut.songStart)));
  const songLabel = !songId
    ? "No song: each shot plays with its own sound"
    : !hasSong
      ? `${songName ?? "The song"}: beats not found yet`
      : `${songName ?? "Song"} · from bar ${bar + 1}`;
  const inCut = new Set(cut.items.flatMap((it) => (it.type === "shot" ? [`${it.file}:${it.shot}`] : [])));
  const swappable =
    item?.type === "shot" && pick !== "song" ? new Set(swapChoices(cut, selected, pool).map((p) => p.id)) : null;

  /** Picks an item on the timeline and puts the playhead where its words start (or at its start). */
  function pickItem(p: Pick) {
    setSwapping(false);
    if (p === "song") {
      setPick("song");
      return;
    }
    setPick(null);
    setSelected(p);
    const it = cut.items[p];
    const from = it?.type === "shot" ? (textWindow(it)?.from ?? 0) : 0;
    player.seek(starts[p] + from + 0.001);
  }

  const under = itemAt(cut, player.t);
  const splitAt = under ? split(cut, under.index, under.offset) : null;
  const canPickItem = pick !== "song" && Boolean(item);

  function doSplit() {
    if (!under || !splitAt) return;
    change(splitAt, under.index + 1, undefined, { [under.index]: "in", [under.index + 1]: "out" });
  }
  function doDelete() {
    if (canPickItem && cut.items.length > 1) change(remove(cut, selected), selected);
  }
  function doDuplicate() {
    const next = canPickItem ? duplicate(cut, selected) : null;
    if (next) change(next, selected + 1);
  }
  function undo() {
    if (at > 0 && !locked) {
      setAt(at - 1);
      setLastMerge(undefined);
    }
  }
  function redo() {
    if (at < history.length - 1 && !locked) {
      setAt(at + 1);
      setLastMerge(undefined);
    }
  }

  // Shortcuts, unless typing: Space plays, arrows step a frame, S splits, Delete deletes, ⌘Z / Ctrl+Z undo.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      if (!el || el.closest("input, textarea, select, [contenteditable]")) return;
      const mod = ev.metaKey || ev.ctrlKey;
      const k = ev.key.toLowerCase();
      if (mod && k === "z") (ev.shiftKey ? redo : undo)();
      else if (mod && k === "y") redo();
      else if (mod && k === "d") doDuplicate();
      else if (mod || ev.altKey) return;
      else if (ev.key === " ") {
        if (ev.repeat || el.closest("button, [role=slider]")) return;
        if (player.playing) player.pause();
        else if (player.ready) player.playFrom(player.t);
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        if (el.closest("[role=slider]")) return; // the playhead's own keys move it
        player.step((ev.key === "ArrowLeft" ? -1 : 1) * (ev.shiftKey ? 10 : 1));
      } else if (k === "s" && !locked) doSplit();
      else if ((ev.key === "Delete" || ev.key === "Backspace") && !locked) doDelete();
      else return;
      ev.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const notes = (
    <>
      {working && (
        <p className={e.note} role="status">
          <span className={s.dot} aria-hidden="true" /> Making another take. Usually under a minute.
        </p>
      )}
      {error && (
        <p className={e.noteError} role="alert">
          {error}
        </p>
      )}
      {moved && at === 1 && (
        <p className={e.note} role="status">
          {moved.off &&
            "The song changed, so the cut now starts on its first downbeat and every cut is back on a beat. "}
          {moved.heard &&
            "The cut was made without a song, so every shot was on its own sound: they're on the song now (song and clip where a line is spoken). "}
          Save to keep it.
        </p>
      )}
      {previews === "failed" && (
        <p className={e.noteError} role="alert">
          The preview copy couldn&apos;t be made.{" "}
          <button className={e.link} onClick={() => run("preview", `/api/cuts/${cutId}/preview`, { again: true })}>
            Try again
          </button>
        </p>
      )}
    </>
  );

  return (
    <div className={e.editor}>
      <header className={e.header}>
        <Link href={back.href} className={e.back} aria-label={`Back to ${back.label}`}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </Link>
        <div className={e.titleBlock}>
          <h1 className={e.title}>{title}</h1>
          <span className={e.status}>
            {back.label} · Version {version.number}
            {dirty ? " · Unsaved changes" : " · Saved"}
          </span>
        </div>
        <span className={e.spacer} />
        <button className={e.iconButton} aria-label="Undo" title="Undo" disabled={at === 0 || locked} onClick={undo}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h11a5 5 0 010 10h-3" />
          </svg>
        </button>
        <button
          className={e.iconButton}
          aria-label="Redo"
          title="Redo"
          disabled={at === history.length - 1 || locked}
          onClick={redo}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M15 14l5-5-5-5" />
            <path d="M20 9H9a5 5 0 000 10h3" />
          </svg>
        </button>
        {dirty && (
          <button
            className={e.textButton}
            disabled={locked}
            onClick={() => {
              setHistory([version.cut]);
              setAt(0);
              setSelected(0);
            }}
          >
            Discard
          </button>
        )}
        <span className={e.chip}>{PLATFORM_LABEL[platform]}</span>
        <button
          className={e.save}
          disabled={!dirty || locked}
          onClick={() => run("save", `/api/cuts/${cutId}/versions`, { cut, madeBy: "edit" })}
        >
          {busy === "save" ? "Saving…" : dirty ? `Save as version ${version.number + 1}` : "Saved"}
        </button>
      </header>

      <div className={e.body}>
        <nav className={e.rail} aria-label="Tools">
          {TABS.map(([id, label]) => (
            <button key={id} className={e.railButton} aria-pressed={tab === id} onClick={() => setTab(id)}>
              <TabIcon id={id} />
              {label}
            </button>
          ))}
        </nav>

        <aside className={e.panel} aria-label={TABS.find(([id]) => id === tab)?.[1]}>
          {tab === "media" && (
            <>
              <h2 className={e.panelTitle}>
                {several ? "The episodes" : `Episode ${Object.values(episodeOfFile)[0] ?? ""}`} · {pool.length} shots
              </h2>
              <p className={e.hint}>
                {swappable
                  ? "Pick a shot to put it in place of the one picked on the timeline."
                  : "Pick a shot on the timeline first, then one here to swap it in."}{" "}
                Shots that give something away are locked.
              </p>
              <ul className={e.media}>
                {pool.map((p) => {
                  const used = inCut.has(`${p.file}:${p.shot}`);
                  const can = Boolean(swappable?.has(p.id)) && !locked;
                  return (
                    <li key={p.id}>
                      <button
                        className={`${e.mediaItem} ${p.safe ? "" : e.mediaLocked}`}
                        disabled={!can}
                        onClick={() => item && change(swap(cut, selected, p))}
                        title={p.safe ? p.action : (p.why ?? "Held back")}
                      >
                        <span className={e.mediaFace}>
                          <span className={e.mediaLen}>{(p.end - p.start).toFixed(1)} s</span>
                          {used && <span className={e.mediaUsed}>In the cut</span>}
                          {!p.safe && (
                            <span className={e.mediaLock}>
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                aria-hidden="true"
                              >
                                <rect x="5" y="11" width="14" height="10" rx="2" />
                                <path d="M8 11V7a4 4 0 018 0v4" />
                              </svg>
                              Held back
                            </span>
                          )}
                        </span>
                        <span className={e.mediaName}>
                          {several && `Ep ${p.episode} · `}
                          {clock(p.start)} · {p.action || "A shot"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {tab === "audio" && (
            <>
              <h2 className={e.panelTitle}>Song</h2>
              <SongPanel
                part="choice"
                cut={cut}
                songs={songs}
                songId={songId}
                hasSong={hasSong}
                downbeats={downbeats}
                locked={locked}
                dirty={dirty}
                onChange={change}
                onSwap={swapSong}
              />
              {hasSong && (
                <button className={e.wide} onClick={() => pickItem("song")}>
                  Set where it starts, its volume and fades
                </button>
              )}
            </>
          )}
          {tab === "text" && (
            <>
              <h2 className={e.panelTitle}>Text</h2>
              <button
                className={e.wide}
                disabled={locked || pick === "song" || item?.type !== "shot"}
                onClick={() => {
                  setTab("text");
                  document.getElementById("words-on-screen")?.focus();
                }}
              >
                Words on the picked shot
              </button>
              <button
                className={`${e.wide} ${e.black}`}
                disabled={locked}
                onClick={() => change(addCard(cut, selected, beatLength(grid) * 2 || 1.4), selected + 1)}
              >
                Black card after the picked item
              </button>
              <p className={e.hint}>
                Captions come from the episode&apos;s dialogue: pick a shot with a line, then Caption from the dialogue.
                Words use the series&apos; title and companion fonts.
              </p>
            </>
          )}
          {tab === "cut" && (
            <>
              <h2 className={e.panelTitle}>This cut</h2>
              <p className={e.hint}>
                {angle ? (
                  <>
                    <b>Angle:</b> {angle}
                  </>
                ) : (
                  "Cut without AI help: the most charged safe shots, in story order, ending on the strongest."
                )}
              </p>
              <p className={e.hint}>
                {cut.items.length} items · {length.toFixed(1)} s
                {length < info.min &&
                  ` · shorter than a ${info.label.toLowerCase()} usually runs (${info.min} s): only so much is safe to show`}
              </p>
              {cutPanel}
              <div className={e.stack}>
                {takeProblem ? (
                  <p className={e.hint}>{takeProblem}</p>
                ) : (
                  <button
                    className={e.wide}
                    disabled={dirty || locked}
                    onClick={() =>
                      run("take", `/api/cuts/${cutId}/first-cut`, angle ? { take: true } : { take: true, ai: false })
                    }
                  >
                    Another take{" "}
                    <span className={e.hintInline}>{angle ? `up to ${formatUsd(picksCeiling)}` : "free"}</span>
                  </button>
                )}
                {firstCut && !isFirstCut && (
                  <button
                    className={e.wide}
                    disabled={dirty || locked}
                    onClick={() =>
                      run("restore", `/api/cuts/${cutId}/versions`, { cut: firstCut.cut, madeBy: "restore" })
                    }
                  >
                    Back to the {firstCut.madeBy === "take" ? "last take" : "first cut"} (version {firstCut.number})
                  </button>
                )}
                <button className={e.wide} onClick={onAgain} disabled={dirty || locked}>
                  Try another angle
                </button>
                {dirty && <p className={e.hint}>Save or discard your changes first.</p>}
              </div>
            </>
          )}
        </aside>

        <main className={e.center}>
          <div className={e.notes}>{notes}</div>
          {player.screen}
          {player.transport}
        </main>

        <aside className={e.inspector} aria-label="Settings for what's picked">
          {pick === "song" ? (
            <>
              <h2 className={e.panelTitle}>Song</h2>
              <SongPanel
                part="mix"
                cut={cut}
                songs={songs}
                songId={songId}
                hasSong={hasSong}
                downbeats={downbeats}
                locked={locked}
                dirty={dirty}
                onChange={change}
                onSwap={swapSong}
              />
            </>
          ) : item ? (
            <>
              <h2 className={e.panelTitle}>
                {item.type === "card" ? "Black card" : `Shot ${selected + 1}`}
                <span className={e.panelSub}>
                  {clock(starts[selected])}
                  {item.type === "shot" &&
                    ` · ${several ? `Episode ${episodeOfFile[item.file]}, ` : ""}${clock(item.in)}–${clock(item.out)} of the episode`}
                </span>
              </h2>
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
                  <p className={e.what}>{src?.action || "The AI hasn't read this shot yet."}</p>
                  {src?.characters.length ? <p className={e.hint}>{src.characters.join(", ")}</p> : null}
                  {src?.line && <blockquote className={s.line}>{src.line}</blockquote>}
                  {hasSong && (
                    <fieldset className={e.field} disabled={locked}>
                      <legend>Sound</legend>
                      <div className={e.segmented}>
                        {SOUND_ORDER.map((sound) => (
                          <label key={sound} className={item.sound === sound ? e.segOn : undefined}>
                            <input
                              type="radio"
                              name="sound"
                              checked={item.sound === sound}
                              onChange={() => change(setSound(cut, selected, sound))}
                            />
                            {SOUND_LABEL[sound]}
                          </label>
                        ))}
                      </div>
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
              <div className={e.actions}>
                <button
                  className={e.action}
                  disabled={locked || selected === 0}
                  onClick={() => change(move(cut, selected, selected - 1), selected - 1)}
                >
                  Move earlier
                </button>
                <button
                  className={e.action}
                  disabled={locked || selected === cut.items.length - 1}
                  onClick={() => change(move(cut, selected, selected + 1), selected + 1)}
                >
                  Move later
                </button>
                {item.type === "shot" && (
                  <button className={e.action} disabled={locked} onClick={() => setSwapping(!swapping)}>
                    {swapping ? "Keep this shot" : "Swap for another shot"}
                  </button>
                )}
                <button
                  className={e.action}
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
            </>
          ) : null}
        </aside>
      </div>

      <Timeline
        cut={cut}
        span={span}
        labels={labels}
        picked={picked}
        onPick={pickItem}
        t={player.t}
        playing={player.playing}
        onSeek={player.seek}
        grid={grid}
        peaks={peaks}
        songLabel={songLabel}
        hasSong={hasSong}
        zoom={zoom}
        onZoom={setZoom}
        locked={locked}
        onNow={onNow}
        onMove={(from, to) => change(move(cut, from, to), to)}
        onTrim={(i, edge, length) => {
          const it = cut.items[i];
          const to = it.type === "card" ? length : edge === "out" ? it.in + length : it.out - length;
          change(trim(cut, i, edge, to, pool), i, undefined, { [i]: edge === "in" ? "out" : "in" });
        }}
        onSplit={doSplit}
        onDelete={doDelete}
        onDuplicate={doDuplicate}
        canSplit={Boolean(splitAt)}
      />
    </div>
  );
}

const TABS = [
  ["media", "Media"],
  ["audio", "Audio"],
  ["text", "Text"],
  ["cut", "Cut"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Plain line icons for the tool rail (drawn here, not taken from another app). */
function TabIcon({ id }: { id: Tab }) {
  const paths: Record<Tab, React.ReactNode> = {
    media: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M10 9.5v5l4-2.5z" />
      </>
    ),
    audio: (
      <>
        <path d="M9 18V6l10-2v12" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="17" cy="16" r="2" />
      </>
    ),
    text: <path d="M5 6h14M12 6v13M9 19h6" />,
    cut: (
      <>
        <path d="M4 7h16M4 12h16M4 17h10" />
      </>
    ),
  };
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      {paths[id]}
    </svg>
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
  part,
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
  /** "choice": which song; "mix": where it starts, its volume and fades. */
  part: "choice" | "mix";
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
    <fieldset className={e.songFields} disabled={locked}>
      <legend className={e.hidden}>{part === "choice" ? "Which song" : "Where it starts, volume and fades"}</legend>
      {part === "choice" && (
        <div className={e.songRow}>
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
            <button className={e.textButton} disabled={dirty} onClick={() => onSwap(pick || null)}>
              Use this song
            </button>
          )}
          {pick !== (songId ?? "") && dirty && <span className={e.hint}>Save or discard your changes first.</span>}
        </div>
      )}
      {part === "choice" && !songId && <p className={e.hint}>No song: each shot plays with its own sound.</p>}
      {part === "choice" && songId && !hasSong && (
        <p className={e.hint}>{name ?? "This song"}&apos;s beats aren&apos;t found yet.</p>
      )}
      {part === "mix" && hasSong && (
        <>
          {bars.length > 1 && (
            <div className={e.songRow}>
              <span className={e.songName}>Starts at</span>
              <button
                className={e.textButton}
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
                className={e.textButton}
                disabled={bar === bars.length - 1}
                onClick={() => onChange(shiftStart(cut, bars, 1))}
                aria-label="A bar later"
              >
                Bar ▶
              </button>
              <span className={e.songValue}>
                Bar {bar + 1} · {clock(bars[bar])}
              </span>
            </div>
          )}
          <div className={e.songRow}>
            <label className={e.songName} htmlFor="song-volume">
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
            <span className={e.songValue}>{volume}%</span>
          </div>
          <div className={e.songRow}>
            <label className={e.songName}>
              Fade in{" "}
              <select value={mix.fadeIn} onChange={(e) => setMix({ fadeIn: Number(e.target.value) })}>
                {FADES.map((f) => (
                  <option key={f} value={f}>
                    {fadeLabel(f)}
                  </option>
                ))}
              </select>
            </label>
            <label className={e.songName}>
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
          <p className={e.hint}>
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

/** Words over a shot: type them, or take the line heard in the shot as a caption. */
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
        id="words-on-screen"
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
            Caption from the dialogue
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
        Set inside the safe area, clear of the app&apos;s buttons (the dashed box on the preview), in the series&apos;
        fonts.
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
