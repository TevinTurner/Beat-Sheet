"use client";

import { useState } from "react";
import { clipLabel, clock, type CutSettings, type DailiesItem } from "@/lib/dailies";
import type { DirectResult } from "@/lib/direct-client";
import { DOODLE_LABELS } from "@/lib/edl-schema";
import { beatSeconds, planSeconds } from "@/lib/plan-checks";
import { LUTS } from "@/lib/security";
import { CutPreview } from "./CutPreview";
import { PosterArtDirector } from "./PosterArtDirector";
import { SocialCopy } from "./SocialCopy";

const TABS = [
  { id: "cut", label: "THE CUT" },
  { id: "posters", label: "POSTERS" },
  { id: "social", label: "SOCIAL COPY" },
] as const;

/** 02 SCREENING: the director's cut, its posters and its social kit. */
export function ScreeningRoom({
  items,
  settings,
  result,
  seriesTitle,
  onReroll,
  onBack,
}: {
  items: DailiesItem[];
  settings: CutSettings;
  result: DirectResult;
  seriesTitle: string;
  onReroll: () => void;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("cut");
  const [selected, setSelected] = useState(0);
  const { plan } = result;
  const byId = new Map(items.map((i) => [i.id, i]));
  const lut = LUTS.find((l) => l.value === plan.colorLut)?.label ?? plan.colorLut;

  return (
    <section aria-labelledby="screening-title" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">
            02 SCREENING // {settings.cutFormat.toUpperCase()} · {settings.genre.toUpperCase()} · {settings.aspectRatio}
          </p>
          <h1 id="screening-title" className="mt-2 font-serif text-[34px] leading-none">
            {seriesTitle}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">
            THIS CUT ${result.costUsd.toFixed(2)} · MONTH ${result.monthUsd.toFixed(2)} OF ${result.capUsd}
          </span>
          <button type="button" className="key" onClick={onBack}>
            ← Dailies
          </button>
          <button type="button" className="shutter h-10 px-4" onClick={onReroll}>
            ↻ Re-roll cut
          </button>
        </div>
      </div>

      {result.warnings.length > 0 && (
        <div className="rounded-[3px] border border-tally-red/40 bg-tally-red/5 px-4 py-3">
          <p className="label text-tally-red">Director notes to check</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-ink-primary">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div role="tablist" aria-label="Screening" className="flex gap-2 border-b border-hairline">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 font-mono text-[11px] tracking-[0.14em] ${
              tab === t.id
                ? "border-amber-tungsten text-amber-tungsten"
                : "border-transparent text-ink-muted hover:text-ink-primary"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "cut" && (
        <div
          id="panel-cut"
          role="tabpanel"
          aria-labelledby="tab-cut"
          className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]"
        >
          <CutPreview
            plan={plan}
            items={items}
            aspectRatio={settings.aspectRatio}
            selected={selected}
            onSelect={setSelected}
          />
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] tracking-[0.1em] text-ink-muted">
              <span>
                {plan.edl.length} BEATS · {planSeconds(plan).toFixed(1)} S
              </span>
              <span>GRADE {lut.toUpperCase()}</span>
              <span>MUSIC DUCK {plan.musicDuckingDb} DB</span>
            </div>
            <ol className="divide-y divide-hairline rounded-[3px] border border-hairline bg-slate-matte">
              {plan.edl.map((b, i) => {
                const clip = byId.get(b.sourceClipId);
                const tags = [
                  b.speedMultiplier !== 1 && `${b.speedMultiplier}×${b.smoothSloMo ? " SMOOTH" : ""}`,
                  b.transitionIn !== "cut" && b.transitionIn.replace(/_/g, " "),
                  b.cameraMotion !== "static" && b.cameraMotion.replace(/_/g, " "),
                  b.blackoutVoiceover && "BLACKOUT VO",
                  b.audioOnlyJCutSec > 0 && `J-CUT ${b.audioOnlyJCutSec}s`,
                  b.doodleOverlay !== "none" && DOODLE_LABELS[b.doodleOverlay],
                ].filter(Boolean) as string[];
                return (
                  <li key={b.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(i)}
                      aria-current={selected === i}
                      className={`grid w-full grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-4 py-3 text-left transition-colors ${
                        selected === i ? "bg-amber-tungsten/[0.06]" : "hover:bg-console-elevated"
                      }`}
                    >
                      <span className="font-mono text-[11px] tracking-[0.12em] text-amber-tungsten">{b.roleLabel}</span>
                      <span className="font-mono text-[11px] text-ink-muted">{beatSeconds(b).toFixed(1)} s</span>
                      <span className="col-span-2 font-mono text-[11px] text-ink-muted">
                        {clip ? clipLabel(clip, items) : "MISSING CLIP"} · {clock(b.trimStartSec)}.
                        {String(Math.round((b.trimStartSec % 1) * 10))} → {clock(b.trimEndSec)}.
                        {String(Math.round((b.trimEndSec % 1) * 10))}
                      </span>
                      {b.onScreenText && (
                        <span className="col-span-2 text-[13px] text-ink-primary">“{b.onScreenText}”</span>
                      )}
                      {tags.length > 0 && (
                        <span className="col-span-2 flex flex-wrap gap-1.5">
                          {tags.map((t) => (
                            <span
                              key={t}
                              className="rounded-[2px] border border-hairline px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-muted"
                            >
                              {t}
                            </span>
                          ))}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
      {tab === "posters" && (
        <div id="panel-posters" role="tabpanel" aria-labelledby="tab-posters">
          <PosterArtDirector plan={plan.posterPlan} items={items} />
        </div>
      )}
      {tab === "social" && (
        <div id="panel-social" role="tabpanel" aria-labelledby="tab-social">
          <SocialCopy kit={plan.seoCopy} />
        </div>
      )}
    </section>
  );
}
