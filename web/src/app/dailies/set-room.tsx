"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MODE_INFO } from "@/lib/cuts";
import type { CutChoice } from "@/lib/dailies-data";
import type { SetScreen } from "@/lib/director-data";
import { TROPE_LABEL } from "@/lib/free-music";
import type { VideoCutVariant } from "@/lib/locked-ending";
import { clock } from "../cuts/cut-ui";
import lib from "../library/library.module.css";
import s from "./dailies.module.css";
import { useVariantPlayer } from "./variant-player";

export const VERSION_NAME = {
  A_cold_open_hook: "Cold open",
  B_emotional_overlay_cut: "Emotional cut",
  C_cliffhanger_teaser: "Cliffhanger",
} as const;
const JOIN = {
  hard_cut: null,
  j_cut_audio_lead: "J-cut: its sound starts early",
  l_cut_audio_trail: "L-cut: the last line runs on",
  cut_on_action: "Cut on action",
} as const;
const OVERLAY = {
  electric_sparks: "sparks",
  drifting_leaves: "drifting leaves",
  tiny_hearts: "tiny hearts",
  anxious_scribbles: "scribbles",
} as const;
const ROLE = {
  act1_setup_bed: "Opening",
  act2_climax_drop: "Climax",
  sfx_riser: "Riser",
  ambient_room_tone: "Room tone",
} as const;

/** The Screening Room with one cut's A, B and C versions, played one at a time to compare. */
export function SetRoom({ screen, sets }: { screen: SetScreen | null; sets: CutChoice[] }) {
  const router = useRouter();
  const [slot, setSlot] = useState(0);
  const waiting = screen?.previews === "working";
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [waiting, router]);

  if (!screen)
    return (
      <p className={s.empty}>
        That set isn&apos;t here any more. <Link href="/dailies?tab=screening">Back to the Screening Room</Link>
      </p>
    );
  const variant = screen.set.videoVariants.find((v) => v.variantId.startsWith("ABC"[slot]))!;
  const problem = screen.problems[variant.variantId];
  return (
    <div className={s.room}>
      <div className={s.tools}>
        <div className={s.slots} role="group" aria-label="Version to play">
          {(["A", "B", "C"] as const).map((name, i) => {
            const v = screen.set.videoVariants.find((x) => x.variantId.startsWith(name))!;
            return (
              <button key={name} aria-pressed={i === slot} onClick={() => setSlot(i)}>
                <b>{name}</b> {VERSION_NAME[v.variantId]}
              </button>
            );
          })}
        </div>
        <label className={s.inline}>
          Versions of
          <select
            value={screen.cutId}
            onChange={(e) => router.replace(`/dailies?tab=screening${e.target.value ? `&set=${e.target.value}` : ""}`)}
          >
            {sets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            <option value="">Separate cuts</option>
          </select>
        </label>
      </div>
      {problem ? (
        <p className={lib.error} role="alert">
          This version can&apos;t be played: {problem} <Link href={`/cuts/${screen.cutId}/abc`}>Make a new set</Link>
        </p>
      ) : (
        <PlayingVersion key={`${screen.madeAt}:${variant.variantId}`} screen={screen} variant={variant} />
      )}
    </div>
  );
}

function PlayingVersion({ screen, variant }: { screen: SetScreen; variant: VideoCutVariant }) {
  const player = useVariantPlayer(variant, screen.media, screen.platform);
  const notes = screen.set.notes[variant.variantId] ?? [];
  const overlays = variant.clips.filter((c) => c.type === "shot" && c.overlay).length;
  return (
    <div className={s.playing}>
      <div className={s.player}>
        {player.screen}
        {player.transport}
      </div>
      <div className={s.side}>
        <h2 className={s.h2}>{variant.label}</h2>
        {player.soundMissing && (
          <p className={lib.error} role="alert">
            Some of this version&apos;s sound couldn&apos;t be loaded. Reload to try again.
          </p>
        )}
        {(screen.previews === "failed" || screen.previews === "none") && (
          <p className={lib.error}>The preview copy isn&apos;t ready. Open the cut to make it.</p>
        )}
        <dl className={s.cast}>
          <dt>Format</dt>
          <dd>{MODE_INFO[variant.format].label}</dd>
          <dt>Length</dt>
          <dd>{variant.totalDurationSec.toFixed(1)} s</dd>
          <dt>Style</dt>
          <dd>
            {screen.set.activeStylePreset.label}, {TROPE_LABEL[screen.set.detectedTrope].toLowerCase()}
          </dd>
          <dt>Music</dt>
          <dd>
            {variant.audioTracks.length
              ? variant.audioTracks.map((t) => (
                  <div key={t.trackId}>
                    {ROLE[t.role]}: {screen.songNames[t.fileId] ?? "a removed song"}
                  </div>
                ))
              : "None. The shots' own sound plays."}
          </dd>
          <dt>Ending</dt>
          <dd>Kept out</dd>
        </dl>
        {overlays > 0 && (
          <p className={lib.muted}>
            {overlays === 1 ? "The overlay below is" : "The overlays below are"} planned but not drawn in the preview yet.
          </p>
        )}
        {notes.length > 0 && (
          <ul className={s.change} aria-label="What the app changed">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <h3 className={s.sideHead}>Clips</h3>
        <ol className={s.clips}>
          {variant.clips.map((c, i) => {
            const facts =
              c.type === "shot"
                ? [
                    JOIN[c.transitionIn],
                    c.hasSpokenDialogue && "Dialogue",
                    c.overlay && `Planned overlay: ${OVERLAY[c.overlay.type]} at ${clock(c.overlay.startTimeSec)}`,
                  ].filter(Boolean)
                : [];
            return (
              <li key={c.clipId}>
                <button aria-current={i === player.index} onClick={() => player.seek(player.starts[i])}>
                  <time>{clock(player.starts[i])}</time>
                  <span>
                    {c.type === "shot"
                      ? `Shot ${c.sourceShotId.slice(2)}, ${c.shotScale.replaceAll("_", " ").replace("extreme eye closeup", "eyes")}`
                      : `Title: ${c.text}`}
                    {facts.length > 0 && <small>{facts.join(" · ")}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <Link href={`/cuts/${screen.cutId}/abc`} className={s.openCut}>
          Change the style or music
        </Link>
      </div>
    </div>
  );
}
