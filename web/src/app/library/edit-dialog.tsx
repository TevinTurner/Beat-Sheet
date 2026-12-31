"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import s from "./library.module.css";

export type Field = {
  key: string;
  label: string;
  /** "line" is one line of text; "text" is a few lines (descriptions, synopses, notes); "choice" picks from options. */
  kind: "line" | "text" | "choice";
  options?: { value: string; label: string }[];
  max: number;
  initial: string;
  hint?: string;
  required?: boolean;
};

/** A small popup for editing names, titles, descriptions and notes. Esc or Cancel leaves without saving. */
export function EditDialog({
  title,
  subtitle,
  fields,
  onSave,
  onCancel,
  danger,
}: {
  title: string;
  subtitle?: string;
  fields: Field[];
  onSave: (values: Record<string, string>) => Promise<void>;
  onCancel: () => void;
  /** A destructive action shown apart at the bottom left, e.g. Delete series. */
  danger?: { label: string; onClick: () => void };
}) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.initial])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    form.current?.querySelector<HTMLElement>("input, textarea, select")?.focus();
    return () => returnTo?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onCancel();
      }
    };
    // Capture, so Esc closes this popup and not the viewer underneath.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [busy, onCancel]);

  const changed = fields.some((f) => values[f.key] !== f.initial);
  const missing = fields.some((f) => f.required && !values[f.key].trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!changed || missing) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(values);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
      setBusy(false);
    }
  }

  return (
    <div
      className={`${s.scrim} ${s.over}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form
        ref={form}
        className={`${s.sheet} ${s.medium}`}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-title"
      >
        <div>
          <h2 id="edit-title" className={s.h2}>
            {title}
          </h2>
          {subtitle && <p className={`${s.muted} ${s.subtitle}`}>{subtitle}</p>}
        </div>
        {fields.map((f) => {
          const id = `field-${f.key}`;
          const hintId = `${id}-hint`;
          const value = values[f.key];
          const common = {
            id,
            className: f.kind === "line" ? s.input : `${s.input} ${s.textarea}`,
            value,
            maxLength: f.max,
            required: f.required,
            "aria-describedby": f.hint ? hintId : undefined,
          };
          return (
            <div key={f.key} className={s.field}>
              <span className={s.fieldTop}>
                <label htmlFor={id}>{f.label}</label>
                {f.kind === "text" && (
                  <span aria-hidden="true" className={value.length > f.max * 0.9 ? s.bad : undefined}>
                    {value.length}/{f.max}
                  </span>
                )}
              </span>
              {f.kind === "choice" ? (
                <select
                  id={id}
                  className={s.select}
                  value={value}
                  aria-describedby={f.hint ? hintId : undefined}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                >
                  {(f.options ?? []).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.kind === "line" ? (
                <input {...common} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
              ) : (
                <textarea
                  {...common}
                  rows={5}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              )}
              {f.hint && (
                <span id={hintId} className={s.hint}>
                  {f.hint}
                </span>
              )}
            </div>
          );
        })}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          {danger && (
            <button type="button" className={s.dangerLink} onClick={danger.onClick} disabled={busy}>
              {danger.label}
            </button>
          )}
          <button type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.primary} disabled={!changed || missing || busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </div>
  );
}
