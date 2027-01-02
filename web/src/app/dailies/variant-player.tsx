"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SAFE_AREA, WIDE_SAFE_AREA, type Platform } from "@/lib/cuts";
import type { SetScreen } from "@/lib/director-data";
import type { VideoCutVariant } from "@/lib/locked-ending";
import { clipAt, clipStarts, levelPoints, soundWindows, type AudioTrack, type SoundWindow } from "@/lib/variant-play";
import { FRAME, Transport } from "../cuts/player";
import cuts from "../cuts/cuts.module.css";
import e from "../cuts/editor.module.css";
import { useSeriesFonts } from "../use-fonts";

type Piece = { buffer: AudioBuffer; at: number; offset: number; track: AudioTrack | null };
/** How far the picture may drift from the sound before it's put back. */
const DRIFT = 0.25;
/** Takes the click off the start and end of a line. */
const EDGE = 0.01;

const fetchSound = async (ctx: BaseAudioContext, url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return ctx.decodeAudioData(await res.arrayBuffer());
};

/** Just the part of a sound a clip needs, so a long episode's sound isn't kept in memory. */
function slice(ctx: BaseAudioContext, from: AudioBuffer, w: SoundWindow): AudioBuffer | null {
  const a = Math.round(w.sourceSec * from.sampleRate);
  const b = Math.min(from.length, a + Math.round((w.endSec - w.startSec) * from.sampleRate));
  if (b <= a) return null;
  const out = ctx.createBuffer(from.numberOfChannels, b - a, from.sampleRate);
  for (let c = 0; c < from.numberOfChannels; c++) out.copyToChannel(from.getChannelData(c).subarray(a, b), c);
  return out;
}

/** Loads a version's sound: its music, and the lines and room sound of the clips that are heard. */
function useSound(variant: VideoCutVariant, media: SetScreen["media"]) {
  const ctx = useRef<AudioContext | null>(null);
  const [pieces, setPieces] = useState<Piece[] | null>(null);
  const [missing, setMissing] = useState(false);
  const { songs, videos } = media;

  useEffect(() => {
    let gone = false;
    const context = new AudioContext();
    ctx.current = context;
    (async () => {
      const windows = soundWindows(variant);
      let lost = false;
      const found: Piece[] = [];
      const load = async (url: string | null | undefined, take: (sound: AudioBuffer) => void) => {
        try {
          if (!url) throw new Error("no address");
          take(await fetchSound(context, url));
        } catch {
          lost = true;
        }
      };
      // One at a time: each video's sound is let go once its lines are taken out of it.
      for (const file of new Set(windows.map((w) => w.file))) {
        if (gone) return;
        await load(videos[file], (sound) => {
          for (const w of windows.filter((x) => x.file === file)) {
            const buffer = slice(context, sound, w);
            if (buffer) found.push({ buffer, at: w.startSec, offset: 0, track: null });
          }
        });
      }
      for (const track of variant.audioTracks) {
        if (gone) return;
        await load(songs[track.fileId], (buffer) =>
          found.push({ buffer, at: track.timelineStartSec, offset: track.cueStartOffsetSec, track }),
        );
      }
      if (gone) return;
      setPieces(found);
      setMissing(lost);
    })();
    return () => {
      gone = true;
      context.close().catch(() => {});
    };
  }, [variant, songs, videos]);

  return { ctx, pieces, missing };
}

/**
 * Plays one of the A, B and C cuts as planned: the songs with their crossfade, dips under dialogue
 * and hard mutes, and lines that start before or run past their picture. The sound is set out in
 * advance on the browser's audio clock, and the picture follows that clock.
 */
export function useVariantPlayer(variant: VideoCutVariant, media: SetScreen["media"], platform: Platform) {
  const { ctx, pieces, missing } = useSound(variant, media);
  const videos = useRef(new Map<string, HTMLVideoElement>());
  const nodes = useRef<AudioBufferSourceNode[]>([]);
  const started = useRef({ at: 0, from: 0 });
  const current = useRef<number | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [shape, setShape] = useState<{ w: number; h: number } | null>(null);
  const [guide, setGuide] = useState(true);
  const families = useSeriesFonts(media.fonts);
  const starts = useMemo(() => clipStarts(variant), [variant]);
  const length = starts[starts.length - 1];
  const files = [...new Set(variant.clips.flatMap((c) => (c.type === "shot" ? [c.sourceVideoId] : [])))];
  const pictures = files.every((f) => media.videos[f]);
  const ready = pictures && pieces !== null;
  const clamp = (x: number) => Math.min(Math.max(0, x), Math.max(0, length - 0.001));
  const index = clipAt(starts, clamp(t));
  const clip = index === null ? undefined : variant.clips[index];

  // Paused, the screen shows the frame under the playhead.
  useEffect(() => {
    if (playing || index === null || clip?.type !== "shot") return;
    const v = videos.current.get(clip.sourceVideoId);
    if (v) v.currentTime = Math.min(clip.inPointSec + Math.max(0.02, t - starts[index]), clip.outPointSec - 0.02);
  }, [playing, t, index, clip, starts]);

  function silence() {
    for (const n of nodes.current) {
      try {
        n.stop();
      } catch {
        // already finished
      }
      n.disconnect();
    }
    nodes.current = [];
  }

  function stop() {
    silence();
    for (const v of videos.current.values()) v.pause();
    current.current = null;
    setPlaying(false);
  }

  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const step = () => {
      const now = started.current.from + Math.max(0, (ctx.current?.currentTime ?? 0) - started.current.at);
      const i = clipAt(starts, now);
      if (i === null) {
        stop();
        setT(0);
        return;
      }
      const c = variant.clips[i];
      if (c.type === "shot") {
        const v = videos.current.get(c.sourceVideoId);
        const want = c.inPointSec + now - starts[i];
        if (i !== current.current) {
          for (const [file, other] of videos.current) if (file !== c.sourceVideoId) other.pause();
          if (v) {
            v.currentTime = want;
            v.play().catch(() => {});
          }
        } else if (v && Math.abs(v.currentTime - want) > DRIFT) v.currentTime = want;
      } else if (i !== current.current) for (const v of videos.current.values()) v.pause();
      current.current = i;
      setT(now);
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, variant, starts]); // eslint-disable-line react-hooks/exhaustive-deps

  async function playFrom(from: number) {
    const context = ctx.current;
    if (!context || !pieces) return;
    silence();
    await context.resume();
    const begin = from >= length - 0.002 ? 0 : from;
    const at = context.currentTime + 0.06;
    for (const p of pieces) {
      const end = p.track ? p.track.timelineEndSec : p.at + p.buffer.duration;
      if (end <= begin + 0.01) continue;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = p.buffer;
      source.connect(gain).connect(context.destination);
      const first = Math.max(begin, p.at);
      const when = at + first - begin;
      if (p.track) {
        const points = levelPoints(variant, p.track, first);
        gain.gain.setValueAtTime(points[0]?.level ?? 0, when);
        for (const q of points.slice(1)) gain.gain.linearRampToValueAtTime(q.level, at + q.at - begin);
      } else {
        gain.gain.setValueAtTime(0, when);
        gain.gain.linearRampToValueAtTime(1, when + EDGE);
        gain.gain.setValueAtTime(1, Math.max(when + EDGE, when + end - first - EDGE));
        gain.gain.linearRampToValueAtTime(0, when + end - first);
      }
      source.start(when, p.offset + first - p.at, end - first);
      nodes.current.push(source);
    }
    current.current = null;
    started.current = { at, from: begin };
    setT(begin);
    setPlaying(true);
  }

  function seek(to: number) {
    const x = clamp(to);
    if (playing) void playFrom(x);
    else setT(x);
  }

  const safe = shape && shape.w > shape.h ? WIDE_SAFE_AREA : SAFE_AREA[platform];
  const shown = clip?.type === "shot" ? clip.sourceVideoId : null;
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
              muted
              onLoadedMetadata={(ev) => {
                const v = ev.currentTarget;
                if (!shape && v.videoWidth && v.videoHeight) setShape({ w: v.videoWidth, h: v.videoHeight });
                if (!playing && clip?.type === "shot" && clip.sourceVideoId === file) v.currentTime = clip.inPointSec + 0.02;
              }}
              className={file === shown ? cuts.on : cuts.off}
              aria-hidden={file !== shown}
            />
          ) : null,
        )}
        <div
          className={`${cuts.safe} ${playing || !guide ? "" : cuts.safeGuide} ${clip?.type === "title_card" ? cuts.at_middle : ""}`}
          style={{
            top: `${safe.top * 100}%`,
            bottom: `${safe.bottom * 100}%`,
            left: `${safe.left * 100}%`,
            right: `${safe.right * 100}%`,
          }}
          aria-hidden="true"
        >
          {clip?.type === "title_card" && (
            <p className={cuts.titleWords} style={{ fontFamily: families.title }}>
              {clip.text}
            </p>
          )}
        </div>
        {!ready && (
          <p className={cuts.screenNote}>
            {pictures ? "Loading the sound…" : "The preview copy is being made. Usually a minute or two."}
          </p>
        )}
      </div>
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
      onStep={(frames) => {
        stop();
        setT((now) => clamp(Math.round((now + frames * FRAME) / FRAME) * FRAME));
      }}
      onToggle={() => (playing ? stop() : void playFrom(t))}
    />
  );
  return { screen, transport, seek, index, starts, soundMissing: missing };
}
