"use client";

import { useEffect, useRef, useState } from "react";
import { itemAt, mix } from "@/lib/cut-play";
import {
  cutSeconds,
  SAFE_AREA,
  songLevel,
  songMix,
  textWindow,
  WIDE_SAFE_AREA,
  type CutFile,
  type CutItem,
  type Platform,
  type TextPlace,
} from "@/lib/cuts";
import { NO_FONTS, type SeriesFonts } from "@/lib/fonts";
import { useSeriesFonts } from "../use-fonts";
import s from "./cuts.module.css";
import e from "./editor.module.css";

export type PreviewMedia = {
  /** Signed addresses of each episode video's preview copy, by file id; null while it's being made. */
  videos: Record<string, string | null>;
  /** The song's signed address, if the cut has one. */
  song: string | null;
  /** The series' fonts for the words on screen; the plain default where none is set. */
  fonts?: SeriesFonts;
};

/** While paused, a shot shows its frame `offset` seconds in (a hair past a cut, so it's the right shot). */
function showFrame(v: HTMLVideoElement | undefined, item: CutItem | undefined, offset: number) {
  if (!v || item?.type !== "shot") return;
  v.currentTime = item.in + Math.min(Math.max(offset, 0.04), Math.max(0.04, item.out - item.in - 0.04));
}

/** One frame, for stepping: previews run at about 30 frames a second. */
export const FRAME = 1 / 30;

/** How far a video may drift from where the cut says it should be before it's put back. */
const DRIFT = 0.25;

/**
 * Plays a cut from the preview copies: the song runs the clock (from the cut's start in the song),
 * and at each cut the episode video jumps to the next shot. Each shot's sound setting sets the mix.
 * Paused, the screen shows the frame under the playhead, which can be dragged (seek) or stepped a
 * frame at a time.
 */
export function useCutPlayer(cut: CutFile, media: PreviewMedia, platform: Platform) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const started = useRef({ at: 0, from: 0 });
  const current = useRef(-1);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [shape, setShape] = useState<{ w: number; h: number } | null>(null);
  const [guide, setGuide] = useState(true);
  const hasSong = Boolean(media.song);
  const families = useSeriesFonts(media.fonts ?? NO_FONTS);
  const length = cutSeconds(cut);
  const ready = cut.items.every((it) => it.type === "card" || Boolean(media.videos[it.file]));

  const clamp = (x: number) => Math.min(Math.max(0, x), Math.max(0, length - 0.001));
  const still = playing ? null : itemAt(cut, clamp(t));

  // Paused, the screen shows the frame under the playhead, as it will look.
  useEffect(() => {
    if (playing || !still) return;
    const item = cut.items[still.index];
    if (item?.type === "shot") showFrame(videos.current.get(item.file), item, still.offset);
  }, [playing, still?.index, still?.offset, cut]); // eslint-disable-line react-hooks/exhaustive-deps

  function pauseAll() {
    audio.current?.pause();
    for (const v of videos.current.values()) v.pause();
  }

  // While playing, follow the clock and switch shots at each cut.
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const step = () => {
      const a = audio.current;
      const now =
        hasSong && a
          ? a.currentTime - cut.songStart
          : started.current.from + (performance.now() - started.current.at) / 1000;
      const at = itemAt(cut, now);
      if (!at) {
        pauseAll();
        setPlaying(false);
        setT(0);
        current.current = -1;
        return;
      }
      const item = cut.items[at.index];
      // The song's level: the shot's sound setting, times the cut's volume and fades.
      const level = songLevel(songMix(cut), now, cutSeconds(cut));
      if (a) a.volume = (item.type === "shot" ? mix(item.sound, hasSong).song : 1) * level;
      if (item.type === "shot") {
        const v = videos.current.get(item.file);
        const want = item.in + at.offset;
        if (at.index !== current.current) {
          const m = mix(item.sound, hasSong);
          for (const [file, other] of videos.current) if (file !== item.file) other.pause();
          if (v) {
            v.muted = !m.clip;
            v.currentTime = want;
            v.play().catch(() => {});
          }
          setActive(item.file);
        } else if (v && Math.abs(v.currentTime - want) > DRIFT) v.currentTime = want;
      } else if (at.index !== current.current) {
        for (const v of videos.current.values()) v.pause();
        setActive(null);
      }
      current.current = at.index;
      setT(now);
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, cut, hasSong]);

  function playFrom(from: number) {
    const start = from >= length ? 0 : from;
    current.current = -1;
    started.current = { at: performance.now(), from: start };
    setT(start);
    if (audio.current) {
      audio.current.currentTime = cut.songStart + start;
      audio.current.play().catch(() => {});
    }
    setPlaying(true);
  }

  function pause() {
    pauseAll();
    setPlaying(false);
  }

  /** Moves the playhead; while playing, playback carries on from there. */
  function seek(to: number) {
    const at = clamp(to);
    if (playing) playFrom(at);
    else setT(at);
  }

  /** Steps the paused playhead by whole frames. */
  function step(frames: number) {
    pause();
    setT((now) => clamp(Math.round((now + frames * FRAME) / FRAME) * FRAME));
  }

  const files = [...new Set(cut.items.flatMap((it) => (it.type === "shot" ? [it.file] : [])))];
  const on = playing ? itemAt(cut, t) : still;
  const over = on ? cut.items[on.index] : undefined;
  const shown = playing ? active : over?.type === "shot" ? over.file : null;
  let words: { text: string; place: TextPlace; caption: boolean } | null = null;
  if (over?.type === "card" && over.text?.trim()) words = { text: over.text, place: "middle", caption: false };
  else if (over?.type === "shot" && over.text) {
    const w = textWindow(over);
    if (w && on && on.offset >= w.from - 0.001 && on.offset < w.to) words = over.text;
  }
  const safe = shape && shape.w > shape.h ? WIDE_SAFE_AREA : SAFE_AREA[platform];

  const screen = (
    <div className={e.stage}>
      <div className={e.screen} style={{ aspectRatio: shape ? `${shape.w} / ${shape.h}` : "9 / 16" }}>
        {files.map((file) =>
          media.videos[file] ? (
            <video
              key={file}
              ref={(el) => {
                if (el) videos.current.set(file, el);
                else videos.current.delete(file);
              }}
              src={media.videos[file] ?? undefined}
              preload="auto"
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (!shape && v.videoWidth && v.videoHeight) setShape({ w: v.videoWidth, h: v.videoHeight });
                const at = itemAt(cut, clamp(t));
                const item = at ? cut.items[at.index] : undefined;
                if (!playing && at && item?.type === "shot" && item.file === file) showFrame(v, item, at.offset);
              }}
              muted
              className={file === shown ? s.on : s.off}
              aria-hidden={file !== shown}
            />
          ) : null,
        )}
        <div
          className={`${s.safe} ${playing || !guide ? "" : s.safeGuide} ${words ? s[`at_${words.place}`] : ""}`}
          style={{
            top: `${safe.top * 100}%`,
            bottom: `${safe.bottom * 100}%`,
            left: `${safe.left * 100}%`,
            right: `${safe.right * 100}%`,
          }}
          aria-hidden="true"
        >
          {words && (
            <p
              className={words.caption ? s.captionWords : s.titleWords}
              style={{ fontFamily: words.caption ? families.companion : families.title }}
            >
              {words.text}
            </p>
          )}
        </div>
        {!ready && <p className={s.screenNote}>The preview copy is being made. Usually a minute or two.</p>}
      </div>
      {media.song && (
        <audio
          ref={(el) => {
            audio.current = el;
          }}
          src={media.song}
          preload="auto"
        />
      )}
    </div>
  );

  const transport = (
    <Transport
      t={t}
      length={length}
      ready={ready}
      playing={playing}
      guide={guide}
      onGuide={setGuide}
      onStep={step}
      onToggle={() => (playing ? pause() : playFrom(t))}
    />
  );

  return { t, playing, ready, length, playFrom, pause, seek, step, screen, transport };
}

/** Time, play and pause, frame steps and the safe-area guide, for the cut player and the A/B/C player. */
export function Transport({
  t,
  length,
  ready,
  playing,
  guide,
  onGuide,
  onStep,
  onToggle,
}: {
  t: number;
  length: number;
  ready: boolean;
  playing: boolean;
  guide: boolean;
  onGuide: (on: boolean) => void;
  onStep: (frames: number) => void;
  onToggle: () => void;
}) {
  return (
    <div className={e.transport}>
      <span className={e.time}>
        {stamp(t)} <span className={e.timeOf}>/ {stamp(length)}</span>
      </span>
      <div className={e.transportButtons}>
        <button className={e.iconButton} disabled={!ready} onClick={() => onStep(-1)} aria-label="Back one frame">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="5" y="5" width="2.5" height="14" />
            <path d="M19 5v14L9 12z" />
          </svg>
        </button>
        <button
          className={e.playButton}
          disabled={!ready}
          onClick={onToggle}
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" />
              <rect x="14" y="5" width="4" height="14" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4l13 8-13 8z" />
            </svg>
          )}
        </button>
        <button className={e.iconButton} disabled={!ready} onClick={() => onStep(1)} aria-label="Forward one frame">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M5 5v14l10-7z" />
            <rect x="16.5" y="5" width="2.5" height="14" />
          </svg>
        </button>
      </div>
      <label className={e.guideToggle}>
        <input type="checkbox" checked={guide} onChange={(ev) => onGuide(ev.target.checked)} /> Safe area
      </label>
    </div>
  );
}

/** "00:04.20": minutes, seconds and hundredths, for the editor's clock. */
export function stamp(t: number): string {
  const x = Math.max(0, t);
  const m = Math.floor(x / 60);
  const sec = x - m * 60;
  return `${String(m).padStart(2, "0")}:${sec.toFixed(2).padStart(5, "0")}`;
}
