"use client";

/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { WatermarkView } from "@/lib/watermark-data";
import {
  cleanName,
  LOGO_MAX_BYTES,
  MAX_WATERMARKS,
  nameFromFile,
  NAME_MAX,
  OPACITY,
  PLACEMENT_HINT,
  PLACEMENT_LABEL,
  PLACEMENTS,
  previewBox,
  SIZE,
  type Placement,
} from "@/lib/watermarks";
import type { AiUsageRow } from "@/lib/ai-usage";
import { AppHeader } from "../app-header";
import { ConfirmDialog } from "../library/bulk-ui";
import { IdleGuard } from "../library/idle-guard";
import { sendFile } from "../library/upload";
import { Frame } from "../watermark/frame";
import lib from "../library/library.module.css";
import s from "./settings.module.css";
import { FontsPanel, type FontSeries } from "./fonts";
import { UsagePanel } from "./usage";
import type { SeriesFonts } from "@/lib/fonts";

type Draft = { name: string; size_pct: number; opacity_pct: number; placement: Placement };

async function send<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

/** Settings: Watermarks (the saved logos, their starting settings and the default), then Usage. */
export function SettingsScreen({
  watermarks,
  previewUrl,
  storageEndpoint,
  publishableKey,
  usage,
  fontSeries,
  fonts,
}: {
  watermarks: WatermarkView[];
  previewUrl: string | null;
  storageEndpoint: string;
  publishableKey: string;
  usage: { rows: AiUsageRow[]; capUsd: number };
  fontSeries: FontSeries[];
  fonts: Record<string, SeriesFonts>;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Partial<Draft>>>({});
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The preview takes the still's own shape, so the logo is placed on the picture, not around it.
  const [frame, setFrame] = useState({ w: 1080, h: 1920 });

  const current = watermarks.find((w) => w.id === picked) ?? watermarks[0] ?? null;
  const draft: Draft | null = current
    ? {
        name: current.name,
        size_pct: current.size_pct,
        opacity_pct: current.opacity_pct,
        placement: current.placement,
        ...edits[current.id],
      }
    : null;
  const dirty =
    !!current &&
    !!draft &&
    (draft.name !== current.name ||
      draft.size_pct !== current.size_pct ||
      draft.opacity_pct !== current.opacity_pct ||
      draft.placement !== current.placement);

  function change(patch: Partial<Draft>) {
    if (!current) return;
    setSaved(null);
    setEdits((all) => ({ ...all, [current.id]: { ...all[current.id], ...patch } }));
  }

  function choose(id: string) {
    setPicked(id);
    setError(null);
    setSaved(null);
    setConfirming(false);
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (done) setSaved(done);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    current &&
    draft &&
    run(async () => {
      await send(
        `/api/watermarks/${current.id}`,
        { name: draft.name, size: draft.size_pct, opacity: draft.opacity_pct, placement: draft.placement },
        "PATCH",
      );
      setEdits((all) => ({ ...all, [current.id]: {} }));
    }, "Saved.");

  const box =
    current && draft
      ? previewBox(draft.placement, draft.size_pct, current.width_px, current.height_px, frame.w, frame.h)
      : null;

  return (
    <div className={s.page}>
      <IdleGuard busy={busy} />
      <AppHeader current="Settings" />
      <div className={s.layout}>
        <main className={s.main}>
          <h1 className={s.h1}>Settings</h1>
          <nav className={s.jump} aria-label="On this page">
            <a href="#watermarks">Watermarks</a>
            <a href="#fonts">Series fonts</a>
            <a href="#usage">Usage</a>
          </nav>
          <h2 id="watermarks" className={s.section}>
            Watermarks
          </h2>
          {watermarks.length > 0 && (
            <p className={lib.muted}>
              These are each watermark&apos;s <b>starting settings</b>. The Watermark tab opens with them, and anything
              you change there applies only to that file. Save as many as you like; the default is the one the Watermark
              tab picks first.
            </p>
          )}

          {watermarks.length > 0 && (
            <ul className={s.cards}>
              {watermarks.map((w) => (
                <li key={w.id}>
                  <button
                    className={s.card}
                    aria-pressed={current?.id === w.id}
                    onClick={() => choose(w.id)}
                    aria-label={`${w.name}${w.is_default ? ", the default" : ""}`}
                  >
                    <span className={s.swatch}>{w.logo_url && <img src={w.logo_url} alt="" />}</span>
                    <b className={s.cardName}>{w.name}</b>
                    {w.is_default ? (
                      <span className={s.default}>Default</span>
                    ) : (
                      <span className={lib.muted}>{PLACEMENT_LABEL[w.placement]}</span>
                    )}
                  </button>
                </li>
              ))}
              <li>
                <button className={`${s.card} ${s.add}`} onClick={() => setAdding(true)}>
                  <span className={s.plus} aria-hidden="true">
                    +
                  </span>
                  Add a watermark
                </button>
              </li>
            </ul>
          )}

          {!current && (
            <div className={lib.empty}>
              <p className={lib.emptyTitle}>No watermark yet</p>
              <p className={lib.muted}>
                Upload your logo once, as a PNG with a see-through background. The Watermark tab puts it on your stills
                and episodes.
              </p>
              <button className={lib.primary} onClick={() => setAdding(true)}>
                Add a watermark
              </button>
            </div>
          )}

          {current && draft && box && (
            <div className={s.form}>
              <div>
                <h2 className={s.h2}>{current.name}</h2>
                <Field label="Name">
                  {(id) => (
                    <input
                      id={id}
                      className={s.input}
                      value={draft.name}
                      maxLength={NAME_MAX}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  )}
                </Field>
                <Field label="Size" hint="Share of the frame's width.">
                  {(id, hint) => (
                    <Slider
                      id={id}
                      hint={hint}
                      {...SIZE}
                      value={draft.size_pct}
                      onChange={(v) => change({ size_pct: v })}
                    />
                  )}
                </Field>
                <Field label="Opacity" hint="How solid the logo looks. 30 to 40% suits posts.">
                  {(id, hint) => (
                    <Slider
                      id={id}
                      hint={hint}
                      {...OPACITY}
                      value={draft.opacity_pct}
                      onChange={(v) => change({ opacity_pct: v })}
                    />
                  )}
                </Field>
                <PlacementPicker value={draft.placement} onChange={(p) => change({ placement: p })} />

                <div className={s.buttons}>
                  <button className={lib.primary} disabled={!dirty || busy || !draft.name.trim()} onClick={save}>
                    {busy ? "Saving…" : "Save changes"}
                  </button>
                  {!current.is_default && (
                    <button
                      className={lib.ghost}
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => send(`/api/watermarks/${current.id}`, { isDefault: true }, "PATCH"),
                          "This is now the default.",
                        )
                      }
                    >
                      Make it the default
                    </button>
                  )}
                  <span className={s.grow} />
                  <button className={lib.ghost} disabled={busy} onClick={() => setConfirming(true)}>
                    Delete…
                  </button>
                  {confirming && (
                    <ConfirmDialog
                      title={`Delete “${current.name}”?`}
                      body="The watermark is removed for good. Copies already made keep their watermark."
                      action="Delete"
                      onCancel={() => setConfirming(false)}
                      onConfirm={async () => {
                        await send(`/api/watermarks/${current.id}`, {}, "DELETE");
                        setPicked(null);
                        setConfirming(false);
                        router.refresh();
                      }}
                    />
                  )}
                </div>
                <p role="status" className={lib.ok}>
                  {saved}
                </p>
                {error && (
                  <p className={lib.error} role="alert">
                    {error}
                  </p>
                )}
                <p className={lib.muted}>
                  No watermark is impossible to remove. Near the action puts it close to the people in each shot, so
                  cropping it out ruins the shot.
                </p>
              </div>
              <figure className={s.preview}>
                <Frame
                  src={previewUrl}
                  ratio={frame.w / frame.h}
                  onSize={(w, h) => w && h && (w !== frame.w || h !== frame.h) && setFrame({ w, h })}
                  logo={current.logo_url ? { url: current.logo_url, box, opacity: draft.opacity_pct / 100 } : null}
                />
                <figcaption className={lib.muted}>
                  Preview{previewUrl ? " on your latest still" : ""}. The Watermark tab places each file around the
                  faces in it.
                </figcaption>
              </figure>
            </div>
          )}

          <FontsPanel
            series={fontSeries}
            fonts={fonts}
            storageEndpoint={storageEndpoint}
            publishableKey={publishableKey}
          />
          <UsagePanel rows={usage.rows} capUsd={usage.capUsd} />
        </main>
      </div>
      {adding && (
        <AddDialog
          first={!watermarks.length}
          existing={watermarks.length}
          storageEndpoint={storageEndpoint}
          publishableKey={publishableKey}
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false);
            if (id) setPicked(id);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string, hint?: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={s.row}>
      <label htmlFor={id} className={s.label}>
        {label}
      </label>
      <div>
        {children(id, hint ? `${id}-hint` : undefined)}
        {hint && (
          <span id={`${id}-hint`} className={s.hint}>
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}

export function Slider({
  id,
  hint,
  min,
  max,
  value,
  onChange,
}: {
  id: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <span className={s.slider}>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        value={value}
        aria-describedby={hint}
        aria-valuetext={`${value}%`}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={id}>{value}%</output>
    </span>
  );
}

export function PlacementPicker({ value, onChange }: { value: Placement; onChange: (p: Placement) => void }) {
  const name = useId();
  return (
    <div className={s.row} role="radiogroup" aria-labelledby={`${name}-label`} aria-describedby={`${name}-hint`}>
      <span id={`${name}-label`} className={s.label}>
        Placement
      </span>
      <div>
        <div className={s.seg}>
          {PLACEMENTS.map((p) => (
            <label key={p} className={s.segItem}>
              <input type="radio" name={name} value={p} checked={value === p} onChange={() => onChange(p)} />
              <span>{PLACEMENT_LABEL[p]}</span>
            </label>
          ))}
        </div>
        <span id={`${name}-hint`} className={s.hint}>
          {PLACEMENT_HINT[value]}
        </span>
      </div>
    </div>
  );
}

/**
 * Adds one watermark or many at once: choose or drop PNGs, check the names (taken from the file
 * names), and each is uploaded and checked in turn. One that fails says why; the rest still go in.
 */
function AddDialog({
  first,
  existing,
  storageEndpoint,
  publishableKey,
  onClose,
  onAdded,
}: {
  first: boolean;
  existing: number;
  storageEndpoint: string;
  publishableKey: string;
  onClose: () => void;
  onAdded: (id: string | null) => void;
}) {
  type Row = {
    key: string;
    file: File;
    name: string;
    state: "waiting" | "sending" | "checking" | "done" | "failed";
    error?: string;
  };
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const titleId = useId();
  const fileId = useId();
  const room = MAX_WATERMARKS - existing;
  // Finished once something was tried and nothing is left to send (files refused up front count as settled).
  const finished =
    rows.some((r) => r.state === "done" || r.state === "failed") &&
    rows.every((r) => r.state === "done" || r.state === "failed" || (r.state === "waiting" && r.error));
  const lastAdded = useRef<string | null>(null);

  function choose(list: FileList | File[]) {
    const picked = Array.from(list);
    if (!picked.length) return;
    setError(null);
    setRows((all) => [
      ...all,
      ...picked.map((file, i) => ({
        key: `${file.name}-${file.size}-${Date.now()}-${i}`,
        file,
        // The very first logo, added on its own, keeps the friendly default name.
        name: first && !all.length && picked.length === 1 ? "Full logo" : nameFromFile(file.name),
        state: "waiting" as const,
        error: !/\.png$/i.test(file.name)
          ? "Use a PNG with a see-through background."
          : file.size > LOGO_MAX_BYTES
            ? "Keep the logo file under 5 MB."
            : undefined,
      })),
    ]);
  }

  const update = (key: string, patch: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ready = rows.filter((r) => r.state === "waiting" && !r.error);
    if (!ready.length)
      return setError(rows.length ? "Fix or remove the files marked below." : "Choose the logo files.");
    if (ready.length > room)
      return setError(
        room <= 0
          ? `You have ${MAX_WATERMARKS} watermarks, the most there can be. Delete one you don't use first.`
          : `There's room for ${room} more (up to ${MAX_WATERMARKS} in all). Remove ${ready.length - room} from the list.`,
      );
    if (ready.some((r) => !cleanName(r.name))) return setError(`Give each one a name of up to ${NAME_MAX} characters.`);
    setError(null);
    setRunning(true);
    for (const row of ready) {
      try {
        update(row.key, { state: "sending" });
        const prepared = await send<{ id: string; path: string; token: string; contentType: string }>(
          "/api/watermarks",
          {
            name: row.name,
            fileName: row.file.name,
            fileSize: row.file.size,
          },
        );
        await sendFile(row.file, prepared, storageEndpoint, publishableKey, () => {});
        update(row.key, { state: "checking" });
        const done = await send<{ status: string; reason?: string }>(`/api/watermarks/${prepared.id}/complete`, {});
        if (done.status !== "ready") throw new Error(done.reason ?? "That logo couldn't be used.");
        update(row.key, { state: "done" });
        lastAdded.current = prepared.id;
      } catch (err) {
        update(row.key, { state: "failed", error: err instanceof Error ? err.message : "The upload stopped." });
      }
    }
    setRunning(false);
  }

  // Everything went in: close, showing the last one added. If any failed, stay open so the reasons show.
  const allDone = finished && !running && rows.every((r) => r.state === "done");
  // (A list with a refused file stays open with Done, so its reason can be read.)
  useEffect(() => {
    if (allDone) onAdded(lastAdded.current);
  }, [allDone, onAdded]);

  const STATE: Record<Row["state"], string> = {
    waiting: "",
    sending: "Uploading…",
    checking: "Checking…",
    done: "Added",
    failed: "Didn't go in",
  };
  const waiting = rows.filter((r) => r.state === "waiting" && !r.error).length;

  return (
    <div className={lib.scrim} onClick={(e) => e.target === e.currentTarget && !running && onClose()}>
      <form className={lib.sheet} role="dialog" aria-modal="true" aria-labelledby={titleId} onSubmit={submit}>
        <h2 id={titleId} className={s.h2}>
          Add watermarks
        </h2>
        <p className={lib.muted}>
          PNGs with a see-through background, at least 300 pixels wide. Choose one or several. White or cream lettering
          shows best on most frames; add a dark version too for bright ones.
        </p>
        <label
          htmlFor={fileId}
          className={`${s.dropArea} ${over ? s.dropOver : ""}`}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes("Files")) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (!running) choose(e.dataTransfer.files);
          }}
        >
          <span>
            <b>Choose PNGs</b> or drop them here
          </span>
          <input
            id={fileId}
            type="file"
            accept="image/png,.png"
            multiple
            className={s.hiddenInput}
            disabled={running}
            onChange={(e) => {
              if (e.target.files) choose(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {rows.length > 0 && (
          <ul className={s.addList}>
            {rows.map((r) => (
              <li key={r.key} className={s.addRow}>
                <span className={s.addFile} title={r.file.name}>
                  {r.file.name}
                </span>
                <input
                  className={s.input}
                  aria-label={`Name for ${r.file.name}`}
                  value={r.name}
                  maxLength={NAME_MAX}
                  disabled={r.state !== "waiting"}
                  onChange={(e) => update(r.key, { name: e.target.value })}
                />
                <span className={r.error ? s.addBad : s.addState}>{r.error ?? STATE[r.state]}</span>
                {r.state === "waiting" && !running && (
                  <button
                    type="button"
                    className={s.addRemove}
                    aria-label={`Remove ${r.file.name}`}
                    onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p className={lib.error} role="alert">
            {error}
          </p>
        )}
        <div className={lib.actions}>
          {finished ? (
            <button type="button" className={lib.primary} onClick={() => onAdded(lastAdded.current)}>
              Done
            </button>
          ) : (
            <>
              <button type="button" className={lib.ghost} onClick={onClose} disabled={running}>
                Cancel
              </button>
              <button className={lib.primary} disabled={running || waiting === 0}>
                {running ? "Adding…" : waiting > 1 ? `Add ${waiting} watermarks` : "Add it"}
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
