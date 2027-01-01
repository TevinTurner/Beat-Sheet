"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  FONT_MAX_BYTES,
  FONT_ROLE_HINT,
  FONT_ROLE_LABEL,
  FONT_ROLES,
  FONT_SAMPLE,
  fontFormatFromName,
  SUGGESTED_FONTS,
  type FontRole,
  type SeriesFonts,
} from "@/lib/fonts";
import { sendFile, type Prepared } from "../library/upload";
import { useSeriesFonts } from "../use-fonts";
import lib from "../library/library.module.css";
import s from "./settings.module.css";

async function send<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

export type FontSeries = { id: string; title: string };

/** Settings → Series fonts: each series' title font and companion font, with a sample line in each. */
export function FontsPanel({
  series,
  fonts,
  storageEndpoint,
  publishableKey,
}: {
  series: FontSeries[];
  fonts: Record<string, SeriesFonts>;
  storageEndpoint: string;
  publishableKey: string;
}) {
  const [picked, setPicked] = useState(series[0]?.id ?? "");
  const headId = useId();
  const current = fonts[picked] ?? { title: null, companion: null };
  const families = useSeriesFonts(current);

  return (
    <section id="fonts" className={s.fonts} aria-labelledby={headId}>
      <h2 id={headId} className={s.section}>
        Series fonts
      </h2>
      <p className={lib.muted}>
        Each series has a title font and a plain companion font, for the words on its cuts. Pick one from Google Fonts
        (Beat Sheet keeps its own copy, so the preview and the export use the same file) or upload a font file. A series
        with none set uses the plain default.
      </p>
      {series.length === 0 ? (
        <p className={lib.muted}>Make a series in the Library first.</p>
      ) : (
        <>
          {series.length > 1 && (
            <label className={s.fontSeries}>
              Series{" "}
              <select className={s.input} value={picked} onChange={(e) => setPicked(e.target.value)}>
                {series.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {families.failed.length > 0 && (
            <p className={lib.error} role="alert">
              {families.failed.join(" and ")} couldn&apos;t be read by the browser, so the default shows instead. Try
              another file.
            </p>
          )}
          <div className={s.fontRoles}>
            {FONT_ROLES.map((role) => (
              <FontRoleCard
                key={`${picked}:${role}`}
                seriesId={picked}
                role={role}
                current={current[role]}
                family={families[role]}
                storageEndpoint={storageEndpoint}
                publishableKey={publishableKey}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function FontRoleCard({
  seriesId,
  role,
  current,
  family,
  storageEndpoint,
  publishableKey,
}: {
  seriesId: string;
  role: FontRole;
  current: SeriesFonts[FontRole];
  family: string;
  storageEndpoint: string;
  publishableKey: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const nameId = useId();

  async function run(label: string, action: () => Promise<void>, done: string) {
    setBusy(label);
    setError(null);
    setSaved(null);
    try {
      await action();
      setSaved(done);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const pickGoogle = () =>
    run(
      "google",
      async () => {
        await send(`/api/series/${seriesId}/fonts`, { role, source: "google", family: name });
        setName("");
      },
      `Now using ${name.trim()}.`,
    );

  const upload = (file: File) => {
    if (!fontFormatFromName(file.name)) return setError("Use a .ttf, .otf or .woff2 font file.");
    if (file.size > FONT_MAX_BYTES) return setError("Keep the font file under 10 MB.");
    return run(
      "file",
      async () => {
        const prepared = await send<Prepared>(`/api/series/${seriesId}/fonts`, {
          role,
          source: "file",
          fileName: file.name,
          fileSize: file.size,
        });
        await sendFile(file, prepared, storageEndpoint, publishableKey, () => {});
        const done = await send<{ status: string; reason?: string }>(
          `/api/series/${seriesId}/fonts/${prepared.id}/complete`,
          {},
        );
        if (done.status !== "ready") throw new Error(done.reason ?? "That font couldn't be used.");
      },
      `Now using ${file.name}.`,
    );
  };

  const reset = () =>
    run("reset", () => send(`/api/series/${seriesId}/fonts?role=${role}`, undefined, "DELETE"), "Back to the default.");

  return (
    <div className={s.fontCard}>
      <div className={s.fontHead}>
        <h3 className={s.h2}>{FONT_ROLE_LABEL[role]}</h3>
        <span className={s.hint}>{FONT_ROLE_HINT[role]}</span>
      </div>
      <p className={role === "title" ? s.sampleTitle : s.sampleCompanion} style={{ fontFamily: family }}>
        {FONT_SAMPLE[role]}
      </p>
      <p className={s.fontNow}>
        {current ? (
          <>
            <b>{current.family}</b> · {current.source === "google" ? "from Google Fonts" : "uploaded"}
          </>
        ) : (
          "The plain default (Instrument Sans)"
        )}
      </p>
      <label className={s.label} htmlFor={nameId}>
        From Google Fonts
      </label>
      <div className={s.fontPick}>
        <input
          id={nameId}
          className={s.input}
          list={listId}
          value={name}
          maxLength={60}
          placeholder="Playfair Display"
          disabled={busy !== null}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && name.trim()) pickGoogle();
          }}
        />
        <datalist id={listId}>
          {SUGGESTED_FONTS.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <button className={lib.primary} disabled={!name.trim() || busy !== null} onClick={pickGoogle}>
          {busy === "google" ? "Getting it…" : "Use"}
        </button>
      </div>
      <div className={s.fontButtons}>
        <button className={lib.ghost} disabled={busy !== null} onClick={() => fileRef.current?.click()}>
          {busy === "file" ? "Uploading…" : "Upload a font file"}
        </button>
        <input
          ref={fileRef}
          className={s.hiddenInput}
          type="file"
          accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) upload(file);
          }}
        />
        {current && (
          <button className={lib.ghost} disabled={busy !== null} onClick={reset}>
            {busy === "reset" ? "Removing…" : "Use the default"}
          </button>
        )}
      </div>
      <p className={s.hint}>
        .ttf, .otf or .woff2, up to 10 MB. If you bought the font, check its license allows use in posted video.
      </p>
      {error && (
        <p className={lib.error} role="alert">
          {error}
        </p>
      )}
      {saved && (
        <p className={lib.ok} role="status">
          {saved}
        </p>
      )}
    </div>
  );
}
