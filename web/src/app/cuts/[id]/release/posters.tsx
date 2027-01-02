"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MAX_STRETCH, posterRecipe, tooSmall, POSTER_SIZES, TAG_MAX, TITLE_MAX, type FontPairing, type PosterArchetype, type PosterSize, type PosterVariation } from "@/lib/key-art";
import type { PoolFrame, ReleasePage, Round } from "@/lib/key-art-data";
import { loadPicture, paintPoster, saveCanvas, type Families, type LoadedMark } from "@/lib/paint";
import { SIZE_INFO } from "@/lib/poster-layout";
import { useSeriesFonts } from "../../../use-fonts";
import c from "../../cuts.module.css";
import type { Run } from "./release-view";
import s from "./release.module.css";

const DIRECTION: Record<PosterArchetype, { name: string; hint: string }> = {
  A_classic_editorial: { name: "Classic editorial", hint: "Warm close-up, serif title" },
  B_sky_negative_space: { name: "Open sky", hint: "Small title in clear space" },
  C_dramatic_split: { name: "Dramatic split", hint: "Oversized title on black" },
  D_minimalist_festival: { name: "Festival", hint: "Quiet title, thin rules, grain" },
};
const fileName = (title: string, size: string) =>
  `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "poster"}_${size}.jpg`;

export function Posters({
  page,
  byId,
  mark,
  off,
  run,
  faces,
  onError,
}: {
  page: ReleasePage;
  byId: Map<string, PoolFrame>;
  mark: LoadedMark | null;
  off: boolean;
  run: Run;
  faces: Record<FontPairing, string>;
  onError: (text: string) => void;
}) {
  const series = useSeriesFonts(page.fonts);
  const [seriesFont, setSeriesFont] = useState(false);
  const rounds = page.posters;
  const [latest, ...earlier] = rounds;
  const pickedIn = rounds.find((r) => r.picked);
  const picked = pickedIn?.items.find((p) => p.variationId === pickedIn.picked);
  const familiesOf = useMemo(
    () => (p: PosterVariation): Families => ({
      title: seriesFont && page.fonts.title ? series.title : faces[p.fontPairing],
      tag: page.fonts.companion && seriesFont ? series.companion : "var(--font-ui)",
    }),
    [seriesFont, page.fonts, series.title, series.companion, faces],
  );
  const draw = { byId, mark, familiesOf, onError };
  const choose = (round: Round<PosterVariation>, p: PosterVariation) =>
    run({ action: "pick", round: round.id, item: round.picked === p.variationId ? null : p.variationId });

  return (
    <>
      {latest && (
        <Words key={`${latest.items[0]?.titleText}|${latest.items[0]?.subtitleOrEpisodeTag}`} first={latest.items[0]} off={off} run={run}>
          {page.fonts.title && (
            <label className={s.inline}>
              Title font
              <select value={seriesFont ? "series" : "own"} onChange={(e) => setSeriesFont(e.target.value === "series")}>
                <option value="own">Each design&apos;s own</option>
                <option value="series">{page.fonts.title.family}, the series&apos; font</option>
              </select>
            </label>
          )}
          {seriesFont && series.failed.length > 0 && (
            <span className={s.hint} role="status">
              {series.failed.join(" and ")} couldn&apos;t be read, so the app&apos;s own font is showing.
            </span>
          )}
        </Words>
      )}
      {latest && <Strip round={latest} off={off} choose={choose} {...draw} />}
      {page.frames.length > 0 && (
        <div className={c.buttons}>
          <button className={latest ? c.ghost : c.primary} disabled={off} onClick={() => run({ action: "posters" })}>
            {latest ? "↻ Generate 4 more variations" : "Make 4 posters"}
          </button>
          <span className={s.hint}>Free. A frame or layout you&apos;ve seen never comes back.</span>
        </div>
      )}
      {picked && (
        <section className={s.section} aria-labelledby="sizes-h">
          <Sizes key={picked.variationId} poster={picked} {...draw} />
        </section>
      )}
      {earlier.length > 0 && (
        <Earlier count={earlier.length * 4} what="posters">
          {earlier.map((r) => (
            <Strip key={r.id} round={r} off={off} choose={choose} {...draw} />
          ))}
        </Earlier>
      )}
    </>
  );
}

/** Rounds before the newest, drawn only once they're opened. */
export function Earlier({ count, what, children }: { count: number; what: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={s.earlier} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {count} earlier {what}
      </summary>
      {open && children}
    </details>
  );
}

function Words({ first, off, run, children }: { first?: PosterVariation; off: boolean; run: Run; children: React.ReactNode }) {
  const [title, setTitle] = useState(first?.titleText ?? "");
  const [tag, setTag] = useState(first?.subtitleOrEpisodeTag ?? "");
  const same = title.trim() === first?.titleText && tag.trim() === first?.subtitleOrEpisodeTag;
  return (
    <form
      className={s.words}
      onSubmit={(e) => {
        e.preventDefault();
        void run({ action: "words", title, tag });
      }}
    >
      <label className={s.inline}>
        Title
        <input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className={s.inline}>
        Episode line
        <input value={tag} maxLength={TAG_MAX} onChange={(e) => setTag(e.target.value)} />
      </label>
      {!same && (
        <button className={c.ghost} disabled={off || !title.trim()}>
          Update posters
        </button>
      )}
      {children}
    </form>
  );
}

type Draw = {
  byId: Map<string, PoolFrame>;
  mark: LoadedMark | null;
  familiesOf: (p: PosterVariation) => Families;
  onError: (text: string) => void;
};

function Strip({
  round,
  off,
  choose,
  ...draw
}: { round: Round<PosterVariation>; off: boolean; choose: (r: Round<PosterVariation>, p: PosterVariation) => void } & Draw) {
  return (
    <ul className={s.strip}>
      {round.items.map((p) => {
        const info = DIRECTION[p.archetype];
        const frame = draw.byId.get(p.sourceAssetId);
        const ready = frame !== undefined;
        return (
          <li key={p.variationId}>
            <button
              className={s.card}
              aria-pressed={round.picked === p.variationId}
              aria-label={`Choose ${info.name}`}
              disabled={off || !ready}
              onClick={() => choose(round, p)}
            >
              {ready ? <Poster poster={p} size="9_16_episode" width={480} {...draw} /> : <Gone ratio="9 / 16" />}
            </button>
            <b>{info.name}</b>
            <span>{info.hint}</span>
            {frame && tooSmall(frame) && <em>Small frame, will look soft</em>}
          </li>
        );
      })}
    </ul>
  );
}

/** Shown in place of anything made from a frame that can't be used any more. */
export function Gone({ ratio }: { ratio: string }) {
  return (
    <span className={s.gone} style={{ aspectRatio: ratio }}>
      A frame here was removed or is now part of the ending, so this one can&apos;t be used.
    </span>
  );
}

/** The font a page's own CSS variable stands for: a canvas can't read variables. */
const plain = (family: string) =>
  family.replace(/var\((--[\w-]+)\)/g, (_, name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "sans-serif");

/** The typeface itself, without its stand-ins: those are the device's own fonts, and may not be there to load. */
const face = (family: string) => family.split(",")[0];

function Poster({
  poster,
  size,
  width,
  byId,
  mark,
  familiesOf,
  onError,
  onDrawn,
}: { poster: PosterVariation; size: PosterSize; width: number; onDrawn?: (found: ReturnType<typeof paintPoster>) => void } & Draw) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = byId.get(poster.sourceAssetId);
  const families = familiesOf(poster);
  const report = useRef(onDrawn);
  const fail = useRef(onError);
  useEffect(() => {
    report.current = onDrawn;
    fail.current = onError;
  });
  const key = JSON.stringify([poster, families]);
  useEffect(() => {
    if (!frame) return;
    let live = true;
    const recipe = posterRecipe(poster.archetype, Number(poster.variationId.split("-").at(-1)));
    const fonts = { title: plain(families.title), tag: plain(families.tag) };
    Promise.all([
      loadPicture(frame.id, frame.url),
      document.fonts.load(`40px ${face(fonts.title)}`, poster.titleText),
      document.fonts.load(`600 40px ${face(fonts.tag)}`, poster.subtitleOrEpisodeTag || "E"),
    ]).then(
      ([image]) => {
        if (!live || !canvas.current) return;
        const found = paintPoster(canvas.current, width, { poster, recipe, size, frame, image, families: fonts, mark });
        report.current?.(found);
      },
      () => live && fail.current("A poster's picture or font couldn't be loaded. Reload the page to try again."),
    );
    return () => {
      live = false;
    };
    // `key` stands for the poster and its fonts; the frame's address changes on every refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, frame?.id, size, width, mark]);
  const { w, h } = SIZE_INFO[size];
  return <canvas ref={canvas} data-size={size} className={s.canvas} style={{ aspectRatio: `${w} / ${h}` }} />;
}

/** The chosen poster at all five sizes, at full resolution, ready to save. */
function Sizes({ poster, ...draw }: { poster: PosterVariation } & Draw) {
  const box = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState<Partial<Record<PosterSize, ReturnType<typeof paintPoster>>>>({});
  const [saving, setSaving] = useState(false);
  const ready = Boolean(draw.mark) && POSTER_SIZES.every((z) => found[z]);

  async function save(sizes: readonly PosterSize[]) {
    setSaving(true);
    try {
      for (const size of sizes) {
        const canvas = box.current?.querySelector<HTMLCanvasElement>(`canvas[data-size="${size}"]`);
        if (canvas) await saveCanvas(canvas, fileName(poster.titleText, size));
        // Browsers drop downloads that start on top of each other.
        if (sizes.length > 1) await new Promise((r) => setTimeout(r, 400));
      }
    } catch (err) {
      draw.onError(err instanceof Error ? err.message : "Couldn't save the poster. Try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!draw.byId.has(poster.sourceAssetId)) return <Gone ratio="16 / 5" />;
  return (
    <>
      <div className={s.head}>
        <h2 id="sizes-h">{DIRECTION[poster.archetype].name}, all five sizes</h2>
        <button className={c.primary} disabled={!ready || saving} onClick={() => save(POSTER_SIZES)}>
          Download all 5
        </button>
      </div>
      <div ref={box} className={s.sizes}>
        {POSTER_SIZES.map((size) => {
          const info = SIZE_INFO[size];
          const tight = found[size] && !(found[size].words && found[size].mark);
          return (
            <figure key={size} style={{ flexGrow: info.w / info.h, flexBasis: `${(info.w / info.h) * 260}px` }}>
              <Poster poster={poster} size={size} width={info.w} onDrawn={(f) => setFound((all) => ({ ...all, [size]: f }))} {...draw} />
              <figcaption>
                <span>
                  {info.label}, {info.w} × {info.h}
                </span>
                <button className={c.paperLink} disabled={!ready || saving} onClick={() => save([size])}>
                  Download
                </button>
                {tight && <em>A face fills this one, so the {found[size]!.words ? "watermark" : "title"} touches it.</em>}
                {found[size] && found[size].stretch > MAX_STRETCH && (
                  <em>Will look soft: the frame is enlarged {found[size].stretch.toFixed(1)} times.</em>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </>
  );
}
