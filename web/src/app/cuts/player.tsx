"use client";

import { useEffect, useRef, useState } from "react";
import { itemAt, mix } from "@/lib/cut-play";
import { cutSeconds, songLevel, songMix, type CutFile } from "@/lib/cuts";
import { clock } from "./cut-ui";
import s from "./cuts.module.css";

export type PreviewMedia = {
  /** Signed addresses of each episode video's preview copy, by file id; null while it's being made. */
  videos: Record<string, string | null>;
  /** The song's signed address, if the cut has one. */
  song: string | null;
};

/** How far a video may drift from where the cut says it should be before it's put back. */
const DRIFT = 0.25;

/**
 * Plays a cut from the preview copies: the song runs the clock (from the cut's start in the song),
 * and at each cut the episode video jumps to the next shot. Each shot's sound setting sets the mix.
 */
export function useCutPlayer(cut: CutFile, media: PreviewMedia) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const started = useRef({ at: 0, from: 0 });
  const current = useRef(-1);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [shape, setShape] = useState<{ w: number; h: number } | null>(null);
  const hasSong = Boolean(media.song);
  const length = cutSeconds(cut);
  const ready = cut.items.every((it) => it.type === "card" || Boolean(media.videos[it.file]));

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

  const files = [...new Set(cut.items.flatMap((it) => (it.type === "shot" ? [it.file] : [])))];
  const shown = active ?? (playing ? null : files[0]);

  const view = (
    <div className={s.player}>
      <div
        className={s.screen}
        style={
          shape && shape.w > shape.h
            ? { aspectRatio: `${shape.w} / ${shape.h}`, width: "min(100%, 480px)" }
            : shape
              ? { aspectRatio: `${shape.w} / ${shape.h}` }
              : undefined
        }
      >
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
              }}
              muted
              className={file === shown ? s.on : s.off}
              aria-hidden={file !== shown}
            />
          ) : null,
        )}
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
      <div className={s.playerBar}>
        <button
          className={s.primary}
          disabled={!ready}
          onClick={() => (playing ? pause() : playFrom(t))}
          aria-label={playing ? "Pause" : "Play the cut"}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <span className={s.cutTime}>
          {clock(t)} / {clock(length)}
        </span>
      </div>
    </div>
  );

  return { t, playing, ready, playFrom, pause, view };
}
