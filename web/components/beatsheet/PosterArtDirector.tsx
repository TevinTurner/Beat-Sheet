"use client";

import { useEffect, useRef, useState } from "react";
import type { DailiesItem } from "@/lib/dailies";
import { clock } from "@/lib/dailies";
import type { PosterPlan } from "@/lib/edl-schema";
import { grabFrame } from "@/lib/frames";
import { POSTER_VARIANTS, THEMES, renderPoster, type PosterVariant } from "@/lib/posters";

/** The five posters, drawn from the director's key frame in this browser. Free: no image model. */
export function PosterArtDirector({ plan, items }: { plan: PosterPlan; items: DailiesItem[] }) {
  const clip = items.find((i) => i.id === plan.keyFrameClipId);
  const stampItem = items.find((i) => i.kind === "image");
  const [frame, setFrame] = useState<HTMLCanvasElement | null>(null);
  const [stamp, setStamp] = useState<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    setReady(false);
    void (async () => {
      await document.fonts.ready;
      const f = clip ? await grabFrame(clip.url, plan.keyFrameTimestampSec) : null;
      let s: HTMLImageElement | null = null;
      if (stampItem) {
        s = new Image();
        s.src = stampItem.url;
        await s.decode().catch(() => (s = null));
      }
      if (!live) return;
      setFrame(f);
      setStamp(s);
      setReady(true);
    })();
    return () => {
      live = false;
    };
  }, [clip, stampItem, plan.keyFrameTimestampSec]);

  const theme = THEMES[plan.themePreset];
  return (
    <div className="space-y-5">
      <dl className="grid gap-3 rounded-[3px] border border-hairline bg-console-elevated p-4 sm:grid-cols-4">
        {[
          ["THEME", theme.name],
          ["KEY FRAME", clip ? `${clip.name} · ${clock(plan.keyFrameTimestampSec)}` : "Clip missing"],
          ["TAGLINE", plan.tagline],
          ["BADGE", plan.episodeBadge || "None"],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="label">{k}</dt>
            <dd className="mt-1 text-[13px] text-ink-primary">{v}</dd>
          </div>
        ))}
      </dl>
      {!ready ? (
        <p className="font-mono text-[11px] tracking-[0.14em] text-ink-muted">DEVELOPING THE KEY FRAME…</p>
      ) : !frame ? (
        <p className="text-[14px] text-tally-red">
          The key frame couldn&apos;t be read from the clip. Re-roll to pick another.
        </p>
      ) : (
        <ul className="grid items-start gap-5 sm:grid-cols-2 xl:grid-cols-5">
          {POSTER_VARIANTS.map((v) => (
            <Poster key={v.id} variant={v} frame={frame} plan={plan} stamp={stamp} series={plan.seriesTitle} />
          ))}
        </ul>
      )}
      <p className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">
        DRAWN IN YOUR BROWSER FROM THE CLIP · NO IMAGE MODEL, NO CREDITS · NO CAST OR BILLING BLOCK
      </p>
    </div>
  );
}

function Poster({
  variant,
  frame,
  plan,
  stamp,
  series,
}: {
  variant: PosterVariant;
  frame: HTMLCanvasElement;
  plan: PosterPlan;
  stamp: HTMLImageElement | null;
  series: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) renderPoster(canvas.current, frame, plan, variant, stamp);
  }, [frame, plan, variant, stamp]);

  function download() {
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${slug(series)}-${variant.id}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
    }, "image/png");
  }

  return (
    <li className="flex flex-col gap-2">
      <canvas
        ref={canvas}
        className="w-full rounded-[2px] border border-hairline bg-black"
        style={{ aspectRatio: `${variant.w} / ${variant.h}` }}
        role="img"
        aria-label={`${variant.label}: ${plan.seriesTitle}, ${plan.tagline}`}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] tracking-[0.12em] text-ink-muted">{variant.label}</span>
        <button type="button" className="key px-2 py-1" onClick={download}>
          PNG
        </button>
      </div>
    </li>
  );
}

function slug(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "beatsheet"
  );
}
