"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ASPECT_RATIOS, GENRES, LUTS, MediaFileSchema, type SeriesProfile } from "@/lib/security";

export type Owner = { id: string; email: string; name: string | null; avatarUrl: string | null };

/**
 * The series' defaults and its persistent watermark. The watermark goes straight from the browser to
 * the private brand-assets bucket (under the owner's own folder), so it never passes through a
 * serverless function; the settings are saved through /api/profile, which checks them again.
 */
export function SeriesProfileDrawer({
  open,
  onClose,
  owner,
  profile,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  owner: Owner;
  profile: SeriesProfile;
  onSaved: (p: SeriesProfile) => void;
}) {
  const [draft, setDraft] = useState(profile);
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({
    kind: "idle",
  });
  const [watermarkUrl, setWatermarkUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(profile);
      setState({ kind: "idle" });
      panel.current?.focus();
    }
  }, [open, profile]);

  // A short-lived signed link to show the current watermark (the bucket is private).
  useEffect(() => {
    let live = true;
    const path = draft.watermark_storage_path;
    if (!open || !path) {
      setWatermarkUrl(null);
      return;
    }
    createClient()
      .storage.from("brand-assets")
      .createSignedUrl(path, 600)
      .then(({ data }) => live && setWatermarkUrl(data?.signedUrl ?? null));
    return () => {
      live = false;
    };
  }, [open, draft.watermark_storage_path]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  async function upload(file: File) {
    const parsed = MediaFileSchema.safeParse(file);
    if (!parsed.success || parsed.data.kind !== "image") {
      setState({
        kind: "error",
        message: parsed.success ? "The watermark must be a PNG." : parsed.error.issues[0]?.message,
      });
      return;
    }
    setUploading(true);
    const path = `${owner.id}/watermark.png`;
    const { error } = await createClient()
      .storage.from("brand-assets")
      .upload(path, file, { upsert: true, contentType: "image/png", cacheControl: "60" });
    setUploading(false);
    if (error) {
      setState({ kind: "error", message: "Couldn't upload the watermark. Try again." });
      return;
    }
    const next = { ...draft, watermark_storage_path: path };
    setDraft(next);
    await save(next, "Watermark uploaded and saved.");
  }

  async function save(next = draft, note = "Series profile saved.") {
    setState({ kind: "saving" });
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { profile?: SeriesProfile; error?: string } | null;
    if (!res?.ok || !body?.profile) {
      setState({ kind: "error", message: body?.error ?? "Couldn't save. Try again." });
      return;
    }
    onSaved(body.profile);
    setDraft(body.profile);
    setState({ kind: "saved", message: note });
  }

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-200 ${open ? "opacity-100" : "pointer-events-none opacity-0"}`}
      />
      <aside
        id="series-profile"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-title"
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-[420px] flex-col border-l border-hairline bg-slate-matte transition-transform duration-200 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div
          ref={panel}
          tabIndex={-1}
          className="flex items-center justify-between border-b border-hairline px-6 py-4 outline-none"
        >
          <h2 id="profile-title" className="font-serif text-[28px] leading-none">
            Series profile
          </h2>
          <button type="button" onClick={onClose} className="key px-2.5" aria-label="Close series profile">
            ×
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          <div className="flex items-center gap-3 rounded-[3px] border border-hairline bg-console-elevated p-3">
            {owner.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- Google avatar, one small image
              <img src={owner.avatarUrl} alt="" className="h-9 w-9 rounded-full" referrerPolicy="no-referrer" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-obsidian font-mono text-[12px]">
                {owner.email.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              {owner.name && <p className="truncate text-[14px]">{owner.name}</p>}
              <p className="truncate font-mono text-[11px] text-ink-muted">{owner.email}</p>
            </div>
            <span className="font-mono text-[9px] tracking-[0.16em] text-amber-tungsten">VERIFIED</span>
          </div>

          <label className="block">
            <span className="label">Series title</span>
            <input
              className="field mt-2"
              value={draft.series_title}
              maxLength={60}
              onChange={(e) => setDraft({ ...draft, series_title: e.target.value })}
            />
          </label>

          <div>
            <p className="label" id="profile-aspect">
              Default aspect ratio
            </p>
            <div role="radiogroup" aria-labelledby="profile-aspect" className="mt-2 flex gap-2">
              {ASPECT_RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={draft.default_aspect_ratio === r}
                  className="key flex-1"
                  onClick={() => setDraft({ ...draft, default_aspect_ratio: r })}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="label">Default genre / trope</span>
            <select
              className="field mt-2"
              value={draft.default_genre}
              onChange={(e) => setDraft({ ...draft, default_genre: e.target.value as SeriesProfile["default_genre"] })}
            >
              {GENRES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="label">Default color LUT</span>
            <select
              className="field mt-2"
              value={draft.default_lut}
              onChange={(e) => setDraft({ ...draft, default_lut: e.target.value })}
            >
              {LUTS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </label>

          <div>
            <p className="label">Persistent watermark • transparent PNG ≤ 5 MB</p>
            <div className="mt-2 space-y-3 rounded-[3px] border border-hairline bg-console-elevated p-3">
              <div
                className="flex h-32 w-full items-center justify-center overflow-hidden rounded-[2px] border border-hairline"
                style={{
                  backgroundImage: "repeating-conic-gradient(#2a2a30 0% 25%, #141417 0% 50%)",
                  backgroundSize: "16px 16px",
                }}
              >
                {watermarkUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
                  <img
                    src={watermarkUrl}
                    alt="Current watermark"
                    className="max-h-full max-w-full object-contain p-3"
                  />
                ) : (
                  <span className="font-mono text-[10px] tracking-[0.14em] text-ink-muted">
                    {draft.watermark_storage_path ? "LOADING…" : "NO WATERMARK"}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="key flex-1"
                  disabled={uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  {uploading ? "Uploading…" : draft.watermark_storage_path ? "Replace PNG" : "Upload PNG"}
                </button>
                {draft.watermark_storage_path && (
                  <button
                    type="button"
                    className="key hover:text-tally-red"
                    onClick={() => setDraft({ ...draft, watermark_storage_path: null })}
                  >
                    Detach
                  </button>
                )}
              </div>
              <input
                ref={fileInput}
                type="file"
                accept="image/png,.png"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void upload(f);
                }}
              />
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-hairline px-6 py-4">
          {state.message && (
            <p
              role={state.kind === "error" ? "alert" : "status"}
              className={`font-mono text-[11px] ${state.kind === "error" ? "text-tally-red" : "text-amber-tungsten"}`}
            >
              {state.message}
            </p>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="shutter h-11 flex-1"
              disabled={state.kind === "saving"}
              onClick={() => void save()}
            >
              {state.kind === "saving" ? "Saving…" : "Save profile"}
            </button>
            <form action="/auth/signout" method="post">
              <button type="submit" className="key h-11">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
    </>
  );
}
