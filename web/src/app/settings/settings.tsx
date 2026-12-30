"use client";

/* eslint-disable @next/next/no-img-element -- private, short-lived signed links; next/image can't fetch them */
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import type { WatermarkView } from "@/lib/watermark-data";
import {
  LOGO_MAX_BYTES,
  NAME_MAX,
  OPACITY,
  PLACEMENT_HINT,
  PLACEMENT_LABEL,
  PLACEMENTS,
  previewBox,
  SIZE,
  type Placement,
} from "@/lib/watermarks";
import { AppHeader } from "../app-header";
import { IdleGuard } from "../library/idle-guard";
import { sendFile } from "../library/upload";
import { Frame } from "../watermark/frame";
import lib from "../library/library.module.css";
import s from "./settings.module.css";

type Draft = { name: string; size_pct: number; opacity_pct: number; placement: Placement };

async function send<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

/** Settings → Watermarks: the saved logos, each with its size, opacity and placement, and which one is the default. */
export function SettingsScreen({
  watermarks,
  previewUrl,
  storageEndpoint,
  publishableKey,
}: {
  watermarks: WatermarkView[];
  previewUrl: string | null;
  storageEndpoint: string;
  publishableKey: string;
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
        <nav className={s.snav} aria-label="Settings">
          <span className={s.snavOn} aria-current="page">
            Watermarks
          </span>
        </nav>
        <main className={s.main}>
          <h1 className={s.h1}>Watermarks</h1>
          <p className={lib.muted}>
            Save as many as you like. Each keeps its own size, opacity and placement. One is the default, and the
            watermark station starts with it.
          </p>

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

          {!current && (
            <div className={lib.empty}>
              <p className={lib.emptyTitle}>No watermark yet</p>
              <p className={lib.muted}>
                Upload the Small Hours Pictures logo once, as a PNG with a see-through background. The station uses it
                on every still and episode.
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
                  {!confirming ? (
                    <button className={lib.ghost} disabled={busy} onClick={() => setConfirming(true)}>
                      Delete…
                    </button>
                  ) : (
                    <span className={s.confirm} role="group" aria-label="Confirm delete">
                      <span>Delete {current.name}? Copies already made keep their watermark.</span>
                      <button
                        className={lib.danger}
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await send(`/api/watermarks/${current.id}`, {}, "DELETE");
                            setPicked(null);
                            setConfirming(false);
                          })
                        }
                      >
                        Delete
                      </button>
                      <button className={lib.ghost} onClick={() => setConfirming(false)}>
                        Cancel
                      </button>
                    </span>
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
                  Preview{previewUrl ? " on your latest still" : ""}. The station places each file around the faces in
                  it.
                </figcaption>
              </figure>
            </div>
          )}
        </main>
      </div>
      {adding && (
        <AddDialog
          first={!watermarks.length}
          storageEndpoint={storageEndpoint}
          publishableKey={publishableKey}
          onClose={() => setAdding(false)}
          onAdded={(id) => {
            setAdding(false);
            setPicked(id);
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

function AddDialog({
  first,
  storageEndpoint,
  publishableKey,
  onClose,
  onAdded,
}: {
  first: boolean;
  storageEndpoint: string;
  publishableKey: string;
  onClose: () => void;
  onAdded: (id: string) => void;
}) {
  const [name, setName] = useState(first ? "Full logo" : "");
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "checking">("idle");
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const fileId = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError("Choose the logo file.");
    if (!/\.png$/i.test(file.name)) return setError("Use a PNG with a see-through background.");
    if (file.size > LOGO_MAX_BYTES) return setError("Keep the logo file under 5 MB.");
    setError(null);
    try {
      setState("sending");
      const prepared = await send<{ id: string; path: string; token: string; contentType: string }>("/api/watermarks", {
        name,
        fileName: file.name,
        fileSize: file.size,
      });
      await sendFile(file, prepared, storageEndpoint, publishableKey, () => {});
      setState("checking");
      const done = await send<{ status: string; reason?: string }>(`/api/watermarks/${prepared.id}/complete`, {});
      if (done.status !== "ready") throw new Error(done.reason ?? "That logo couldn't be used.");
      onAdded(prepared.id);
    } catch (err) {
      setState("idle");
      setError(err instanceof Error ? err.message : "The upload stopped. Try again.");
    }
  }

  return (
    <div className={lib.scrim} onClick={(e) => e.target === e.currentTarget && state === "idle" && onClose()}>
      <form className={lib.sheet} role="dialog" aria-modal="true" aria-labelledby={`${nameId}-title`} onSubmit={submit}>
        <h2 id={`${nameId}-title`} className={s.h2}>
          Add a watermark
        </h2>
        <p className={lib.muted}>
          A PNG with a see-through background, at least 300 pixels wide. White or cream lettering shows best on most
          frames; add a dark version too for bright ones.
        </p>
        <div className={lib.field}>
          <label htmlFor={nameId}>Name</label>
          <input
            id={nameId}
            className={s.input}
            value={name}
            maxLength={NAME_MAX}
            required
            autoFocus
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className={lib.field}>
          <label htmlFor={fileId}>Logo file</label>
          <input
            id={fileId}
            ref={input}
            type="file"
            accept="image/png,.png"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        {error && (
          <p className={lib.error} role="alert">
            {error}
          </p>
        )}
        <div className={lib.actions}>
          <button type="button" className={lib.ghost} onClick={onClose} disabled={state !== "idle"}>
            Cancel
          </button>
          <button className={lib.primary} disabled={state !== "idle" || !name.trim() || !file}>
            {state === "sending" ? "Uploading…" : state === "checking" ? "Checking…" : "Add it"}
          </button>
        </div>
      </form>
    </div>
  );
}
