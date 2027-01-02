"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { MODE_INFO, MODES, type Mode } from "@/lib/cuts";
import type { DirectorPage, JobState } from "@/lib/director-data";
import { pixabayLinks, TROPE_LABEL } from "@/lib/free-music";
import type { Kind } from "@/lib/files";
import type { StylePreset, Trope } from "@/schemas/creativeDirector";
import { addFiles } from "../../../library/upload";
import { post } from "../../cut-ui";
import c from "../../cuts.module.css";
import s from "./abc.module.css";

const POLL_MS = 4000;
const TROPES = Object.keys(TROPE_LABEL) as Trope[];
const PACING: Record<StylePreset["pacingStyle"], string> = {
  kinetic_hook: "Fast, hard-hitting opening",
  lingering_emotional: "Long holds on faces",
  rhythmic_montage: "Cut to the music's pulse",
  sharp_banter: "Quick back and forth",
};
const GRADE: Record<StylePreset["lutGrade"], string> = {
  warm_amber_teal: "warm amber and teal",
  golden_halation: "golden glow",
  moody_noir: "moody and dark",
  muted_35mm_grain: "muted, with film grain",
};
const WORKING: Partial<Record<JobState["kind"], string>> = {
  trope: "Claude is naming the trope. Usually under a minute.",
  research: "Claude is looking up what's working for this trope. Usually a few minutes.",
  inspo: "Claude is reading your inspiration. Usually under a minute.",
  variants: "Claude is cutting A, B and C. Usually a few minutes.",
};
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function AbcView({
  cutId,
  seriesId,
  mode,
  songId,
  problem,
  trope: named,
  playbooks,
  madeAt,
  job,
  songs,
  inspoFiles,
  formats,
  researchCeiling,
  tropeCeiling,
  storageEndpoint,
  publishableKey,
}: {
  cutId: string;
  seriesId: string;
  mode: Mode;
  songId: string | null;
  madeAt: string | null;
  storageEndpoint: string;
  publishableKey: string;
} & Pick<
  DirectorPage,
  "problem" | "trope" | "playbooks" | "job" | "songs" | "inspoFiles" | "formats" | "researchCeiling" | "tropeCeiling"
>) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Trope | null>(null);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [opening, setOpening] = useState(songId ?? "");
  const [climax, setClimax] = useState("");
  const [riser, setRiser] = useState("");
  const [url, setUrl] = useState("");
  const [inspoId, setInspoId] = useState("");
  const [format, setFormat] = useState<Mode>(mode);
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{ kind: Kind; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const working = job?.status === "working";

  // While a step runs, have the app check for its answer, then show where things are.
  useEffect(() => {
    if (!working) return;
    let gone = false;
    let asking = false;
    const t = setInterval(async () => {
      if (asking) return;
      asking = true;
      await post(`/api/cuts/${cutId}/director`, { action: "collect" }).catch(() => {});
      asking = false;
      if (!gone) router.refresh();
    }, POLL_MS);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [working, cutId, router]);

  const researched = TROPES.filter((t) => playbooks[t]);
  const trope = chosen ?? named?.trope ?? researched[0] ?? null;
  const found = trope ? playbooks[trope] : undefined;
  const presets = found?.playbook.stylePresets ?? [];
  const preset = presets.find((p) => p.presetId === presetId) ?? presets[0];
  const usable = songs.filter((x) => !x.problem);
  const full = usable.filter((x) => !x.effect);
  const effects = usable.filter((x) => x.effect);
  const waiting = songs.filter((x) => x.problem);
  const firstSong = full.some((x) => x.id === opening) ? opening : "";
  const secondSong = firstSong && climax !== firstSong && full.some((x) => x.id === climax) ? climax : "";
  const plan = formats[format];
  const off = busy || working || Boolean(upload);

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/cuts/${cutId}/director`, body);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function add(kind: "song" | "inspo", list: FileList | null, site?: "pixabay") {
    const files = [...(list ?? [])];
    if (!files.length || upload) return;
    setError(null);
    setUpload({ kind, text: "Uploading…" });
    try {
      const ids = await addFiles(
        files,
        { seriesId, kind, site, endpoint: storageEndpoint, publishableKey },
        (text) => setUpload({ kind, text }),
      );
      if (kind === "inspo") {
        setInspoId(ids[0]);
        setUrl("");
      } else if (!firstSong) setOpening(ids[0]);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The upload stopped. Try again.");
    } finally {
      setUpload(null);
    }
  }

  // A song just added shows up once its beats are found.
  const settling = waiting.some((x) => !x.problem?.startsWith("Its beats couldn't"));
  useEffect(() => {
    if (!settling || working) return;
    const t = setInterval(() => router.refresh(), POLL_MS * 2);
    return () => clearInterval(t);
  }, [settling, working, router]);

  if (problem)
    return (
      <p className={c.paperError} role="alert">
        {problem} <Link href={`/cuts/${cutId}`}>Back to the cut</Link>
      </p>
    );

  return (
    <div className={s.page}>
      <p className={s.lead}>
        Three contrasting cuts from the same safe shots: one that opens cold, one built on feeling, one that stops on the
        cliffhanger.
      </p>
      {madeAt && !working && (
        <p className={s.ready}>
          <Link className={c.primary} href={`/dailies?tab=screening&set=${cutId}`}>
            Watch A, B and C
          </Link>
          <span>Made {new Date(madeAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
        </p>
      )}
      {working && job && (
        <p role="status" className={c.working}>
          <span className={c.dot} aria-hidden="true" />
          {job.retry ? "Claude is fixing its last answer." : WORKING[job.kind]}
        </p>
      )}
      {(error || (job?.status === "failed" && job.error)) && !working && (
        <p role="alert" className={c.paperError}>
          {error ?? job?.error}
        </p>
      )}

      <section className={s.step} aria-labelledby="style-h">
        <h2 id="style-h">Style</h2>
        <div className={s.tropes} role="group" aria-label="Trope">
          {TROPES.map((t) => (
            <button
              key={t}
              aria-pressed={t === trope}
              disabled={off}
              onClick={() => {
                setChosen(t);
                setPresetId(null);
              }}
            >
              {TROPE_LABEL[t]}
            </button>
          ))}
        </div>
        {named && trope === named.trope && <p className={s.hint}>Claude&apos;s pick. {named.why}</p>}
        {!named && (
          <p className={s.hint}>
            <button className={c.paperLink} disabled={off} onClick={() => run({ action: "trope" })}>
              Let Claude choose
            </button>{" "}
            from the shots this cut may show. Up to {formatUsd(tropeCeiling)}, and it researches the trope next if
            it&apos;s new (up to {formatUsd(researchCeiling)}).
          </p>
        )}
        {trope && !found && (
          <div className={c.buttons}>
            <button className={c.primary} disabled={off} onClick={() => run({ action: "research", trope })}>
              Research {TROPE_LABEL[trope].toLowerCase()}
            </button>
            <span className={s.hint}>
              Up to {formatUsd(researchCeiling)}, once. Every later cut with this trope reuses it for free.
            </span>
          </div>
        )}
        {found && (
          <>
            <div className={s.presets} role="radiogroup" aria-label="Style">
              {presets.map((p) => (
                <label key={p.presetId} className={s.preset}>
                  <input
                    type="radio"
                    name="preset"
                    checked={p.presetId === preset?.presetId}
                    disabled={off}
                    onChange={() => setPresetId(p.presetId)}
                  />
                  <b>{p.label}</b>
                  <span>
                    {PACING[p.pacingStyle]}, {GRADE[p.lutGrade]}
                    {p.allowHeartstopperOverlays ? ". One or two drawn accents in B" : ""}
                  </span>
                </label>
              ))}
            </div>
            <details className={s.research}>
              <summary>What the research found</summary>
              <p>{found.playbook.hookPacing}</p>
              <p>{found.playbook.audioDropTiming}</p>
              <ul>
                {found.playbook.visualTrends.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
              {found.sources.length > 0 && (
                <p className={s.hint}>
                  From{" "}
                  {found.sources.map((x, i) => (
                    <span key={x.url}>
                      {i > 0 && ", "}
                      <a href={x.url} target="_blank" rel="noreferrer noopener" title={x.title}>
                        {host(x.url)}
                      </a>
                    </span>
                  ))}
                </p>
              )}
              <p className={s.hint}>
                Researched {new Date(found.researchedAt).toLocaleDateString(undefined, { dateStyle: "medium" })}.{" "}
                <button
                  className={c.paperLink}
                  disabled={off}
                  onClick={() => run({ action: "research", trope, refresh: true })}
                >
                  Research again
                </button>{" "}
                (up to {formatUsd(researchCeiling)})
              </p>
            </details>
          </>
        )}
      </section>

      <section className={s.step} aria-labelledby="music-h">
        <h2 id="music-h">Music</h2>
        {full.length > 0 && (
          <div className={s.fields}>
            <label>
              Opening song
              <select value={firstSong} disabled={off} onChange={(e) => setOpening(e.target.value)}>
                <option value="">No music</option>
                {full.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {firstSong && full.length > 1 && (
              <label>
                Song for the climax
                <select value={secondSong} disabled={off} onChange={(e) => setClimax(e.target.value)}>
                  <option value="">Same song</option>
                  {full
                    .filter((x) => x.id !== firstSong)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {effects.length > 0 && (
              <label>
                Riser into the climax
                <select value={riser} disabled={off} onChange={(e) => setRiser(e.target.value)}>
                  <option value="">None</option>
                  {effects.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {waiting.map((x) => (
          <p key={x.id} className={s.hint} role="status">
            {x.name}: {x.problem}
          </p>
        ))}
        {!firstSong && (
          <p className={s.hint}>
            Need music? Find a free track on Pixabay, download it, then add it here. Search for{" "}
            {pixabayLinks(trope ?? "first_spark", found?.playbook.musicMoods).map((l, i) => (
              <span key={l.url}>
                {i > 0 && ", "}
                <a href={l.url} target="_blank" rel="noreferrer noopener">
                  {l.kind === "effect" ? "a riser sound" : l.label}
                </a>
              </span>
            ))}
            .
          </p>
        )}
        <div className={c.buttons}>
          <FileButton accept=".mp3,.wav,.m4a,.aac" disabled={off} onFiles={(f) => add("song", f, "pixabay")}>
            Add a Pixabay track
          </FileButton>
          <FileButton accept=".mp3,.wav,.m4a,.aac" disabled={off} onFiles={(f) => add("song", f)}>
            Add your own song
          </FileButton>
          {upload?.kind === "song" && (
            <span className={s.hint} role="status">
              {upload.text}
            </span>
          )}
        </div>
      </section>

      <section className={s.step} aria-labelledby="inspo-h">
        <h2 id="inspo-h">Inspiration, if you have some</h2>
        <div className={s.fields}>
          <label>
            Link
            <input
              type="url"
              value={url}
              maxLength={500}
              disabled={off}
              placeholder="https://"
              onChange={(e) => {
                setUrl(e.target.value);
                if (e.target.value) setInspoId("");
              }}
            />
          </label>
          {inspoFiles.length > 0 && (
            <label>
              Or a file
              <select
                value={inspoId}
                disabled={off}
                onChange={(e) => {
                  setInspoId(e.target.value);
                  if (e.target.value) setUrl("");
                }}
              >
                <option value="">None</option>
                {inspoFiles.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <p className={s.hint}>
          A trailer file works best: its cuts are measured. From a link, Claude can only read the page&apos;s words, not
          watch the video.
        </p>
        <div className={c.buttons}>
          <FileButton accept=".mp4,.m4v,.mov,.jpg,.jpeg,.png,.webp" disabled={off} onFiles={(f) => add("inspo", f)}>
            Add a trailer, poster or collage
          </FileButton>
          {upload?.kind === "inspo" && (
            <span className={s.hint} role="status">
              {upload.text}
            </span>
          )}
        </div>
      </section>

      <section className={s.step} aria-labelledby="make-h">
        <h2 id="make-h">Length</h2>
        <div className={s.fields}>
          <label>
            Format
            <select value={format} disabled={off} onChange={(e) => setFormat(e.target.value as Mode)}>
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_INFO[m].label}, {MODE_INFO[m].min} to {MODE_INFO[m].max} s
                </option>
              ))}
            </select>
          </label>
        </div>
        {plan.problem ? (
          <p className={c.paperError}>{plan.problem}</p>
        ) : (
          <div className={c.buttons}>
            <button
              className={found && !madeAt ? c.primary : c.ghost}
              disabled={off || !preset}
              onClick={() =>
                run({
                  action: "variants",
                  format,
                  trope,
                  presetId: preset?.presetId,
                  songIds: [firstSong, secondSong, effects.some((x) => x.id === riser) ? riser : ""].filter(Boolean),
                  inspo: url.trim() ? { url } : inspoId ? { fileId: inspoId } : null,
                })
              }
            >
              Make A, B and C
            </button>
            <span className={s.hint}>
              {preset ? `Up to ${formatUsd(plan.ceiling)}.` : "Choose a trope and research it first."}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}

function FileButton({
  accept,
  disabled,
  onFiles,
  children,
}: {
  accept: string;
  disabled: boolean;
  onFiles: (files: FileList | null) => void;
  children: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={c.ghost} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}
