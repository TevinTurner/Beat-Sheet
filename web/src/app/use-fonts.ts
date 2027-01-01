"use client";

import { useEffect, useState } from "react";
import type { FontView, SeriesFonts } from "@/lib/fonts";

const loaded = new Map<string, Promise<boolean>>();

/** Loads one series font into the page under its own face name; resolves false if it can't be read. */
function load(font: FontView): Promise<boolean> {
  let done = loaded.get(font.id);
  if (!done) {
    // One file covers every weight, so the browser shows the font as drawn instead of faking a bold.
    const face = new FontFace(font.face, `url(${JSON.stringify(font.url)})`, { weight: "100 900" });
    done = face
      .load()
      .then((f) => {
        document.fonts.add(f);
        return true;
      })
      .catch(() => {
        loaded.delete(font.id);
        return false;
      });
    loaded.set(font.id, done);
  }
  return done;
}

/**
 * The CSS font-family for each role: the series' font once it's loaded, with the app's plain font
 * behind it, so words never show in the wrong font while it arrives or if it can't be read.
 */
export function useSeriesFonts(fonts: SeriesFonts): { title: string; companion: string; failed: string[] } {
  const [ready, setReady] = useState<Record<string, boolean>>({});
  useEffect(() => {
    let live = true;
    for (const font of [fonts.title, fonts.companion]) {
      if (font)
        load(font).then((ok) => {
          if (live) setReady((r) => (r[font.id] === ok ? r : { ...r, [font.id]: ok }));
        });
    }
    return () => {
      live = false;
    };
  }, [fonts.title, fonts.companion]);
  const family = (font: FontView | null) =>
    font && ready[font.id]
      ? `"${font.face}", var(--font-ui), system-ui, sans-serif`
      : "var(--font-ui), system-ui, sans-serif";
  const failed = [fonts.title, fonts.companion].flatMap((f) => (f && ready[f.id] === false ? [f.family] : []));
  return { title: family(fonts.title), companion: family(fonts.companion), failed };
}
