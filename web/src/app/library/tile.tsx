import s from "./library.module.css";

/** A file's small picture in the Library: its thumbnail, or a plain glyph for its kind. */
export function Tile({ kind, url, big = false }: { kind: string; url?: string | null; big?: boolean }) {
  const glyph = kind === "episode" ? "▶" : kind === "song" ? "♪" : kind === "script" ? "¶" : kind === "logo" ? "◆" : "";
  return (
    <span className={`${big ? s.tileBig : s.tile} ${s[`t_${kind}`] ?? ""}`} aria-hidden="true">
      {url ? (
        // Private, short-lived links to small JPEGs: Next's image optimiser isn't needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className={s.tileImg} />
      ) : (
        glyph
      )}
      {url && kind === "episode" && <span className={s.tilePlay}>▶</span>}
    </span>
  );
}
