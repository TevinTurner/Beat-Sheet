/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import type { Box } from "@/lib/watermarks";
import s from "./frame.module.css";

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const place = (b: Box) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) });

/**
 * A frame for previews: the picture, the safe area, the faces the worker found (dashed boxes on a
 * still, a soft shaded area on an episode, since its faces come from frames across its length), and
 * optionally the logo drawn on top.
 */
export function Frame({
  src,
  ratio = 9 / 16,
  faces = [],
  busy = [],
  showSafe = false,
  safe,
  logo,
  label,
  className,
  onSize,
}: {
  src?: string | null;
  ratio?: number;
  faces?: Box[];
  /** For episodes: where people appear across the whole episode, each with its share of the frames. */
  busy?: { box: Box; weight: number }[];
  showSafe?: boolean;
  safe?: Box;
  logo?: { url: string; box: Box; opacity: number } | null;
  label?: string;
  className?: string;
  /** Called with the picture's own width and height once it loads. */
  onSize?: (width: number, height: number) => void;
}) {
  return (
    <div className={`${s.frame} ${className ?? ""}`} style={{ aspectRatio: String(ratio) }}>
      {src ? (
        <img
          src={src}
          alt=""
          className={s.img}
          // A picture can finish loading before the page is ready to hear about it, so check on mount too.
          ref={(img) => {
            if (img?.complete && img.naturalWidth) onSize?.(img.naturalWidth, img.naturalHeight);
          }}
          onLoad={(e) => onSize?.(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
        />
      ) : (
        <span className={s.blank} />
      )}
      {label && <span className={s.pill}>{label}</span>}
      {showSafe && safe && (
        <span className={s.safe} style={place(safe)}>
          <span>safe area</span>
        </span>
      )}
      {busy.length > 0 && (
        <span className={s.busy} aria-hidden="true">
          {busy.map(({ box, weight }, i) => (
            <i key={i} style={{ ...place(box), opacity: Math.min(0.6, Math.max(0.08, weight * 8)) }} />
          ))}
        </span>
      )}
      {busy.length > 0 && <span className={s.busyLabel}>Shaded: where people appear most in the episode</span>}
      {faces.map((f, i) => (
        <span key={i} className={s.face} style={place(f)}>
          {i === 0 && <span>face</span>}
        </span>
      ))}
      {logo && <img src={logo.url} alt="" className={s.logo} style={{ ...place(logo.box), opacity: logo.opacity }} />}
    </div>
  );
}
