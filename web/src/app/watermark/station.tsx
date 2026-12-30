"use client";

/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import Link from "next/link";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Candidate, JobView, WatermarkView } from "@/lib/watermark-data";
import { liveBox, OPACITY, previewBox, safeShare, SIZE, type Placement } from "@/lib/watermarks";
import { AppHeader } from "../app-header";
import { IdleGuard } from "../library/idle-guard";
import { downloadFile } from "../library/viewer";
import { PlacementPicker, Slider } from "../settings/settings";
import { Frame } from "./frame";
import lib from "../library/library.module.css";
import s from "./station.module.css";

type Settings = { watermarkId: string; size: number; opacity: number; placement: Placement };

async function send<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

// "Clear the list" hides the jobs shown so far, on this device.
const CLEARED_KEY = "beat-sheet:watermark-cleared";
const clearedListeners = new Set<() => void>();
function subscribeCleared(fn: () => void) {
  clearedListeners.add(fn);
  return () => clearedListeners.delete(fn);
}
const readCleared = () => window.localStorage.getItem(CLEARED_KEY) ?? "";
function writeCleared(ids: string) {
  window.localStorage.setItem(CLEARED_KEY, ids);
  clearedListeners.forEach((fn) => fn());
}

type Status = JobView["status"] | "finding";
const STATUS: Record<Status, string> = {
  finding: "Finding faces…",
  draft: "Not made yet",
  queued: "Waiting",
  working: "Making…",
  done: "Ready",
  failed: "Didn't work",
};
const settingsOf = (w: WatermarkView): Settings => ({
  watermarkId: w.id,
  size: w.size_pct,
  opacity: w.opacity_pct,
  placement: w.placement,
});
const stored = (j: JobView, fallback: Settings): Settings => ({
  watermarkId: j.watermark_id ?? fallback.watermarkId,
  size: j.size_pct,
  opacity: j.opacity_pct,
  placement: j.placement,
});
const same = (a: Settings, b: Settings) =>
  a.watermarkId === b.watermarkId && a.size === b.size && a.opacity === b.opacity && a.placement === b.placement;
const busyJob = (j: JobView) => j.status === "queued" || j.status === "working";
const finding = (j: JobView) => j.status === "draft" && !j.layout && !j.error;

/**
 * The watermark station. Choosing files adds them and the worker finds their faces straight away;
 * the logo is then drawn live on each file as you adjust it, placed exactly as the worker will
 * place it. Make saves the copies next to the originals; the originals never change.
 */
export function Station({
  watermarks,
  jobs: initialJobs,
  candidates,
  failed,
  preselect,
  workerReady,
}: {
  watermarks: WatermarkView[];
  jobs: JobView[];
  candidates: Candidate[];
  failed: boolean;
  preselect: string[];
  workerReady: boolean;
}) {
  const [jobs, setJobs] = useState(initialJobs);
  const [selected, setSelected] = useState<string | null>(null);
  const [tweaks, setTweaks] = useState<Record<string, Settings>>({});
  const [natural, setNatural] = useState<Record<string, { w: number; h: number }>>({});
  const [picking, setPicking] = useState(preselect.length > 0);
  const [showOriginal, setShowOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fallback = watermarks.find((w) => w.is_default) ?? watermarks[0];
  const base = fallback ? settingsOf(fallback) : null;
  const cleared = useSyncExternalStore(subscribeCleared, readCleared, () => "");

  const shown = useMemo(() => {
    const hidden = new Set(cleared.split(","));
    return jobs.filter((j) => !hidden.has(j.id));
  }, [jobs, cleared]);
  const job = shown.find((j) => j.id === selected) ?? shown[0] ?? null;
  const effective = (j: JobView) => tweaks[j.id] ?? stored(j, base!);
  const changed = (j: JobView) => j.status === "done" && !same(effective(j), stored(j, base!));
  const toMake = shown.filter((j) => (j.status === "draft" && !finding(j)) || changed(j));
  const running = shown.filter(busyJob);
  const done = shown.filter((j) => j.status === "done" && !changed(j));
  // Files whose copy isn't made yet (and isn't being made): what "Use these settings" applies to.
  const notDone = shown.filter((j) => !busyJob(j) && !(j.status === "done" && !changed(j)));
  const others = notDone.filter((j) => j.id !== job?.id).length;
  const watchKey = shown
    .filter((j) => busyJob(j) || finding(j))
    .map((j) => j.id)
    .join(",");

  // While faces are being found or copies made, ask for progress every few seconds.
  useEffect(() => {
    if (!watchKey) return;
    const timer = window.setInterval(async () => {
      try {
        const { jobs: fresh } = await send<{ jobs: JobView[] }>(`/api/watermark-jobs?ids=${watchKey}`);
        setJobs((all) => all.map((j) => fresh.find((f) => f.id === j.id) ?? j));
      } catch {
        // A missed check is fine; the next one catches up.
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [watchKey]);

  const merge = (fresh: JobView[]) =>
    setJobs((all) => [...all.filter((j) => !fresh.some((f) => f.id === j.id)), ...fresh]);

  async function add(fileIds: string[]) {
    const current = job ? effective(job) : base;
    if (!current) return;
    // A file from a series with its own default watermark starts with that one's settings;
    // the rest start with the settings on screen.
    const groups = new Map<string, { settings: Settings; ids: string[] }>();
    for (const id of fileIds) {
      const own = watermarks.find((w) => w.id === candidates.find((c) => c.id === id)?.mark);
      const settings = own ? settingsOf(own) : current;
      const key = own ? own.id : "";
      groups.set(key, { settings, ids: [...(groups.get(key)?.ids ?? []), id] });
    }
    setBusy(true);
    setError(null);
    try {
      const made: JobView[] = [];
      for (const g of groups.values())
        made.push(...(await send<{ jobs: JobView[] }>("/api/watermark-jobs", { fileIds: g.ids, ...g.settings })).jobs);
      merge(made);
      setSelected(made[0]?.id ?? null);
      setPicking(false);
      setShowOriginal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't add them.");
    } finally {
      setBusy(false);
    }
  }

  async function make(list: JobView[]) {
    if (!list.length) return;
    setBusy(true);
    setError(null);
    try {
      const { jobs: fresh } = await send<{ jobs: JobView[] }>("/api/watermark-jobs/make", {
        jobs: list.map((j) => ({ id: j.id, ...effective(j) })),
      });
      merge(fresh);
      setTweaks((all) => {
        const next = { ...all };
        for (const j of list) delete next[j.id];
        return next;
      });
      setShowOriginal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start.");
    } finally {
      setBusy(false);
    }
  }

  async function retry(j: JobView) {
    setError(null);
    try {
      const { jobs: fresh } = await send<{ jobs: JobView[] }>(`/api/watermark-jobs/${j.id}/retry`, {});
      merge(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't try again.");
    }
  }

  async function downloadAll() {
    setError(null);
    for (const j of done) {
      if (!j.result) continue;
      try {
        await downloadFile(j.result.id);
        await new Promise((r) => setTimeout(r, 600)); // browsers drop downloads started too close together
      } catch (err) {
        setError(err instanceof Error ? err.message : "A download didn't start.");
      }
    }
  }

  const download = (id: string) =>
    void downloadFile(id).catch((err) => setError(err instanceof Error ? err.message : "Couldn't download it."));

  if (!watermarks.length || !base) {
    return (
      <Shell>
        <div className={s.center}>
          <div className={s.firstCard}>
            <h1 className={s.h1}>Set your watermark first</h1>
            <p className={lib.muted}>
              Upload your logo once in Settings, as a PNG with a see-through background. The Watermark tab puts it on
              your stills and episodes, near the action and never over a face.
            </p>
            <Link href="/settings" className={`${lib.primary} ${s.linkButton}`}>
              Set up the watermark
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  const picker = picking && (
    <Picker
      candidates={candidates}
      preselect={preselect}
      busy={busy}
      error={error}
      onClose={() => setPicking(false)}
      onStart={add}
    />
  );

  if (!shown.length) {
    return (
      <Shell busy={busy}>
        <div className={s.center}>
          <div className={s.drop}>
            <h1 className={s.h1}>Watermark stills and episodes</h1>
            <p className={lib.muted}>
              Choose one file or many from the library. You&apos;ll see the logo on each one as you adjust it, kept
              clear of faces. Each copy is saved right under its original in the library; the originals never change.
            </p>
            {!workerReady && (
              <p className={lib.bad}>The worker isn&apos;t set up yet, so nothing can be watermarked.</p>
            )}
            {failed && <p className={lib.bad}>Some of the library didn&apos;t load. Refresh to try again.</p>}
            <button className={lib.primary} onClick={() => setPicking(true)} disabled={!workerReady}>
              Choose from the library
            </button>
            <p className={s.small}>New files? Upload them in the Library first.</p>
          </div>
        </div>
        {picker}
      </Shell>
    );
  }

  const current = job!;
  const settings = effective(current);
  const setSettings = (next: Settings) => {
    setShowOriginal(false);
    setTweaks((all) => ({ ...all, [current.id]: next }));
  };
  const mark = watermarks.find((w) => w.id === settings.watermarkId) ?? fallback!;
  const layout = current.layout;
  const isEpisode = current.file?.kind === "episode";
  const size = layout ? { w: layout.width, h: layout.height } : natural[current.id];
  const ratio = size ? size.w / size.h : 9 / 16;
  const original = isEpisode ? current.file?.thumb_url : (current.file?.url ?? current.file?.thumb_url);
  const madeCopy = current.status === "done" && !changed(current);
  const resultPicture = isEpisode ? current.result?.thumb_url : (current.result?.url ?? current.result?.thumb_url);
  const showResult = madeCopy && !showOriginal && Boolean(resultPicture);
  const live =
    !showOriginal && !showResult && mark.logo_url && size
      ? {
          url: mark.logo_url,
          opacity: settings.opacity / 100,
          box: layout
            ? liveBox(layout, settings.placement, settings.size, mark.width_px, mark.height_px)
            : previewBox(settings.placement, settings.size, mark.width_px, mark.height_px, size.w, size.h),
        }
      : null;
  const status = (j: JobView): Status => (finding(j) ? "finding" : changed(j) ? "draft" : j.status);
  const canMakeThis = !busyJob(current) && !finding(current) && (current.status !== "done" || changed(current));

  return (
    <Shell busy={busy}>
      <div className={s.station}>
        <aside className={s.list} aria-label="Files to watermark">
          <div className={s.listHead}>
            <h1 className={s.h2}>
              {shown.length} {shown.length === 1 ? "file" : "files"}
            </h1>
            <span className={lib.muted}>{done.length} made</span>
          </div>
          <div
            className={s.progress}
            role="progressbar"
            aria-label="Copies made"
            aria-valuemin={0}
            aria-valuemax={shown.length}
            aria-valuenow={done.length}
          >
            <i style={{ width: `${(done.length / shown.length) * 100}%` }} />
          </div>
          <ul className={s.items}>
            {shown.map((j) => {
              const st = status(j);
              const thumb =
                j.status === "done" && !changed(j) ? (j.result?.thumb_url ?? j.file?.thumb_url) : j.file?.thumb_url;
              return (
                <li key={j.id}>
                  <button
                    className={s.item}
                    aria-current={j.id === current.id ? "true" : undefined}
                    onClick={() => {
                      setSelected(j.id);
                      setShowOriginal(false);
                    }}
                  >
                    <span className={s.th}>{thumb && <img src={thumb} alt="" />}</span>
                    <span className={s.itemName}>{j.file?.name ?? "Removed file"}</span>
                    <span className={`${s.st} ${s[`st_${st}`]}`}>{STATUS[st]}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className={s.listFoot}>
            <button className={lib.ghost} onClick={() => setPicking(true)} disabled={!workerReady}>
              Add from the library
            </button>
            <button
              className={s.textButton}
              disabled={running.length > 0}
              onClick={() => {
                writeCleared([...cleared.split(",").filter(Boolean), ...shown.map((j) => j.id)].slice(-300).join(","));
                setSelected(null);
              }}
            >
              Clear the list
            </button>
          </div>
        </aside>

        <section className={s.stage} aria-label="Preview">
          <Frame
            key={current.id}
            className={s.frame}
            src={showResult ? resultPicture : original}
            ratio={ratio}
            faces={isEpisode ? [] : (layout?.faces ?? [])}
            busy={isEpisode && layout ? layout.faces.map((box, i) => ({ box, weight: layout.weights[i] ?? 1 })) : []}
            showSafe={Boolean(size) && !showOriginal}
            safe={size ? safeShare(size.w, size.h) : undefined}
            logo={live}
            label={isEpisode ? "Episode · one frame" : "Still"}
            onSize={(w, h) =>
              !layout &&
              w &&
              h &&
              natural[current.id]?.w !== w &&
              setNatural((all) => ({ ...all, [current.id]: { w, h } }))
            }
          />
          <div className={s.toggle} role="group" aria-label="Show">
            <button aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>
              {madeCopy ? "Watermarked" : "With logo"}
            </button>
            <button aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>
              Original
            </button>
          </div>
          {(finding(current) || busyJob(current)) && (
            <p className={s.overlay} role="status">
              {finding(current)
                ? "Finding faces…"
                : current.status === "queued"
                  ? "Waiting for the worker…"
                  : isEpisode
                    ? "Making the episode. This takes a minute or two."
                    : "Making the copy…"}
            </p>
          )}
        </section>

        <aside className={s.side} aria-label="Watermark settings">
          <div>
            <h2 className={s.fileTitle}>{current.file?.name ?? "Removed file"}</h2>
            <p className={lib.muted}>
              {finding(current)
                ? "Looking for faces. The logo moves off them as soon as they're found."
                : layout?.faces.length
                  ? isEpisode
                    ? "The shaded area is where people appear most across the episode; the logo keeps clear of it. Changes show straight away."
                    : `The dashed ${layout.faces.length === 1 ? "box is the face" : "boxes are the faces"} it keeps clear of. Changes show straight away.`
                  : "No faces found. Changes show straight away."}
              {isEpisode && " One placement is used for the whole episode."}
            </p>
          </div>
          {current.error && (
            <div className={lib.error} role="alert">
              {current.error}{" "}
              <button className={s.textButton} onClick={() => retry(current)}>
                Try again
              </button>
            </div>
          )}

          <WatermarkSelect
            watermarks={watermarks}
            value={settings.watermarkId}
            onChange={(id) => {
              const w = watermarks.find((x) => x.id === id);
              if (w) setSettings(settingsOf(w));
            }}
          />
          <PlacementPicker
            value={settings.placement}
            onChange={(placement) => setSettings({ ...settings, placement })}
          />
          <SliderRow
            label="Size"
            min={SIZE.min}
            max={SIZE.max}
            value={settings.size}
            onChange={(v) => setSettings({ ...settings, size: v })}
          />
          <SliderRow
            label="Opacity"
            min={OPACITY.min}
            max={OPACITY.max}
            value={settings.opacity}
            onChange={(v) => setSettings({ ...settings, opacity: v })}
          />
          {notDone.length > 1 && (
            <button
              className={s.textButton}
              onClick={() =>
                setTweaks((all) => {
                  const next = { ...all };
                  for (const j of notDone) next[j.id] = settings;
                  return next;
                })
              }
            >
              Use these settings for {others === 1 ? "the other file" : `the other ${others} files`}
            </button>
          )}

          <p className={s.note}>
            Changes here apply to this file only. To change where a watermark starts every time, use{" "}
            <Link href="/settings">Settings → Watermarks</Link>. Each copy is saved right under its original in the
            library, marked <b>Watermarked</b>. The originals are never changed.
          </p>
          {error && !picking && (
            <p className={lib.error} role="alert">
              {error}
            </p>
          )}
          <span className={s.grow} />
          {/* Only when several are waiting: with one, the main button already makes it. */}
          {canMakeThis && toMake.length > 1 && (
            <button className={lib.ghost} onClick={() => make([current])} disabled={busy}>
              {current.status === "done" ? "Make this copy again" : "Make only this copy"}
            </button>
          )}
          {madeCopy && current.result && (
            <button className={lib.ghost} onClick={() => download(current.result!.id)}>
              Download this one
            </button>
          )}
          {toMake.length > 0 ? (
            <button className={lib.primary} onClick={() => make(toMake)} disabled={busy}>
              {busy
                ? "Starting…"
                : toMake.length === 1
                  ? toMake[0].status === "done"
                    ? "Make the copy again"
                    : "Make the copy"
                  : `Make all ${toMake.length} copies`}
            </button>
          ) : (
            <button className={lib.primary} disabled={!done.length || running.length > 0} onClick={downloadAll}>
              {running.length ? `Making ${running.length}…` : `Download all (${done.length})`}
            </button>
          )}
        </aside>
      </div>
      {picker}
    </Shell>
  );
}

function Shell({ children, busy = false }: { children: React.ReactNode; busy?: boolean }) {
  return (
    <div className={s.page}>
      <IdleGuard busy={busy} />
      <AppHeader current="Watermark" />
      {children}
    </div>
  );
}

function SliderRow(props: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className={s.control}>
      <label htmlFor={id} className={s.controlLabel}>
        {props.label}
      </label>
      <Slider id={id} {...props} />
    </div>
  );
}

function WatermarkSelect({
  watermarks,
  value,
  onChange,
}: {
  watermarks: WatermarkView[];
  value: string;
  onChange: (id: string) => void;
}) {
  const id = useId();
  const current = watermarks.find((w) => w.id === value);
  return (
    <div className={s.control}>
      <label htmlFor={id} className={s.controlLabel}>
        Watermark
      </label>
      <div className={s.pick}>
        <span className={s.swatch}>{current?.logo_url && <img src={current.logo_url} alt="" />}</span>
        <select id={id} className={s.select} value={value} onChange={(e) => onChange(e.target.value)}>
          {watermarks.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {w.is_default ? " (default)" : ""}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Picker({
  candidates,
  preselect,
  busy,
  error,
  onClose,
  onStart,
}: {
  candidates: Candidate[];
  preselect: string[];
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onStart: (ids: string[]) => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(preselect));
  const [kind, setKind] = useState<"all" | "still" | "episode">("all");
  const [query, setQuery] = useState("");
  const titleId = useId();
  const list = candidates.filter(
    (c) =>
      (kind === "all" || c.kind === kind) &&
      (!query || `${c.name} ${c.series ?? ""}`.toLowerCase().includes(query.toLowerCase())),
  );
  const toggle = (id: string) =>
    setChosen((all) => {
      const next = new Set(all);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div className={lib.scrim} onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className={`${lib.sheet} ${s.picker}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId} className={s.h2}>
          Choose stills and episodes
        </h2>
        <div className={s.pickerTools}>
          <div className={s.kinds} role="group" aria-label="Show">
            {(["all", "still", "episode"] as const).map((k) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {k === "all" ? "All" : k === "still" ? "Stills" : "Episodes"}
              </button>
            ))}
          </div>
          <input
            className={s.search}
            type="search"
            placeholder="Search"
            aria-label="Search files"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {candidates.length === 0 ? (
          <p className={lib.muted}>No stills or episodes in the library yet. Upload some in the Library first.</p>
        ) : (
          <ul className={s.choices}>
            {list.map((c) => (
              <li key={c.id}>
                <label className={s.choice}>
                  <input type="checkbox" checked={chosen.has(c.id)} onChange={() => toggle(c.id)} />
                  <span className={s.th}>{c.thumb_url && <img src={c.thumb_url} alt="" />}</span>
                  <span className={s.choiceText}>
                    <span className={s.itemName}>{c.name}</span>
                    <span className={s.small}>
                      {c.kind === "episode" ? "Episode" : "Still"}
                      {c.series && ` · ${c.series}`}
                    </span>
                  </span>
                </label>
              </li>
            ))}
            {!list.length && <li className={lib.muted}>Nothing matches.</li>}
          </ul>
        )}
        {error && (
          <p className={lib.error} role="alert">
            {error}
          </p>
        )}
        <div className={lib.actions}>
          <button className={lib.ghost} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={lib.primary} disabled={!chosen.size || busy} onClick={() => onStart([...chosen])}>
            {busy
              ? "Starting…"
              : chosen.size
                ? `Watermark ${chosen.size} ${chosen.size === 1 ? "file" : "files"}`
                : "Watermark"}
          </button>
        </div>
      </div>
    </div>
  );
}
