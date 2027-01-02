"use client";
/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */

import { useEffect, useRef, useState } from "react";
import { COLLAGE_SIZES, type CollageSize, type Geometry } from "@/lib/collage";
import { MAX_STRETCH, type CollageVariation, type Grade } from "@/lib/key-art";
import type { PoolFrame, ReleasePage, Round } from "@/lib/key-art-data";
import { collageFaces, collageStretch, loadPicture, paintCollage, paintPiece, pieceStyle, saveCanvas, type LoadedMark } from "@/lib/paint";
import { placeMark } from "@/lib/poster-layout";
import c from "../../cuts.module.css";
import { Earlier, Gone } from "./posters";
import type { Run } from "./release-view";
import s from "./release.module.css";

const SHAPE: Record<Geometry, { name: string; hint: string }> = {
  kinetic_shards: { name: "Kinetic shards", hint: "Interlocking wedges" },
  panoramic_wedge: { name: "Panoramic wedge", hint: "Eyes between two wide frames" },
  dutch_angle_split: { name: "Dutch angle", hint: "Tilted razor cuts" },
  center_diamond_focus: { name: "Centre diamond", hint: "Everything points to one frame" },
};
const SIZES = Object.keys(COLLAGE_SIZES) as CollageSize[];

/** The collage's frames in order, or null if any of them can't be used any more. */
const framesOf = (v: CollageVariation, byId: Map<string, PoolFrame>): PoolFrame[] | null => {
  const all = v.tiles.map((t) => byId.get(t.sourceAssetId));
  return all.every((f) => f !== undefined) ? (all as PoolFrame[]) : null;
};

export function Collages({
  page,
  byId,
  mark,
  off,
  run,
  onError,
}: {
  page: ReleasePage;
  byId: Map<string, PoolFrame>;
  mark: LoadedMark | null;
  off: boolean;
  run: Run;
  onError: (text: string) => void;
}) {
  const [size, setSize] = useState<CollageSize>("4_5_feed");
  const [latest, ...earlier] = page.collages;
  const strip = (r: Round<CollageVariation>) => (
    <ul key={r.id} className={s.strip}>
      {r.items.map((v) => (
        <Card key={v.collageId} round={r} v={v} size={size} {...{ byId, mark, off, run, onError }} />
      ))}
    </ul>
  );
  return (
    <>
      {latest && (
        <div className={s.tabs} role="group" aria-label="Size">
          {SIZES.map((z) => (
            <button key={z} aria-pressed={z === size} onClick={() => setSize(z)}>
              {COLLAGE_SIZES[z].label}
            </button>
          ))}
        </div>
      )}
      {latest && strip(latest)}
      {page.frames.length > 0 && (
        <div className={c.buttons}>
          <button className={latest ? c.ghost : c.primary} disabled={off} onClick={() => run({ action: "collages" })}>
            {latest ? "↻ Generate 4 more collages" : "Make 4 collages"}
          </button>
          <span className={s.hint}>Free. Every layout is new, and unused frames go first.</span>
        </div>
      )}
      {earlier.length > 0 && (
        <Earlier count={earlier.length * 4} what="collages">
          {earlier.map(strip)}
        </Earlier>
      )}
    </>
  );
}

function Card({
  round,
  v,
  size,
  byId,
  mark,
  off,
  run,
  onError,
}: {
  round: Round<CollageVariation>;
  v: CollageVariation;
  size: CollageSize;
  byId: Map<string, PoolFrame>;
  mark: LoadedMark | null;
  off: boolean;
  run: Run;
  onError: (text: string) => void;
}) {
  const [saving, setSaving] = useState<CollageSize | null>(null);
  const frames = framesOf(v, byId);
  const info = SHAPE[v.geometryArchetype];
  const { w, h } = COLLAGE_SIZES[size];
  const picked = round.picked === v.collageId;
  const spot = frames && mark ? placeMark(w, h, mark, collageFaces(v, frames, size)) : null;

  async function save(z: CollageSize) {
    if (!frames) return;
    setSaving(z);
    try {
      const placed = await Promise.all(frames.map(async (frame) => ({ frame, image: await loadPicture(frame.id, frame.url) })));
      const canvas = document.createElement("canvas");
      paintCollage(canvas, v, placed, z, mark);
      await saveCanvas(canvas, `collage-${v.collageId.replaceAll("_", "-")}_${z}.jpg`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Couldn't save the collage. Try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <li>
      <button
        className={s.card}
        aria-pressed={picked}
        aria-label={`Choose ${info.name}`}
        disabled={off || !frames}
        onClick={() => run({ action: "pick", round: round.id, item: picked ? null : v.collageId })}
      >
        {frames ? (
          <span className={s.collage} style={{ aspectRatio: `${w} / ${h}` }}>
            {v.tiles.map((t, i) => (
              <Piece key={t.tileIndex} clipPath={t.clipPathPolygonCss} frame={frames[i]} size={size} grade={v.unifiedLutGrade as Grade} onError={onError} />
            ))}
            {spot && mark && (
              <img
                src={mark.image.src}
                alt=""
                crossOrigin="anonymous"
                style={{
                  left: `${(spot.box.x / w) * 100}%`,
                  top: `${(spot.box.y / h) * 100}%`,
                  width: `${(spot.box.w / w) * 100}%`,
                  height: `${(spot.box.h / h) * 100}%`,
                  opacity: mark.opacity_pct / 100,
                }}
              />
            )}
          </span>
        ) : (
          <Gone ratio={`${w} / ${h}`} />
        )}
      </button>
      <b>{info.name}</b>
      <span>{info.hint}</span>
      {frames && collageStretch(v, frames, size) > MAX_STRETCH && <em>Small frames, will look soft</em>}
      {frames && (
        <span className={s.saves}>
          {SIZES.map((z) => (
            <button key={z} className={c.paperLink} disabled={!mark || saving !== null} onClick={() => save(z)}>
              {saving === z ? "Saving…" : `Download ${z === "4_5_feed" ? "4:5" : "9:16"}`}
            </button>
          ))}
        </span>
      )}
    </li>
  );
}

function Piece({
  clipPath,
  frame,
  size,
  grade,
  onError,
}: {
  clipPath: string;
  frame: PoolFrame;
  size: CollageSize;
  grade: Grade;
  onError: (text: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const fail = useRef(onError);
  useEffect(() => {
    fail.current = onError;
  });
  useEffect(() => {
    let live = true;
    loadPicture(frame.id, frame.url).then(
      (image) => {
        if (live && canvas.current) paintPiece(canvas.current, 520, clipPath, { frame, image }, size, grade);
      },
      (err: Error) => live && fail.current(err.message),
    );
    return () => {
      live = false;
    };
    // The frame's address changes on every refresh; the picture doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame.id, clipPath, size, grade]);
  return <canvas ref={canvas} style={pieceStyle(clipPath, frame, size)} />;
}
