"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MODE_INFO, PLATFORM_LABEL } from "@/lib/cuts";
import type { CutChoice, Screen } from "@/lib/dailies-data";
import { useCutPlayer } from "../cuts/player";
import lib from "../library/library.module.css";
import s from "./dailies.module.css";

const SLOTS = ["A", "B", "C"];

/** The Screening Room: up to three finished cuts under A, B and C, played one at a time to compare. */
export function ScreeningRoom({
  choices,
  screens,
  sets,
  failed,
}: {
  choices: CutChoice[];
  screens: (Screen | null)[];
  /** Cuts with an A, B and C set to watch instead. */
  sets: CutChoice[];
  failed: boolean;
}) {
  const router = useRouter();
  const [slot, setSlot] = useState(0);
  const screen = screens[slot];
  const waiting = screens.some((x) => x?.previews === "working");

  // Preview copies being made show up on their own.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [waiting, router]);

  function choose(id: string) {
    const ids = screens.map((x, i) => (i === slot ? id : (x?.id ?? "")));
    router.replace(`/dailies?tab=screening&cuts=${ids.join(",")}`, { scroll: false });
  }

  if (failed)
    return (
      <p className={lib.error} role="alert">
        Couldn&apos;t load your cuts. Reload the page to try again.
      </p>
    );
  if (!choices.length)
    return (
      <p className={s.empty}>
        No cuts to compare yet. Make a first cut from an episode in the <Link href="/library">Library</Link>, then
        another in a different format, and play them here side by side.
      </p>
    );

  return (
    <div className={s.room}>
      <div className={s.tools}>
        <div className={s.slots} role="group" aria-label="Cut to play">
          {SLOTS.map((name, i) => (
            <button key={name} aria-pressed={i === slot} onClick={() => setSlot(i)}>
              <b>{name}</b> {screens[i]?.title ?? "Empty"}
            </button>
          ))}
        </div>
        <label className={s.inline}>
          Cut in {SLOTS[slot]}
          <select value={screen?.id ?? ""} onChange={(e) => choose(e.target.value)}>
            <option value="">None</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id} disabled={screens.some((x, i) => i !== slot && x?.id === c.id)}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {sets.length > 0 && (
          <label className={s.inline}>
            Or the versions of
            <select value="" onChange={(e) => router.push(`/dailies?tab=screening&set=${e.target.value}`)}>
              <option value="">Choose a cut</option>
              {sets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {screen ? (
        <Playing key={`${slot}:${screen.id}:${screen.version}`} screen={screen} />
      ) : (
        <p className={s.empty}>Nothing in {SLOTS[slot]} yet. Choose a cut above.</p>
      )}
    </div>
  );
}

function Playing({ screen }: { screen: Screen }) {
  const player = useCutPlayer(screen.cut, screen.media, screen.platform);
  const mode = MODE_INFO[screen.mode];
  const inRange = screen.seconds >= mode.min && screen.seconds <= mode.max;
  return (
    <div className={s.playing}>
      <div className={s.player}>
        {player.screen}
        {player.transport}
      </div>
      <div className={s.side}>
        <h2 className={s.h2}>{screen.title}</h2>
        <dl className={s.cast}>
          <dt>Format</dt>
          <dd>{mode.label}</dd>
          <dt>Length</dt>
          <dd>
            {screen.seconds.toFixed(1)} s{!inRange && ` (aims for ${mode.min} to ${mode.max} s)`}
          </dd>
          <dt>Shots</dt>
          <dd>{screen.cut.items.filter((it) => it.type === "shot").length}</dd>
          <dt>Going to</dt>
          <dd>{PLATFORM_LABEL[screen.platform]}</dd>
          <dt>Version</dt>
          <dd>{screen.version}</dd>
          <dt>Ending</dt>
          <dd>
            {screen.ending === null
              ? "Couldn't be checked. Reload to try again."
              : screen.ending.length
                ? screen.ending.join(" ")
                : "Kept out"}
          </dd>
        </dl>
        {(screen.previews === "failed" || screen.previews === "none") && (
          <p className={lib.error}>This cut&apos;s preview copy isn&apos;t ready. Open the cut to make it.</p>
        )}
        <Link href={`/cuts/${screen.id}`} className={s.openCut}>
          Open in the editor
        </Link>
      </div>
    </div>
  );
}
