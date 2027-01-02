"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { formatUsd } from "@/lib/ai-usage";
import { posterSafe, tooSmall, type FontPairing } from "@/lib/key-art";
import type { ReleasePage } from "@/lib/key-art-data";
import { loadPicture, type LoadedMark } from "@/lib/paint";
import { post } from "../../cut-ui";
import c from "../../cuts.module.css";
import { Captions } from "./captions";
import { Collages } from "./collages";
import { Posters } from "./posters";
import s from "./release.module.css";

export type Tab = "posters" | "collages" | "captions";
export type Run = (body: Record<string, unknown>, step?: "director" | "key-art") => Promise<boolean>;
const LABEL: Record<Tab, string> = { posters: "Posters", collages: "Collages", captions: "Captions" };
const POLL_MS = 4000;

export function ReleaseView({
  cutId,
  tab,
  page,
  faces,
}: {
  cutId: string;
  tab: Tab;
  page: ReleasePage;
  faces: Record<FontPairing, string>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markId, setMarkId] = useState(page.markId ?? "");
  const [mark, setMark] = useState<LoadedMark | null>(null);
  const { job, frames, marks } = page;
  const working = job?.status === "working";
  const byId = useMemo(() => new Map(frames.map((f) => [f.id, f])), [frames]);
  const out = frames.filter((f) => f.keptOut).length;
  // Only frames that can end up on something: sharp, without words, and not left out.
  const pickable = frames.filter((f) => !f.keptOut && posterSafe(f));
  const small = pickable.filter(tooSmall);

  // While Claude works, have the app check for its answer, then show where things are.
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

  const chosen = marks.find((m) => m.id === markId) ?? null;
  useEffect(() => {
    if (!chosen?.logo_url) return;
    let live = true;
    loadPicture(`mark:${chosen.id}`, chosen.logo_url).then(
      (image) => {
        if (live)
          setMark({
            image,
            width: chosen.width_px,
            height: chosen.height_px,
            size_pct: chosen.size_pct,
            opacity_pct: chosen.opacity_pct,
            placement: chosen.placement,
          });
      },
      (err: Error) => live && setError(err.message),
    );
    return () => {
      live = false;
    };
    // The watermark's signed address changes on every refresh; the logo itself doesn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen?.id, chosen?.size_pct, chosen?.opacity_pct, chosen?.placement]);

  const run: Run = async (body, step = "key-art") => {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/cuts/${cutId}/${step}`, body);
      router.refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const off = busy || working;
  const shared = { page, byId, mark, off, run, onError: setError };
  return (
    <div className={s.page}>
      <nav className={s.tabs} aria-label="Release">
        {(Object.keys(LABEL) as Tab[]).map((t) => (
          <Link key={t} href={`/cuts/${cutId}/release?tab=${t}`} scroll={false} aria-current={t === tab ? "page" : undefined}>
            {LABEL[t]}
          </Link>
        ))}
      </nav>

      {page.problem && (
        <p className={c.paperError} role="alert">
          {page.problem} <Link href={`/cuts/${cutId}`}>Back to the cut</Link>
        </p>
      )}
      {working && job && (
        <p role="status" className={c.working}>
          <span className={c.dot} aria-hidden="true" />
          {job.retry
            ? "Claude is fixing its last answer."
            : job.kind === "frames"
              ? "Claude is looking at the frames. Usually a few minutes."
              : "Claude is writing the captions. Usually under a minute."}
        </p>
      )}
      {(error || (job?.status === "failed" && job.error)) && !working && (
        <p role="alert" className={c.paperError}>
          {error ?? job?.error}
        </p>
      )}

      {tab !== "captions" && !page.problem && (
        <section className={s.pool} aria-label="Frames">
          {page.wanted > 0 ? (
            <div className={c.buttons}>
              <button
                className={frames.length ? c.ghost : c.primary}
                disabled={off}
                onClick={() => run({ action: "frames" }, "director")}
              >
                {frames.length ? `Look at ${page.wanted} new ${page.wanted === 1 ? "frame" : "frames"}` : "Find the best frames"}
              </button>
              <span className={s.hint}>
                Claude looks at {page.wanted} {page.wanted === 1 ? "frame" : "frames"} from your safe shots and Dailies
                stills, once. Up to {formatUsd(page.lookCeiling)}. Every poster and collage after that is free.
              </span>
            </div>
          ) : (
            !frames.length && <p className={s.hint}>None of this cut&apos;s frames can be used yet. Add stills in Dailies.</p>
          )}
          {frames.length > 0 && (
            <details className={s.frames}>
              <summary>
                {frames.length - out} frames to choose from{out > 0 && `, ${out} left out by you`}
              </summary>
              <ul>
                {frames.map((f) => (
                  <li key={f.id} data-out={f.keptOut || undefined}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived private link */}
                    <img src={f.url} alt={f.name} crossOrigin="anonymous" loading="lazy" />
                    <span title={f.name}>{f.made ? "Soul Cinema" : f.name}</span>
                    <button
                      className={c.paperLink}
                      disabled={off}
                      aria-label={f.keptOut ? `Use ${f.name}` : `Leave out ${f.name}`}
                      onClick={() => run({ action: "keep", frame: f.id, out: !f.keptOut })}
                    >
                      {f.keptOut ? "Use it" : "Leave out"}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {small.length > 0 && (
            <p className={s.warning} role="note">
              <b>
                {small.length === pickable.length
                  ? "These frames are too small for sharp posters and collages."
                  : `${small.length} of ${pickable.length} frames are too small for sharp posters and collages.`}
              </b>{" "}
              The smallest is {Math.min(...small.map((f) => f.width))} pixels wide, and the finished pictures are 1080 or more. Upload
              a larger episode video or larger stills, without a watermark.
            </p>
          )}
          {marks.length > 0 ? (
            <label className={s.inline}>
              Watermark
              <select value={chosen?.id ?? ""} onChange={(e) => setMarkId(e.target.value)}>
                {marks.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className={c.paperError}>
              No watermark yet, so nothing can be saved. <Link href="/settings">Add your logo in Settings</Link>
            </p>
          )}
        </section>
      )}

      {tab === "posters" && <Posters {...shared} faces={faces} />}
      {tab === "collages" && <Collages {...shared} />}
      {tab === "captions" && <Captions page={page} off={off} run={run} cutId={cutId} />}
    </div>
  );
}
