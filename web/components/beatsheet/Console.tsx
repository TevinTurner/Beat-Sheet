"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SESSION_KEY, sessionSnapshot, type CutSettings, type DailiesItem, type Stage } from "@/lib/dailies";
import { buildRequest, hearDailies, requestPlan, type DirectResult, type Progress } from "@/lib/direct-client";
import { footageByIds, listFootage, loadFootage, probeItem, rememberFootage, type FootageRow } from "@/lib/footage";
import { footageFor, missingClips, relink, resultOf, settingsOf, type SavedCut } from "@/lib/past-cuts";
import { CUT_FORMATS, DirectorNoteSchema, type SeriesProfile } from "@/lib/security";
import { DailiesLightbox } from "./DailiesLightbox";
import { DarkroomProgress } from "./DarkroomProgress";
import { FootageVault } from "./FootageVault";
import { HardwareControlStrip } from "./HardwareControlStrip";
import { PastCuts, ReopenBanner } from "./PastCuts";
import { ScreeningRoom } from "./ScreeningRoom";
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

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<DirectResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  /** A past cut brought back from the archive, until a new cut replaces it. */
  const [reopen, setReopen] = useState<SavedCut | null>(null);
  const [archiveKey, setArchiveKey] = useState(0);

  // While a past cut is open, clips dropped in the tray take its clip ids and what was heard.
  useEffect(() => {
    if (!reopen) return;
    const next = relink(reopen, items);
    if (next === items) return;
    // A stored clip that just linked to an old cut takes what was heard in it then, so it's never heard again.
    for (const n of next) {
      const before = items.find((i) => i.footageId && i.footageId === n.footageId);
      if (n.footageId && n.hearing && !before?.hearing) void rememberFootage(n.footageId, { hearing: n.hearing });
    }
    setItems(next);
  }, [reopen, items]);

  const [vaultKey, setVaultKey] = useState(0);
  const [fetching, setFetching] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  /** Bring stored files back into the tray: downloaded into the browser, then read like a fresh drop. */
  async function fromVault(pairs: { trayId: string; row: FootageRow }[]) {
    for (const [n, { trayId, row }] of pairs.entries()) {
      setFetching(`FETCHING ${n + 1} OF ${pairs.length} · ${row.name}`);
      const item = await loadFootage(row, trayId);
      setItems((list) => (list.some((i) => i.id === trayId) ? list : [...list, item]));
      const info = await probeItem(item);
      setItems((list) => list.map((i) => (i.id === trayId ? { ...i, ...info } : i)));
    }
  }

  async function openCut(cut: SavedCut, monthUsd: number, capUsd: number) {
    setSettings(settingsOf(cut));
    setResult(resultOf(cut, monthUsd, capUsd));
    setReopen(cut);
    setFetchError(null);
    window.scrollTo({ top: 0 });
    if (missingClips(cut, relink(cut, items)).length === 0) {
      setStage("screening");
      return;
    }
    try {
      setFetching("LOOKING IN STORAGE…");
      const ids = [
        ...cut.edl_json.clips.map((c) => c.footageId),
        cut.edl_json.score?.footageId,
        cut.edl_json.stamp?.footageId,
      ].filter(Boolean) as string[];
      // Cuts saved before footage was kept find their clips by name or length, so they need the whole list.
      const library = ids.length === cut.edl_json.clips.length ? await footageByIds(ids) : await listFootage();
      const pairs = footageFor(cut, library, items);
      await fromVault(pairs);
      const found = new Set(pairs.map((p) => p.trayId));
      if (cut.edl_json.clips.every((c) => found.has(c.id) || items.some((i) => i.id === c.id))) setStage("screening");
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : "Couldn't fetch the footage.");
    } finally {
      setFetching(null);
    }
  }

  function addFromVault(row: FootageRow) {
    setFetchError(null);
    fromVault([{ trayId: crypto.randomUUID(), row }])
      .catch((err: unknown) => setFetchError(err instanceof Error ? err.message : "Couldn't fetch that file."))
      .finally(() => setFetching(null));
  }

  const save = useCallback(
    (id: string, patch: Partial<DailiesItem>) =>
      setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i))),
    [],
  );

  /** Listen to the clips in the browser, then ask the director for the plan. A re-roll reuses what was heard. */
  async function direct(rerollSeed?: number) {
    const note = DirectorNoteSchema.safeParse(settings.directorNote);
    if (!note.success || !items.some((i) => i.kind === "video") || running) return;
    const clean = { ...settings, directorNote: note.data };
    setSettings(clean);
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionSnapshot(items, clean)));
    } catch {
      // Private browsing can refuse storage: the session still lives in memory.
    }
    const controller = new AbortController();
    abort.current = controller;
    setRunning(true);
    setRunError(null);
    setProgress(null);
    try {
      const heard = await hearDailies(items, save, setProgress);
      if (controller.signal.aborted) return;
      // Keep what was heard with the stored file, so this footage never has to be listened to again.
      for (const i of heard) {
        const before = items.find((b) => b.id === i.id);
        if (!i.footageId) continue;
        if (i.kind === "video" && i.hearing && !before?.hearing)
          void rememberFootage(i.footageId, { hearing: i.hearing });
        if (i.kind === "audio" && i.score && !before?.score) void rememberFootage(i.footageId, { score: i.score });
      }
      setProgress({ step: "playbook" });
      const body = await buildRequest(heard, clean, profile.series_title, rerollSeed);
      const plan = await requestPlan(body, setProgress, controller.signal);
      setResult(plan);
      setReopen(null);
      setArchiveKey((k) => k + 1);
      setRunning(false);
      setStage("screening");
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (controller.signal.aborted) return;
      setRunError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  function cancel() {
    abort.current?.abort();
    setRunning(false);
    setRunError(null);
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
            {reopen && result && (
              <ReopenBanner
                cut={reopen}
                items={items}
                fetching={fetching}
                error={fetchError}
                onScreen={() => {
                  setStage("screening");
                  window.scrollTo({ top: 0 });
                }}
                onClose={() => setReopen(null)}
              />
            )}
            {!reopen && (fetching || fetchError) && (
              <p
                role={fetchError ? "alert" : "status"}
                className={`font-mono text-[11px] tracking-[0.12em] ${fetchError ? "text-tally-red" : "text-ink-muted"}`}
              >
                {fetchError ?? fetching}
              </p>
            )}
            <DailiesLightbox items={items} setItems={setItems} onSaved={() => setVaultKey((k) => k + 1)} />
            <HardwareControlStrip
              settings={settings}
              onChange={setSettings}
              videoCount={items.filter((i) => i.kind === "video").length}
              onDirect={() => void direct()}
            />
            <PastCuts
              refreshKey={archiveKey}
              openId={reopen?.id ?? null}
              onOpen={(cut, month, cap) => void openCut(cut, month, cap)}
            />
            <FootageVault refreshKey={vaultKey} items={items} onAdd={addFromVault} />
          </>
        ) : result ? (
          <ScreeningRoom
            items={items}
            settings={settings}
            result={result}
            seriesTitle={profile.series_title}
            missing={reopen ? missingClips(reopen, items) : []}
            onReroll={() => void direct(1 + Math.floor(Math.random() * 9999))}
            onBack={() => setStage("dailies")}
          />
        ) : null}
      </main>
      {running && <DarkroomProgress progress={progress} error={runError} onCancel={cancel} />}
      <SeriesProfileDrawer open={drawer} onClose={close} owner={owner} profile={profile} onSaved={setProfile} />
    </>
  );
}
