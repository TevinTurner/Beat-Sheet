"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DailiesItem } from "@/lib/dailies";
import type { BeatSheetPlan, SceneBeat } from "@/lib/edl-schema";
import { beatSeconds } from "@/lib/plan-checks";
import { LUT_FILTERS, beatStarts, dbToGain, linesInBeat, typed } from "@/lib/preview";
import { DoodleOverlay } from "./Doodles";

/**
 * A rough preview of the cut, played from the dailies in the browser: trims, speeds, the grade,
 * transitions, camera moves, overlays, on-screen text and blackout voiceovers, over the score with
 * ducking. J-cuts and exact timing come with the final render.
 */
export function CutPreview({
  plan,
  items,
  aspectRatio,
  selected,
  onSelect,
}: {
  plan: BeatSheetPlan;
  items: DailiesItem[];
  aspectRatio: "9:16" | "16:9";
  selected: number;
  onSelect: (i: number) => void;
}) {
  const clips = new Map(items.filter((i) => i.kind === "video").map((i) => [i.id, i]));
  const scoreItem = items.find((i) => i.kind === "audio");
  const starts = beatStarts(plan.edl);
  const total = plan.edl.reduce((s, b) => s + beatSeconds(b), 0);

  const slots = [useRef<HTMLVideoElement>(null), useRef<HTMLVideoElement>(null)];
  const wraps = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const score = useRef<HTMLAudioElement>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(selected);
  const [clipTime, setClipTime] = useState(0);
  const [run, setRun] = useState(0);
  const state = useRef({ beat: selected, slot: 0, playing: false });

  const prepare = useCallback(
    async (el: HTMLVideoElement | null, b: SceneBeat | undefined) => {
      if (!el || !b) return;
      const clip = clips.get(b.sourceClipId);
      if (!clip) return;
      if (el.dataset.clip !== clip.id) {
        el.src = clip.url;
        el.dataset.clip = clip.id;
        await new Promise<void>((r) => el.addEventListener("loadedmetadata", () => r(), { once: true }));
      }
      el.currentTime = b.trimStartSec;
      el.playbackRate = b.speedMultiplier;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clips derive from items
    [items],
  );

  const volumes = useCallback(
    (el: HTMLVideoElement, b: SceneBeat) => {
      const clip = clips.get(b.sourceClipId);
      const speaks = b.blackoutVoiceover || linesInBeat(b, clip?.hearing?.dialogue ?? []).length > 0;
      const hasScore = Boolean(scoreItem && score.current);
      el.muted = false;
      el.volume = hasScore ? (speaks ? 1 : 0) : 1;
      if (score.current) score.current.volume = speaks ? dbToGain(plan.musicDuckingDb) : 1;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clips derive from items
    [items, plan.musicDuckingDb],
  );

  /** Camera move and transition for a beat, with the Web Animations API (the players stay mounted). */
  const animate = useCallback((slot: number, b: SceneBeat) => {
    const v = slots[slot]!.current;
    const w = wraps[slot]!.current;
    v?.getAnimations().forEach((a) => a.cancel());
    w?.getAnimations().forEach((a) => a.cancel());
    if (!v || !w || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ms = beatSeconds(b) * 1000;
    if (b.cameraMotion === "slow_push_in")
      v.animate([{ transform: "scale(1)" }, { transform: "scale(1.08)" }], { duration: ms, fill: "both" });
    else if (b.cameraMotion === "subtle_drift")
      v.animate([{ transform: "scale(1.04) translate(-1%, 0)" }, { transform: "scale(1.04) translate(1%, -0.5%)" }], {
        duration: ms,
        easing: "ease-in-out",
        fill: "both",
      });
    else if (b.cameraMotion === "quick_punch")
      v.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }], {
        duration: 180,
        easing: "ease-out",
        fill: "both",
      });
    if (b.transitionIn === "cross_dissolve") w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
    else if (b.transitionIn === "dip_to_black")
      w.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: "ease-in" });
    else if (b.transitionIn === "glitch")
      w.animate(
        [
          { transform: "translate(2%, 0) skewX(6deg)", filter: "hue-rotate(80deg) contrast(1.6)" },
          { transform: "translate(-2%, 1%) skewX(-4deg)", filter: "none" },
          { transform: "none" },
        ],
        { duration: 250, easing: "steps(4, end)" },
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, []);

  const stop = useCallback(() => {
    state.current.playing = false;
    setPlaying(false);
    slots.forEach((s) => s.current?.pause());
    score.current?.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, []);

  const playFrom = useCallback(
    async (i: number) => {
      const b = plan.edl[i];
      if (!b) return stop();
      const slot = state.current.slot;
      const el = slots[slot]!.current;
      if (!el) return;
      await prepare(el, b);
      state.current = { beat: i, slot, playing: true };
      setBeat(i);
      onSelect(i);
      setActive(slot);
      setRun((r) => r + 1);
      setPlaying(true);
      volumes(el, b);
      animate(slot, b);
      if (score.current && (i === 0 || score.current.paused)) {
        score.current.currentTime = starts[i] ?? 0;
        void score.current.play().catch(() => undefined);
      }
      await el.play().catch(() => undefined);
      // Load the next beat into the other player so the cut lands cleanly.
      const other = slots[1 - slot]!.current;
      void prepare(other, plan.edl[i + 1]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
    [plan, prepare, volumes, animate, stop, onSelect],
  );

  // The clock: watches the active player and cuts to the next beat at the trim's end.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const { beat: i, slot, playing: on } = state.current;
      const el = slots[slot]!.current;
      const b = plan.edl[i];
      if (on && el && b) {
        setClipTime(el.currentTime);
        if (el.currentTime >= b.trimEndSec - 0.03 || el.ended) {
          el.pause();
          if (i + 1 >= plan.edl.length) stop();
          else {
            state.current.slot = 1 - slot;
            void playFrom(i + 1);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, [plan, playFrom, stop]);

  useEffect(() => stop, [stop]);

  // Jump when a beat is picked in the list.
  useEffect(() => {
    if (selected === state.current.beat) return;
    stop();
    state.current.beat = selected;
    setBeat(selected);
    void prepare(slots[state.current.slot]!.current, plan.edl[selected]).then(() =>
      setClipTime(plan.edl[selected]?.trimStartSec ?? 0),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, [selected]);

  // Show the first beat's first frame.
  useEffect(() => {
    void prepare(slots[0]!.current, plan.edl[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, [plan]);

  const b = plan.edl[beat];
  const clip = b ? clips.get(b.sourceClipId) : undefined;
  const beatElapsed = b ? (clipTime - b.trimStartSec) / b.speedMultiplier : 0;
  const duration = b ? beatSeconds(b) : 0;
  const lines = b && clip ? linesInBeat(b, clip.hearing?.dialogue ?? []) : [];
  const line = lines.find((l) => clipTime >= l.start && clipTime < l.end) ?? null;

  const elapsedTotal = (starts[beat] ?? 0) + (playing ? Math.max(0, beatElapsed) : 0);

  return (
    <div className="space-y-3">
      <div
        className={`relative mx-auto overflow-hidden rounded-[3px] border border-hairline bg-black ${
          aspectRatio === "9:16" ? "aspect-[9/16] max-h-[70vh]" : "aspect-video w-full"
        }`}
      >
        <div className="absolute inset-0" style={{ filter: LUT_FILTERS[plan.colorLut] }}>
          {slots.map((ref, i) => (
            <div
              key={i}
              ref={wraps[i]}
              className="absolute inset-0 overflow-hidden"
              style={{ opacity: i === active && !b?.blackoutVoiceover ? 1 : 0 }}
            >
              <video ref={ref} playsInline preload="auto" className="h-full w-full object-cover" />
            </div>
          ))}
        </div>
        {b?.transitionIn === "flash_white" && playing && (
          <div
            key={`flash-${run}`}
            className="absolute inset-0 bg-white"
            style={{ animation: "beat-flash 0.18s ease-out both" }}
          />
        )}
        {b && playing && <DoodleOverlay kind={b.doodleOverlay} beatKey={`${run}`} />}
        {b?.blackoutVoiceover && (
          <div className="absolute inset-0 flex items-center justify-center bg-black px-8">
            <p className="max-w-[28ch] text-center font-mono text-[15px] leading-relaxed text-ink-primary">
              {line ? typed(line.text, clipTime - line.start, line.end - line.start) : ""}
              <span className="ml-0.5 inline-block w-[0.6ch] motion-safe:animate-pulse">▍</span>
            </p>
          </div>
        )}
        {b?.onScreenText && b.textStyle !== "none" && (
          <OnScreenText beat={b} elapsed={beatElapsed} duration={duration} />
        )}
        {!playing && (
          <button
            type="button"
            onClick={() => void playFrom(beat)}
            className="absolute inset-0 flex items-center justify-center bg-black/35"
            aria-label="Play the cut"
          >
            <span className="shutter h-12 px-6">▶ Play</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <button type="button" className="key" onClick={() => (playing ? stop() : void playFrom(beat))}>
          {playing ? "❚❚ Pause" : "▶ Play"}
        </button>
        <button
          type="button"
          className="key"
          onClick={() => {
            stop();
            state.current.slot = 0;
            void playFrom(0);
          }}
        >
          ⟲ From the top
        </button>
        <span className="ml-auto font-mono text-[11px] tracking-[0.1em] text-ink-muted">
          {elapsedTotal.toFixed(1)} / {total.toFixed(1)} s
        </span>
      </div>
      <div className="flex h-2 gap-px overflow-hidden rounded-[2px]" aria-hidden="true">
        {plan.edl.map((x, i) => (
          <div
            key={x.id}
            className={i === beat ? "bg-amber-tungsten" : i < beat ? "bg-amber-tungsten/40" : "bg-console-elevated"}
            style={{ flexGrow: beatSeconds(x) }}
          />
        ))}
      </div>
      {scoreItem && <audio ref={score} src={scoreItem.url} preload="auto" />}
      <p className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">
        ROUGH PREVIEW · PLAYS FROM YOUR DAILIES IN THIS BROWSER · J-CUTS AND THE FINAL GRADE COME WITH THE RENDER
      </p>
    </div>
  );
}

function OnScreenText({ beat, elapsed, duration }: { beat: SceneBeat; elapsed: number; duration: number }) {
  const text = beat.onScreenText ?? "";
  if (beat.textStyle === "hook_title")
    return (
      <p className="absolute inset-x-6 top-[38%] text-center font-serif text-[clamp(28px,6vw,54px)] leading-[1.02] text-ink-primary [text-shadow:0_2px_18px_rgba(0,0,0,0.7)]">
        {text}
      </p>
    );
  if (beat.textStyle === "timestamp_typewriter")
    return (
      <p className="absolute left-6 top-6 font-mono text-[14px] tracking-[0.2em] text-ink-primary [text-shadow:0_1px_8px_rgba(0,0,0,0.8)]">
        {typed(text, elapsed, Math.min(1.2, duration))}
      </p>
    );
  if (beat.textStyle === "impact_caption")
    return (
      <p className="absolute inset-x-6 bottom-[18%] text-center font-sans text-[clamp(22px,5vw,40px)] font-extrabold uppercase leading-none tracking-[0.02em] text-ink-primary [text-shadow:0_3px_0_rgba(0,0,0,0.6)]">
        {text}
      </p>
    );
  return (
    <p className="absolute inset-x-8 bottom-[10%] text-center font-sans text-[15px] italic leading-snug text-ink-primary/95 [text-shadow:0_1px_10px_rgba(0,0,0,0.9)]">
      {text}
    </p>
  );
}
