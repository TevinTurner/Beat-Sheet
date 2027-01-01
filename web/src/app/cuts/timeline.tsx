"use client";

import { useEffect, useRef, useState } from "react";
import { dropIndex } from "@/lib/cut-edit";
import { itemSeconds, textWindow, type CutFile } from "@/lib/cuts";
import { clock } from "./cut-ui";
import { waveSlice } from "./use-waveform";
import e from "./editor.module.css";

/** What's picked on the timeline: an item of the cut by index, or the song. */
export type Pick = number | "song";

/** Ruler steps to choose from, in seconds: the smallest that keeps labels apart is used. */
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60];
const LABEL_GAP = 64;
export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;

/**
 * The timeline under the preview, as in a video editor: a ruler in seconds with the song's beats, a
 * text track, the video track (one block per shot or black card) and the song with its waveform. The
 * playhead follows playback; click or drag the ruler (or the playhead) to move it. Zoom 1 fits the
 * whole cut in the window.
 */
export function Timeline({
  cut,
  span,
  labels,
  picked,
  onPick,
  t,
  playing,
  onSeek,
  grid,
  peaks,
  songLabel,
  hasSong,
  zoom,
  onZoom,
  locked,
  onNow,
  onMove,
  onTrim,
  onSplit,
  onDelete,
  onDuplicate,
  canSplit,
}: {
  /** Drops item `from` at index `to`. */
  onMove: (from: number, to: number) => void;
  /** Sets item `at` to `length` seconds by dragging one edge; the other edge stays where it is. */
  onTrim: (at: number, edge: "in" | "out", length: number) => void;
  onSplit: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  /** Whether the playhead is far enough inside an item to split it there. */
  canSplit: boolean;
  cut: CutFile;
  /** Seconds the timeline shows: the cut's length, or the usual least length for its kind. */
  span: number;
  /** A short label for each item. */
  labels: string[];
  picked: Pick;
  onPick: (p: Pick) => void;
  t: number;
  playing: boolean;
  onSeek: (t: number) => void;
  /** Beat times from the cut's start; every fourth is a downbeat. */
  grid: number[];
  peaks: Float32Array | null;
  songLabel: string;
  hasSong: boolean;
  zoom: number;
  onZoom: (z: number) => void;
  locked: boolean;
  onNow: number | undefined;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const dragging = useRef(false);
  /** An item being dragged: moved (kind "move") or trimmed by one edge, `dx` pixels so far. */
  const [drag, setDrag] = useState<{
    kind: "move" | "in" | "out";
    i: number;
    x0: number;
    dx: number;
    live: boolean;
  } | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const pad = 16;
  const px = (Math.max(200, width - pad * 2) / Math.max(span, 1)) * zoom;
  const inner = span * px + pad * 2;
  const x = (sec: number) => pad + sec * px;
  const starts = cut.items.map((_, i) => cut.items.slice(0, i).reduce((sum, it) => sum + itemSeconds(it), 0));
  const stepSec = STEPS.find((st) => st * px >= LABEL_GAP) ?? 60;
  const ticks = Array.from({ length: Math.floor(span / stepSec) + 1 }, (_, i) => i * stepSec);
  const beats = grid.filter((g) => g <= span + 0.001);
  const waveBars = Math.max(24, Math.min(1200, Math.floor((span * px) / 3)));
  const wave = hasSong && peaks ? waveSlice(peaks, 0, span, waveBars) : null;

  // While playing, keep the playhead in view.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const at = x(t);
    if (at < el.scrollLeft + 40 || at > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = at - el.clientWidth / 3;
  });

  function timeAt(clientX: number): number {
    const el = scroller.current;
    if (!el) return 0;
    const box = el.getBoundingClientRect();
    return Math.min(span, Math.max(0, (clientX - box.left + el.scrollLeft - pad) / px));
  }
  /** A trimmed item's length, with its moving edge pulled onto a beat when it's within 8 px of one. */
  const trimmedLength = (i: number, kind: "in" | "out", dx: number): number => {
    const length = itemSeconds(cut.items[i]);
    const raw = Math.max(0.2, kind === "out" ? length + dx / px : length - dx / px);
    const end = starts[i] + raw;
    const near = grid.reduce((best, g) => (Math.abs(g - end) < Math.abs(best - end) ? g : best), Infinity);
    return Number.isFinite(near) && Math.abs(near - end) * px < 8 && near - starts[i] >= 0.2 ? near - starts[i] : raw;
  };
  const itemDown = (ev: React.PointerEvent, i: number, kind: "move" | "in" | "out") => {
    if (locked || ev.button !== 0) return;
    ev.stopPropagation();
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
    setDrag({ kind, i, x0: ev.clientX, dx: 0, live: kind !== "move" });
  };
  const itemMove = (ev: React.PointerEvent) => {
    if (!drag) return;
    const dx = ev.clientX - drag.x0;
    setDrag({ ...drag, dx, live: drag.live || Math.abs(dx) > 4 });
  };
  const itemUp = () => {
    if (!drag) return;
    const { kind, i, dx, live } = drag;
    setDrag(null);
    if (!live) return onPick(i);
    if (kind === "move") {
      const to = dropIndex(cut, i, starts[i] + itemSeconds(cut.items[i]) / 2 + dx / px);
      if (to !== i) onMove(i, to);
      else onPick(i);
    } else onTrim(i, kind, trimmedLength(i, kind, dx));
  };
  const dropAt =
    drag?.kind === "move" && drag.live
      ? dropIndex(cut, drag.i, starts[drag.i] + itemSeconds(cut.items[drag.i]) / 2 + drag.dx / px)
      : null;

  const startDrag = (ev: React.PointerEvent) => {
    dragging.current = true;
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
    onSeek(timeAt(ev.clientX));
  };
  const moveDrag = (ev: React.PointerEvent) => {
    if (dragging.current) onSeek(timeAt(ev.clientX));
  };
  const endDrag = () => {
    dragging.current = false;
  };

  return (
    <section className={e.timeline} aria-label="Timeline">
      <div className={e.timelineBar}>
        <button
          className={e.textButton}
          disabled={locked || !canSplit}
          onClick={onSplit}
          title="Split at the playhead (S)"
        >
          Split
        </button>
        <button
          className={e.textButton}
          disabled={locked || picked === "song" || cut.items.length < 2}
          onClick={onDelete}
          title="Delete the picked item (Delete)"
        >
          Delete
        </button>
        <button
          className={e.textButton}
          disabled={locked || picked === "song"}
          onClick={onDuplicate}
          title="Duplicate the picked item (⌘D or Ctrl+D)"
        >
          Duplicate
        </button>
        <span className={e.divider} aria-hidden="true" />
        {hasSong ? (
          <span className={e.snapOn} title="Every cut and every trim lands on a beat of the song">
            Snap to beat: on
          </span>
        ) : (
          <span className={e.snapOff}>No song, so no beats to snap to</span>
        )}
        <span className={e.spacer} />
        <label className={e.zoom}>
          Zoom
          <button
            className={e.iconButton}
            aria-label="Zoom out"
            disabled={zoom <= ZOOM_MIN}
            onClick={() => onZoom(Math.max(ZOOM_MIN, zoom / 1.5))}
          >
            −
          </button>
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={0.1}
            value={zoom}
            aria-valuetext={zoom <= ZOOM_MIN + 0.01 ? "The whole cut" : `${zoom.toFixed(1)} times`}
            onChange={(ev) => onZoom(Number(ev.target.value))}
          />
          <button
            className={e.iconButton}
            aria-label="Zoom in"
            disabled={zoom >= ZOOM_MAX}
            onClick={() => onZoom(Math.min(ZOOM_MAX, zoom * 1.5))}
          >
            +
          </button>
        </label>
        <button className={e.textButton} disabled={zoom <= ZOOM_MIN} onClick={() => onZoom(ZOOM_MIN)}>
          Fit
        </button>
      </div>
      <div className={e.tracks}>
        <div className={e.trackNames} aria-hidden="true">
          <span className={e.nameRuler} />
          <span className={e.nameText}>Text</span>
          <span className={e.nameVideo}>Video</span>
          <span className={e.nameSong}>Song</span>
        </div>
        <div className={e.scroller} ref={scroller}>
          <div className={e.inner} style={{ width: `${inner}px` }}>
            <div
              className={e.ruler}
              onPointerDown={startDrag}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              role="slider"
              tabIndex={0}
              aria-label="Playhead"
              aria-valuemin={0}
              aria-valuemax={Math.round(span * 100) / 100}
              aria-valuenow={Math.round(t * 100) / 100}
              aria-valuetext={clock(t)}
              onKeyDown={(ev) => {
                if (ev.key === "ArrowLeft") onSeek(Math.max(0, t - (ev.shiftKey ? 1 : 0.1)));
                else if (ev.key === "ArrowRight") onSeek(Math.min(span, t + (ev.shiftKey ? 1 : 0.1)));
                else if (ev.key === "Home") onSeek(0);
                else return;
                ev.preventDefault();
              }}
            >
              {ticks.map((sec) => (
                <span key={sec} className={e.tick} style={{ left: `${x(sec)}px` }}>
                  {clock(sec)}
                </span>
              ))}
              {beats.map((g, i) => (
                <span
                  key={`b${i}`}
                  className={i % 4 === 0 ? e.rulerDownbeat : e.rulerBeat}
                  style={{ left: `${x(g)}px` }}
                />
              ))}
            </div>

            <div className={e.textTrack}>
              {cut.items.map((it, i) => {
                let from: number | null = null;
                let to = 0;
                let words = "";
                if (it.type === "shot") {
                  const w = textWindow(it);
                  if (w) [from, to, words] = [starts[i] + w.from, starts[i] + w.to, it.text!.text];
                } else if (it.text?.trim()) [from, to, words] = [starts[i], starts[i] + it.length, it.text];
                if (from === null) return null;
                return (
                  <button
                    key={i}
                    className={`${e.textClip} ${picked === i ? e.picked : ""}`}
                    style={{ left: `${x(from)}px`, width: `${Math.max(8, (to - from) * px - 2)}px` }}
                    onClick={() => onPick(i)}
                    disabled={locked}
                    title={words}
                  >
                    <span aria-hidden="true">T</span> {words}
                  </button>
                );
              })}
            </div>

            <ol className={e.videoTrack} aria-label="Shots in the cut">
              {cut.items.map((it, i) => {
                const dragged = drag && drag.i === i && drag.live ? drag : null;
                const secs =
                  dragged && dragged.kind !== "move" ? trimmedLength(i, dragged.kind, dragged.dx) : itemSeconds(it);
                const left = x(starts[i]) + (dragged?.kind === "move" ? dragged.dx : 0);
                return (
                  <li
                    key={i}
                    className={dragged ? e.dragging : undefined}
                    style={{ left: `${left}px`, width: `${Math.max(6, secs * px - 2)}px` }}
                  >
                    <button
                      className={`${e.clip} ${it.type === "card" ? e.card : ""} ${picked === i ? e.picked : ""} ${
                        i === onNow ? e.clipOn : ""
                      }`}
                      aria-pressed={picked === i}
                      disabled={locked}
                      onPointerDown={(ev) => itemDown(ev, i, "move")}
                      onPointerMove={itemMove}
                      onPointerUp={itemUp}
                      onPointerCancel={() => setDrag(null)}
                      onClick={(ev) => {
                        if (ev.detail === 0) onPick(i); // the keyboard's Enter or Space
                      }}
                      title={labels[i]}
                    >
                      <span className={e.clipNum}>{i + 1}</span>
                      <span className={e.clipLabel}>{labels[i]}</span>
                      <span className={e.clipLen}>{secs.toFixed(1)} s</span>
                    </button>
                    {picked === i && !locked && (
                      <>
                        {it.type === "shot" && (
                          <span
                            className={`${e.handle} ${e.handleIn}`}
                            aria-hidden="true"
                            onPointerDown={(ev) => itemDown(ev, i, "in")}
                            onPointerMove={itemMove}
                            onPointerUp={itemUp}
                            onPointerCancel={() => setDrag(null)}
                          />
                        )}
                        <span
                          className={`${e.handle} ${e.handleOut}`}
                          aria-hidden="true"
                          onPointerDown={(ev) => itemDown(ev, i, "out")}
                          onPointerMove={itemMove}
                          onPointerUp={itemUp}
                          onPointerCancel={() => setDrag(null)}
                        />
                      </>
                    )}
                  </li>
                );
              })}
              {dropAt !== null && drag && (
                <span
                  className={e.dropLine}
                  aria-hidden="true"
                  style={{
                    left: `${x(dropAt > drag.i ? starts[dropAt] + itemSeconds(cut.items[dropAt]) : starts[dropAt])}px`,
                  }}
                />
              )}
            </ol>

            <button
              className={`${e.songTrack} ${hasSong ? "" : e.songEmpty} ${picked === "song" ? e.picked : ""}`}
              style={{ left: `${pad}px`, width: `${span * px}px` }}
              onClick={() => onPick("song")}
              disabled={locked}
              aria-pressed={picked === "song"}
              aria-label={`Song: ${songLabel}`}
            >
              {wave && (
                <span className={e.wave} aria-hidden="true">
                  {wave.map((h, i) => (
                    <span key={i} style={{ height: `${Math.max(4, h * 100)}%` }} />
                  ))}
                </span>
              )}
              {beats.map((g, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className={i % 4 === 0 ? e.songDownbeat : e.songBeat}
                  style={{ left: `${g * px}px` }}
                />
              ))}
              <span className={e.songLabel}>{songLabel}</span>
            </button>

            <span className={e.playhead} style={{ left: `${x(Math.min(t, span))}px` }} aria-hidden="true">
              <span
                className={e.playheadGrip}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
