import s from "./library.module.css";

/** Line icons for a file with no thumbnail, drawn like the tab icons. */
const ICONS: Record<string, React.ReactNode> = {
  // A film frame with a play mark.
  episode: (
    <>
      <rect x="4" y="5.5" width="16" height="13" rx="1.5" />
      <path d="M10.5 9.5v5l4-2.5z" />
    </>
  ),
  // A photo: a frame with a hill and the sun.
  still: (
    <>
      <rect x="4" y="5.5" width="16" height="13" rx="1.5" />
      <path d="m4.5 16 4.5-4.5 3.5 3.5 2.5-2.5 4.5 4.5" />
      <circle cx="15.5" cy="9.5" r="1.3" />
    </>
  ),
  // A pair of eighth notes.
  song: (
    <>
      <path d="M9.5 17V6.5l9-2V15" />
      <circle cx="7.5" cy="17" r="2" />
      <circle cx="16.5" cy="15" r="2" />
    </>
  ),
  // A script page with a folded corner and lines of text.
  script: (
    <>
      <path d="M6.5 3.5h8l4 4v13h-12z" />
      <path d="M14.5 3.5v4h4M9 11h6.5M9 14h6.5M9 17h4" />
    </>
  ),
  // A diamond mark.
  logo: <path d="M12 3.5 20.5 12 12 20.5 3.5 12z M12 8.5 15.5 12 12 15.5 8.5 12z" />,
};

/** The line icon for a kind of file, or nothing for a kind without one. */
export function KindIcon({ kind, className }: { kind: string; className?: string }) {
  return ICONS[kind] ? (
    <svg viewBox="0 0 24 24" className={className ?? s.tileIcon} aria-hidden="true">
      {ICONS[kind]}
    </svg>
  ) : null;
}

/** A file's small picture in the Library: its thumbnail, or a line icon for its kind. */
export function Tile({ kind, url, big = false }: { kind: string; url?: string | null; big?: boolean }) {
  return (
    <span className={`${big ? s.tileBig : s.tile} ${s[`t_${kind}`] ?? ""}`} aria-hidden="true">
      {url ? (
        // Private, short-lived links to small JPEGs: Next's image optimiser isn't needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className={s.tileImg} />
      ) : (
        <KindIcon kind={kind} />
      )}
      {url && kind === "episode" && <span className={s.tilePlay}>▶</span>}
    </span>
  );
}
