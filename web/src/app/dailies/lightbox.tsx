"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DailiesStill } from "@/lib/dailies-data";
import { compilePrompt, missingFrom, type MergeBrief } from "@/lib/soul-cinema";
import type { SavedMerge } from "@/lib/soul-merges";
import { send } from "../cuts/cut-ui";
import lib from "../library/library.module.css";
import { addFiles } from "../library/upload";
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

const briefOf = (m: SavedMerge): MergeBrief => ({
  characterAStillId: m.characterAStillId,
  characterBStillId: m.characterBStillId,
  location: m.location,
  wardrobeMode: m.wardrobeMode,
  customWardrobeDescription: m.customWardrobeDescription ?? "",
  facialExpressionAndBlocking: m.facialExpressionAndBlocking,
});

/** How long after the last keystroke a prompt is saved. */
const SAVE_MS = 800;

/**
 * The Lightbox: every still on one wall. Choose one for each character, describe the scene, copy the
 * Soul Cinema prompt into Higgsfield, then drop the finished still back in here. A finished prompt saves
 * itself, so it's still here next time.
 */
export function Lightbox({
  stills,
  series,
  merges,
  failed,
  storageEndpoint,
  publishableKey,
}: {
  stills: DailiesStill[];
  series: { id: string; title: string }[];
  /** The saved prompts, newest first; null if they couldn't be read. */
  merges: SavedMerge[] | null;
  failed: boolean;
  storageEndpoint: string;
  publishableKey: string;
}) {
  const router = useRouter();
  const latest = merges?.find((m) => series.some((x) => x.id === m.seriesId));
  const [seriesId, setSeriesId] = useState(latest?.seriesId ?? series[0]?.id ?? "");
  const [viewing, setViewing] = useState<string | null>(null);
  const [brief, setBrief] = useState<MergeBrief>(latest ? briefOf(latest) : EMPTY);
  const [saved, setSaved] = useState<SavedMerge[]>(merges ?? []);
  /** The saved prompt the form is showing, once it has one. */
  const [openId, setOpenId] = useState<string | null>(latest?.mergeId ?? null);
  const [saving, setSaving] = useState<"saving" | "saved" | "failed" | null>(null);
  const [copied, setCopied] = useState<"yes" | "by hand" | null>(null);
  const [upload, setUpload] = useState<{ busy: boolean; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const finished = useRef<HTMLInputElement>(null);
  const promptBox = useRef<HTMLTextAreaElement>(null);

  const shown = stills.filter((f) => f.series_id === seriesId);
  const mine = saved.filter((m) => m.seriesId === seriesId);
  const missing = missingFrom(brief);
  const prompt = missing ? "" : compilePrompt(brief);
  const nameOf = (id: string) => stills.find((f) => f.id === id)?.original_name;

  // Saves run one after another, so a new prompt is made once and then changed.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const open = useRef<string | null>(latest?.mergeId ?? null);
  const waiting = useRef<{ brief: MergeBrief; timer: ReturnType<typeof setTimeout> } | null>(null);
  const save = useCallback(() => {
    const next = waiting.current;
    if (!next) return;
    clearTimeout(next.timer);
    waiting.current = null;
    queue.current = queue.current.then(async () => {
      setSaving("saving");
      try {
        const id = open.current;
        const { merge } = (await send(
          id ? "PATCH" : "POST",
          id ? `/api/soul-merges/${id}` : "/api/soul-merges",
          next.brief,
        )) as { merge: SavedMerge };
        open.current = merge.mergeId;
        setOpenId(merge.mergeId);
        setSaved((all) => [merge, ...all.filter((m) => m.mergeId !== merge.mergeId)]);
        setSaving("saved");
      } catch (err) {
        setSaving("failed");
        setError(err instanceof Error ? err.message : "Couldn't save the prompt.");
      }
    });
  }, []);
  // Leaving the page saves what's still waiting.
  useEffect(() => {
    window.addEventListener("pagehide", save);
    return () => {
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [save]);

  function show(merge: SavedMerge | null) {
    save();
    void queue.current.then(() => {
      open.current = merge?.mergeId ?? null;
      setOpenId(open.current);
      setBrief(merge ? briefOf(merge) : EMPTY);
      if (merge) setSeriesId(merge.seriesId);
      setSaving(null);
      setCopied(null);
    });
  }

  async function forget(id: string) {
    setError(null);
    try {
      await send("DELETE", `/api/soul-merges/${id}`, {});
      setSaved((all) => all.filter((m) => m.mergeId !== id));
      if (open.current === id) show(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the prompt.");
    }
  }

  function change(patch: Partial<MergeBrief>) {
    const next = { ...brief, ...patch };
    setBrief(next);
    setCopied(null);
    setSaving(null);
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = missingFrom(next) ? null : { brief: next, timer: setTimeout(save, SAVE_MS) };
  }

  function toggle(key: "characterAStillId" | "characterBStillId", id: string) {
    change({ [key]: brief[key] === id ? "" : id });
  }

  async function copy() {
    save();
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied("yes");
    } catch {
      promptBox.current?.select();
      setCopied("by hand");
    }
  }

  /** Adds stills to the wall. `forPrompt` is the saved prompt this one was made from. */
  async function add(list: FileList | null, forPrompt: string | null = null) {
    const files = [...(list ?? [])];
    if (!files.length || upload?.busy) return;
    setError(null);
    setUpload({ busy: true, text: "Uploading…" });
    try {
      const ids = await addFiles(files, { seriesId, kind: "still", endpoint: storageEndpoint, publishableKey }, (text) =>
        setUpload({ busy: true, text }),
      );
      // One still back after copying a prompt is that prompt's picture.
      const made = forPrompt ?? (ids.length === 1 && copied && open.current ? open.current : null);
      if (made) {
        const { merge } = (await send("PATCH", `/api/soul-merges/${made}`, { uploadedStillFileId: ids[0] })) as {
          merge: SavedMerge;
        };
        setSaved((all) => all.map((m) => (m.mergeId === made ? merge : m)));
      }
      const count = ids.length === 1 ? "Added 1 still" : `Added ${ids.length} stills`;
      setUpload({ busy: false, text: made ? `${count}, kept with its prompt and ready for posters and collages.` : `${count}.` });
    } catch (err) {
      setUpload(null);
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
                const to = e.target.value;
                show(saved.find((m) => m.seriesId === to) ?? null);
                setSeriesId(to);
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
          there, then add the finished still back here. It can then go on posters and collages, from a cut&apos;s
          Release page.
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
        {openId && !missing && (
          <>
            <button className={lib.ghost} disabled={upload?.busy || saving === "saving"} onClick={() => finished.current?.click()}>
              Add the finished still
            </button>
            <input
              ref={finished}
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              hidden
              onChange={(e) => {
                void add(e.target.files, openId);
                e.target.value = "";
              }}
            />
          </>
        )}
        <p className={lib.muted} role="status">
          {copied === "yes" && "Copied. Paste it into Higgsfield with both stills attached, A first."}
          {copied === "by hand" && "The browser didn't allow copying. The prompt is selected: copy it from there."}
          {!copied && saving === "saving" && "Saving…"}
          {!copied && saving === "saved" && "Saved."}
          {!copied && saving === "failed" && "Not saved. Change something to try again."}
        </p>
        {merges === null ? (
          <p className={lib.error}>Couldn&apos;t load your saved prompts. Reload the page to try again.</p>
        ) : (
          mine.length > 0 && (
            <div className={s.saved}>
              <div className={s.savedHead}>
                <h3>Saved prompts</h3>
                <button onClick={() => show(null)} disabled={openId === null && brief === EMPTY}>
                  Start a new one
                </button>
              </div>
              <ul>
                {mine.map((m) => (
                  <li key={m.mergeId}>
                    <button aria-pressed={m.mergeId === openId} onClick={() => show(m)}>
                      {m.location}
                      <span>
                        {nameOf(m.characterAStillId) ?? "A removed still"} and{" "}
                        {nameOf(m.characterBStillId) ?? "a removed still"}
                        {m.uploadedStillFileId && nameOf(m.uploadedStillFileId) && " · still added"}
                      </span>
                    </button>
                    <button aria-label={`Delete the prompt for ${m.location}`} onClick={() => forget(m.mergeId)}>
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )
        )}
      </section>

      {viewing && <Viewer files={shown} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
