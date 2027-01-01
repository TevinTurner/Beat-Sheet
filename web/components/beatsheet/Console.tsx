"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SESSION_KEY, sessionSnapshot, type CutSettings, type DailiesItem, type Stage } from "@/lib/dailies";
import { CUT_FORMATS, DirectorNoteSchema, type SeriesProfile } from "@/lib/security";
import { DailiesLightbox } from "./DailiesLightbox";
import { HardwareControlStrip } from "./HardwareControlStrip";
import { ScreeningPlaceholder } from "./ScreeningPlaceholder";
import { SeriesProfileDrawer, type Owner } from "./SeriesProfileDrawer";
import { TopConsoleRail } from "./TopConsoleRail";

export function Console({ owner, initialProfile }: { owner: Owner; initialProfile: SeriesProfile }) {
  const [stage, setStage] = useState<Stage>("dailies");
  const [drawer, setDrawer] = useState(false);
  const [profile, setProfile] = useState(initialProfile);
  const [items, setItems] = useState<DailiesItem[]>([]);
  const [settings, setSettings] = useState<CutSettings>({
    aspectRatio: initialProfile.default_aspect_ratio,
    cutFormat: CUT_FORMATS[0],
    genre: initialProfile.default_genre,
    directorNote: "",
  });

  // Free every blob: URL when the console goes away.
  const live = useRef(items);
  live.current = items;
  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  const close = useCallback(() => setDrawer(false), []);

  function direct() {
    const note = DirectorNoteSchema.safeParse(settings.directorNote);
    if (!note.success || !items.some((i) => i.kind === "video")) return;
    const clean = { ...settings, directorNote: note.data };
    setSettings(clean);
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionSnapshot(items, clean)));
    } catch {
      // Private browsing can refuse storage: the session still lives in memory.
    }
    setStage("screening");
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <TopConsoleRail stage={stage} profileOpen={drawer} onToggleProfile={() => setDrawer((o) => !o)} />
      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 md:px-6 md:py-8">
        {stage === "dailies" ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="font-serif text-[34px] leading-none">{profile.series_title}</h1>
              <p className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">
                01 DAILIES // LOAD FOOTAGE, SET THE CUT
              </p>
            </div>
            <DailiesLightbox items={items} setItems={setItems} />
            <HardwareControlStrip
              settings={settings}
              onChange={setSettings}
              videoCount={items.filter((i) => i.kind === "video").length}
              onDirect={direct}
            />
          </>
        ) : (
          <ScreeningPlaceholder items={items} settings={settings} onBack={() => setStage("dailies")} />
        )}
      </main>
      <SeriesProfileDrawer open={drawer} onClose={close} owner={owner} profile={profile} onSaved={setProfile} />
    </>
  );
}
