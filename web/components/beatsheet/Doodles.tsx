import type { Doodle } from "@/lib/edl-schema";

/**
 * Hand-drawn overlays for tender and charged beats: simple original line drawings in a loose
 * sketchbook hand, animated with CSS (and still when the viewer prefers reduced motion).
 */
export function DoodleOverlay({ kind, beatKey }: { kind: Doodle; beatKey: string }) {
  if (kind === "none") return null;
  return (
    <svg
      key={beatKey}
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      fill="none"
      stroke="#F4F1EA"
      strokeWidth="0.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === "heartstopper_leaves" && <Leaves />}
      {kind === "electric_sparks" && <Sparks />}
      {kind === "floating_hearts" && <Hearts />}
      {kind === "comic_split_panel" && <SplitPanel />}
      {kind === "tension_scribbles" && <Scribbles />}
    </svg>
  );
}

const LEAVES = [
  { x: 12, d: 0, s: 1, r: -20 },
  { x: 30, d: 1.2, s: 0.8, r: 15 },
  { x: 55, d: 0.5, s: 1.1, r: -5 },
  { x: 74, d: 1.8, s: 0.9, r: 30 },
  { x: 88, d: 0.9, s: 0.7, r: -35 },
];

function Leaves() {
  return (
    <g>
      {LEAVES.map((l, i) => (
        <g key={i} className="doodle-fall" style={{ animationDelay: `${l.d}s`, transformOrigin: `${l.x}px 0px` }}>
          <g transform={`translate(${l.x} 8) rotate(${l.r}) scale(${l.s})`}>
            {/* A simple pointed leaf with a centre vein. */}
            <path d="M0 -4 C 3 -2, 3 2, 0 5 C -3 2, -3 -2, 0 -4 Z" fill="rgba(244,241,234,0.12)" />
            <path d="M0 -3.5 L0 6" />
          </g>
        </g>
      ))}
    </g>
  );
}

function Sparks() {
  const spots = [
    [22, 30],
    [78, 26],
    [50, 18],
    [30, 70],
    [72, 66],
  ];
  return (
    <g stroke="#F2C27B" strokeWidth="0.8">
      {spots.map(([x, y], i) => (
        <g key={i} className="doodle-flicker" style={{ animationDelay: `${i * 0.23}s` }}>
          <path d={`M${x} ${y! - 4} L${x! - 1.2} ${y! - 0.6} L${x! + 1} ${y! - 0.2} L${x! - 0.4} ${y! + 4}`} />
          <path d={`M${x! - 4} ${y} L${x! - 2.4} ${y}`} />
          <path d={`M${x! + 2.4} ${y} L${x! + 4} ${y}`} />
        </g>
      ))}
    </g>
  );
}

function Hearts() {
  const hearts = [
    { x: 18, d: 0, s: 1 },
    { x: 40, d: 0.9, s: 0.7 },
    { x: 64, d: 0.4, s: 1.2 },
    { x: 84, d: 1.5, s: 0.8 },
  ];
  return (
    <g stroke="#F6B3C0">
      {hearts.map((h, i) => (
        <g key={i} className="doodle-rise" style={{ animationDelay: `${h.d}s` }}>
          <path
            transform={`translate(${h.x} 88) scale(${h.s})`}
            d="M0 3 C -4 0, -4 -3.5, -1.6 -3.5 C -0.6 -3.5, 0 -2.6, 0 -2 C 0 -2.6, 0.6 -3.5, 1.6 -3.5 C 4 -3.5, 4 0, 0 3 Z"
            fill="rgba(246,179,192,0.15)"
          />
        </g>
      ))}
    </g>
  );
}

function SplitPanel() {
  return (
    <g className="doodle-draw" strokeWidth="0.9">
      <path d="M58 -2 L42 102" />
      <path d="M59.5 -2 L43.5 102" strokeOpacity="0.45" />
    </g>
  );
}

function Scribbles() {
  return (
    <g className="doodle-draw" stroke="#F4F1EA" strokeWidth="0.6">
      <path d="M8 14 c 3 -3, 5 3, 8 0 s 5 3, 8 0 s 5 3, 8 0" />
      <path d="M70 84 c 3 -3, 5 3, 8 0 s 5 3, 8 0" />
      <path d="M84 12 l 4 4 m 0 -4 l -4 4" />
      <path d="M12 82 q 4 -6, 8 0 t 8 0" />
    </g>
  );
}
