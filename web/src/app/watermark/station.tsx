"use client";

/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import Link from "next/link";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import type { Candidate, JobView, WatermarkView } from "@/lib/watermark-data";
import { OPACITY, PLACEMENT_LABEL, safeArea, SIZE, type Placement } from "@/lib/watermarks";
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

const STATUS: Record<JobView["status"], string> = {
  queued: "Waiting",
  working: "Working…",
  done: "Ready",
  failed: "Didn't work",
};
const settingsOf = (w: WatermarkView): Settings => ({
  watermarkId: w.id,
  size: w.size_pct,
  opacity: w.opacity_pct,
  placement: w.placement,
});

/**
 * The watermark station: choose stills and episodes from the library, and each gets the logo near
 * the action, clear of faces. Copies are saved next to the originals; the originals never change.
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
  const [picking, setPicking] = useState(preselect.length > 0);
  const [showOriginal, setShowOriginal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fallback = watermarks.find((w) => w.is_default) ?? watermarks[0];
  const [settings, setSettings] = useState<Settings | null>(fallback ? settingsOf(fallback) : null);
  const cleared = useSyncExternalStore(subscribeCleared, readCleared, () => "");

  const shown = useMemo(() => {
    const hidden = new Set(cleared.split(","));
    return jobs.filter((j) => !hidden.has(j.id));
  }, [jobs, cleared]);
  const job = shown.find((j) => j.id === selected) ?? shown[0] ?? null;
  const running = shown.filter((j) => j.status === "queued" || j.status === "working");
  const done = shown.filter((j) => j.status === "done");
  const pendingKey = running.map((j) => j.id).join(",");

  // While anything is being made, ask for progress every few seconds.
  useEffect(() => {
    if (!pendingKey) return;
    const timer = window.setInterval(async () => {
      try {
        const { jobs: fresh } = await send<{ jobs: JobView[] }>(`/api/watermark-jobs?ids=${pendingKey}`);
        setJobs((all) => all.map((j) => fresh.find((f) => f.id === j.id) ?? j));
      } catch {
        // A missed check is fine; the next one catches up.
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [pendingKey]);

  const merge = (fresh: JobView[], replaced?: string) =>
    setJobs((all) => [...all.filter((j) => j.id !== replaced && !fresh.some((f) => f.id === j.id)), ...fresh]);

  async function start(fileIds: string[]) {
    if (!settings) return;
    setBusy(true);
    setError(null);
    try {
      const { jobs: made } = await send<{ jobs: JobView[] }>("/api/watermark-jobs", { fileIds, ...settings });
      merge(made);
      setSelected(made[0]?.id ?? null);
      setPicking(false);
      setShowOriginal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start.");
    } finally {
      setBusy(false);
    }
  }

  async function redo(j: JobView) {
    if (!settings || !j.file) return;
    setBusy(true);
    setError(null);
    try {
      const { jobs: made } = await send<{ jobs: JobView[] }>("/api/watermark-jobs", {
        fileIds: [j.file.id],
        ...settings,
        replaceJobId: j.id,
      });
      merge(made, j.id);
      setSelected(made[0]?.id ?? null);
      setShowOriginal(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't redo it.");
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

  if (!watermarks.length || !settings) {
    return (
      <Shell>
        <div className={s.center}>
          <div className={s.firstCard}>
            <h1 className={s.h1}>Set your watermark first</h1>
            <p className={lib.muted}>
              Upload the Small Hours Pictures logo once, as a PNG with a see-through background. The station puts it on
              every still and episode, near the action and never over a face.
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
      onStart={start}
    />
  );

  if (!shown.length) {
    return (
      <Shell busy={busy}>
        <div className={s.center}>
          <div className={s.drop}>
            <h1 className={s.h1}>Watermark stills and episodes</h1>
            <p className={lib.muted}>
              Choose one file or many from the library. Each gets the logo near the action and never over a face. Copies
              are saved next to the originals in a Watermarked group; the originals never change.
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
  const mark = watermarks.find((w) => w.id === current.watermark_id);
  const changed =
    current.status !== "queued" &&
    current.status !== "working" &&
    (settings.watermarkId !== current.watermark_id ||
      settings.size !== current.size_pct ||
      settings.opacity !== current.opacity_pct ||
      settings.placement !== current.placement);
  const layout = current.layout;
  const ratio = layout ? layout.width / layout.height : 9 / 16;
  const isEpisode = current.file?.kind === "episode";
  const resultPicture = isEpisode ? current.result?.thumb_url : (current.result?.url ?? current.result?.thumb_url);
  const originalPicture = isEpisode ? current.file?.thumb_url : (current.file?.url ?? current.file?.thumb_url);
  const viewingResult = current.status === "done" && !showOriginal && resultPicture;
  const safe = layout
    ? (() => {
        const a = safeArea(layout.width, layout.height);
        return { x: a.x / layout.width, y: a.y / layout.height, w: a.w / layout.width, h: a.h / layout.height };
      })()
    : undefined;

  return (
    <Shell busy={busy}>
      <div className={s.station}>
        <aside className={s.list} aria-label="Files being watermarked">
          <div className={s.listHead}>
            <h1 className={s.h2}>
              {shown.length} {shown.length === 1 ? "file" : "files"}
            </h1>
            <span className={lib.muted}>{done.length} ready</span>
          </div>
          <div
            className={s.progress}
            role="progressbar"
            aria-label="Done"
            aria-valuemin={0}
            aria-valuemax={shown.length}
            aria-valuenow={done.length}
          >
            <i style={{ width: `${(done.length / shown.length) * 100}%` }} />
          </div>
          <ul className={s.items}>
            {shown.map((j) => (
              <li key={j.id}>
                <button
                  className={s.item}
                  aria-current={j.id === current.id ? "true" : undefined}
                  onClick={() => {
                    setSelected(j.id);
                    setShowOriginal(false);
                  }}
                >
                  <span className={s.th}>
                    {(j.result?.thumb_url ?? j.file?.thumb_url) && (
                      <img src={(j.result?.thumb_url ?? j.file?.thumb_url)!} alt="" />
                    )}
                  </span>
                  <span className={s.itemName}>{j.file?.name ?? "Removed file"}</span>
                  <span className={`${s.st} ${s[`st_${j.status}`]}`}>{STATUS[j.status]}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className={s.listFoot}>
            <button className={lib.ghost} onClick={() => setPicking(true)} disabled={!workerReady}>
              Choose from the library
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
            className={s.frame}
            src={viewingResult ? resultPicture : originalPicture}
            ratio={ratio}
            faces={layout?.faces ?? []}
            showSafe={Boolean(layout)}
            safe={safe}
            label={isEpisode ? "Episode · one frame" : "Still"}
          />
          {current.status === "done" && (
            <div className={s.toggle} role="group" aria-label="Show">
              <button aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>
                Watermarked
              </button>
              <button aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>
                Original
              </button>
            </div>
          )}
          {(current.status === "queued" || current.status === "working") && (
            <p className={s.overlay} role="status">
              {current.status === "queued"
                ? "Waiting for the worker…"
                : isEpisode
                  ? "Watermarking the episode. This takes a minute or two."
                  : "Watermarking…"}
            </p>
          )}
        </section>

        <aside className={s.side} aria-label="Watermark settings">
          <div>
            <h2 className={s.fileTitle}>{current.file?.name ?? "Removed file"}</h2>
            <p className={lib.muted}>
              {current.status === "done"
                ? `${mark?.name ?? "Watermark"}, ${PLACEMENT_LABEL[current.placement].toLowerCase()}, ${current.size_pct}% wide at ${current.opacity_pct}%. ${
                    layout?.faces.length
                      ? "The dashed boxes are the faces it kept clear of."
                      : "No faces found, so it sits near the middle of the frame."
                  }`
                : current.status === "failed"
                  ? ""
                  : "Being made with the settings below."}
            </p>
          </div>
          {current.status === "failed" && (
            <div className={lib.error} role="alert">
              {current.error ?? "This one didn't work."}{" "}
              <button className={s.textButton} onClick={() => retry(current)}>
                Try again
              </button>
            </div>
          )}

          <details className={s.adjust} open>
            <summary>Adjust</summary>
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
              onChange={(size) => setSettings({ ...settings, size })}
            />
            <SliderRow
              label="Opacity"
              min={OPACITY.min}
              max={OPACITY.max}
              value={settings.opacity}
              onChange={(opacity) => setSettings({ ...settings, opacity })}
            />
            <p className={s.small}>These settings are used for the next files you choose.</p>
            {changed && (
              <button className={lib.ghost} onClick={() => redo(current)} disabled={busy}>
                {busy ? "Starting…" : "Redo this one with these settings"}
              </button>
            )}
          </details>

          <p className={s.note}>
            Copies are saved in a <b>Watermarked</b> group next to each original. The originals are never changed.
          </p>
          {error && !picking && (
            <p className={lib.error} role="alert">
              {error}
            </p>
          )}
          <span className={s.grow} />
          {current.result && (
            <button className={lib.ghost} onClick={() => download(current.result!.id)}>
              Download this one
            </button>
          )}
          <button className={lib.primary} disabled={!done.length || running.length > 0} onClick={downloadAll}>
            {running.length ? `Making ${running.length}…` : `Download all (${done.length})`}
          </button>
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
