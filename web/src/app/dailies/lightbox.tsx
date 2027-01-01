"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { DailiesStill } from "@/lib/dailies-data";
import { allowedDescription, formatBytes, guessKind, MAX_BATCH, MAX_FILE_BYTES } from "@/lib/files";
import { compilePrompt, missingFrom, type MergeBrief } from "@/lib/soul-cinema";
import { post } from "../cuts/cut-ui";
import lib from "../library/library.module.css";
import { hashFile, sendFile, type Prepared } from "../library/upload";
import { Viewer } from "../library/viewer";
import s from "./dailies.module.css";

const EMPTY: MergeBrief = {
  characterAStillId: "",
  characterBStillId: "",
  location: "",
  wardrobeMode: "keep_original_outfits",
  customWardrobeDescription: "",
  facialExpressionAndBlocking: "",
};

/**
 * The Lightbox: every still on one wall. Choose one for each character, describe the scene, copy the
 * Soul Cinema prompt into Higgsfield, then drop the finished still back in here.
 */
export function Lightbox({
  stills,
  series,
  failed,
  storageEndpoint,
  publishableKey,
}: {
  stills: DailiesStill[];
  series: { id: string; title: string }[];
  failed: boolean;
  storageEndpoint: string;
  publishableKey: string;
}) {
  const router = useRouter();
  const [seriesId, setSeriesId] = useState(series[0]?.id ?? "");
  const [viewing, setViewing] = useState<string | null>(null);
  const [brief, setBrief] = useState<MergeBrief>(EMPTY);
  const [copied, setCopied] = useState<"yes" | "by hand" | null>(null);
  const [upload, setUpload] = useState<{ busy: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const promptBox = useRef<HTMLTextAreaElement>(null);

  const shown = stills.filter((f) => f.series_id === seriesId);
  const missing = missingFrom(brief);
  const prompt = missing ? "" : compilePrompt(brief);
  const nameOf = (id: string) => stills.find((f) => f.id === id)?.original_name;

  function change(patch: Partial<MergeBrief>) {
    setBrief((b) => ({ ...b, ...patch }));
    setCopied(null);
  }

  function toggle(key: "characterAStillId" | "characterBStillId", id: string) {
    change({ [key]: brief[key] === id ? "" : id });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied("yes");
    } catch {
      promptBox.current?.select();
      setCopied("by hand");
    }
  }

  async function add(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length || upload?.busy) return;
    setError(null);
    const wrong = files.find((f) => guessKind(f.name) !== "still");
    if (wrong) return setError(`${wrong.name} can't go here. The Lightbox takes ${allowedDescription("still")}.`);
    const big = files.find((f) => f.size > MAX_FILE_BYTES);
    if (big) return setError(`${big.name} is ${formatBytes(big.size)}. The limit is ${formatBytes(MAX_FILE_BYTES)}.`);
    if (files.length > MAX_BATCH) return setError(`Up to ${MAX_BATCH} stills at a time.`);
    let done = 0;
    const progress = () => `Uploading ${done + 1} of ${files.length}…`;
    setUpload({ busy: true, text: progress() });
    try {
      const hashes = await Promise.all(files.map(hashFile));
      const { items } = (await post("/api/uploads", {
        seriesId,
        items: files.map((f, i) => ({ name: f.name, size: f.size, kind: "still", episode: null, hash: hashes[i] })),
      })) as { items: Prepared[] };
      for (const [i, item] of items.entries()) {
        setUpload({ busy: true, text: progress() });
        await sendFile(files[i], item, storageEndpoint, publishableKey, () => {});
        const result = (await post(`/api/uploads/${item.id}/complete`, {})) as { status: string; reason?: string };
        if (result.status !== "ready") throw new Error(`${files[i].name}: ${result.reason ?? "The file was refused."}`);
        done++;
      }
      setUpload({ busy: false, text: done === 1 ? "Added 1 still." : `Added ${done} stills.` });
    } catch (err) {
      setUpload(done ? { busy: false, text: `Added ${done} of ${files.length} stills.` } : null);
      setError(err instanceof Error ? err.message : "The upload stopped. Try again.");
    }
    router.refresh();
    // Thumbnails arrive a few seconds after an upload.
    setTimeout(() => router.refresh(), 8000);
  }

  if (failed)
    return (
      <p className={lib.error} role="alert">
        Couldn&apos;t load your stills. Reload the page to try again.
      </p>
    );
  if (!series.length)
    return <p className={lib.muted}>Add a series in the Library first. Its stills show here.</p>;

  return (
    <div className={s.lightbox}>
      <section
        className={`${s.wall} ${over ? s.over : ""}`}
        aria-label="Stills"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add(e.dataTransfer.files);
        }}
      >
        <div className={s.tools}>
          <label className={s.inline}>
            Series
            <select
              value={seriesId}
              disabled={upload?.busy}
              onChange={(e) => {
                setSeriesId(e.target.value);
                change({ characterAStillId: "", characterBStillId: "" });
              }}
            >
              {series.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <button className={lib.ghost} onClick={() => picker.current?.click()} disabled={upload?.busy}>
            Upload stills
          </button>
          <input
            ref={picker}
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            multiple
            hidden
            onChange={(e) => {
              void add(e.target.files);
              e.target.value = "";
            }}
          />
          <span className={lib.muted} role="status">
            {upload?.text ?? "Or drop them anywhere here."}
          </span>
        </div>
        {error && (
          <p className={lib.error} role="alert">
            {error}
          </p>
        )}
        {shown.length === 0 ? (
          <p className={s.empty}>No stills in this series yet. Drop in your character images to start.</p>
        ) : (
          <ul className={s.grid}>
            {shown.map((f) => (
              <li key={f.id} className={s.tile}>
                <button className={s.open} onClick={() => setViewing(f.id)} aria-label={`Open ${f.original_name}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived private link */}
                  {f.thumb_url ? <img src={f.thumb_url} alt="" loading="lazy" /> : <span>Thumbnail on its way</span>}
                </button>
                <span className={s.name} title={f.original_name}>
                  {f.original_name}
                </span>
                <span className={s.pair}>
                  {(["A", "B"] as const).map((who) => {
                    const key = who === "A" ? "characterAStillId" : "characterBStillId";
                    return (
                      <button
                        key={who}
                        aria-pressed={brief[key] === f.id}
                        aria-label={`Use ${f.original_name} as character ${who}`}
                        onClick={() => toggle(key, f.id)}
                      >
                        {who}
                      </button>
                    );
                  })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={s.side} aria-labelledby="soul-h">
        <h2 id="soul-h" className={s.h2}>
          Soul Cinema prompt
        </h2>
        <p className={lib.muted}>
          Puts two characters in one frame. The image is made in Higgsfield: copy the prompt, attach the two stills
          there, then drop the result back in here.
        </p>
        <dl className={s.cast}>
          <dt>Character A</dt>
          <dd>{nameOf(brief.characterAStillId) ?? "Press A on a still"}</dd>
          <dt>Character B</dt>
          <dd>{nameOf(brief.characterBStillId) ?? "Press B on a still"}</dd>
        </dl>
        <label className={s.field}>
          Where are they?
          <input
            value={brief.location}
            maxLength={300}
            placeholder="Golden-hour rooftop over the city"
            onChange={(e) => change({ location: e.target.value })}
          />
        </label>
        <label className={s.field}>
          Expression and blocking
          <textarea
            rows={2}
            value={brief.facialExpressionAndBlocking}
            maxLength={500}
            placeholder="Forehead to forehead, soft, vulnerable smiles"
            onChange={(e) => change({ facialExpressionAndBlocking: e.target.value })}
          />
        </label>
        <label className={s.field}>
          Outfits
          <select
            value={brief.wardrobeMode}
            onChange={(e) => change({ wardrobeMode: e.target.value as MergeBrief["wardrobeMode"] })}
          >
            <option value="keep_original_outfits">Keep their own</option>
            <option value="custom_coordinated_swap">New, coordinated</option>
          </select>
        </label>
        {brief.wardrobeMode === "custom_coordinated_swap" && (
          <label className={s.field}>
            The new outfits
            <input
              value={brief.customWardrobeDescription}
              maxLength={300}
              onChange={(e) => change({ customWardrobeDescription: e.target.value })}
            />
          </label>
        )}
        <label className={s.field}>
          Prompt
          <textarea ref={promptBox} readOnly rows={9} value={prompt} placeholder={missing ?? ""} />
        </label>
        <button className={lib.primary} disabled={Boolean(missing)} onClick={copy}>
          Copy prompt
        </button>
        <p className={lib.muted} role="status">
          {copied === "yes" && "Copied. Paste it into Higgsfield with both stills attached, A first."}
          {copied === "by hand" && "The browser didn't allow copying. The prompt is selected: copy it from there."}
        </p>
      </section>

      {viewing && <Viewer files={shown} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
