/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import type { Box } from "@/lib/watermarks";
import s from "./frame.module.css";

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const place = (b: Box) => ({ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) });

/**
 * A frame for previews: the picture, the safe area, the faces the worker found (dashed), and
 * optionally a logo drawn on top (Settings, before anything is made).
 */
export function Frame({
  src,
  ratio = 9 / 16,
  faces = [],
  showSafe = false,
  safe,
  logo,
  label,
  className,
}: {
  src?: string | null;
  ratio?: number;
  faces?: Box[];
  showSafe?: boolean;
  safe?: Box;
  logo?: { url: string; box: Box; opacity: number } | null;
  label?: string;
  className?: string;
}) {
  return (
    <div className={`${s.frame} ${className ?? ""}`} style={{ aspectRatio: String(ratio) }}>
      {src ? <img src={src} alt="" className={s.img} /> : <span className={s.blank} />}
      {label && <span className={s.pill}>{label}</span>}
      {showSafe && safe && (
        <span className={s.safe} style={place(safe)}>
          <span>safe area</span>
        </span>
      )}
      {faces.map((f, i) => (
        <span key={i} className={s.face} style={place(f)}>
          {i === 0 && <span>face</span>}
        </span>
      ))}
      {logo && <img src={logo.url} alt="" className={s.logo} style={{ ...place(logo.box), opacity: logo.opacity }} />}
    </div>
  );
}
