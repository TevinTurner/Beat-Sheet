"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { STORAGE_LIMIT_BYTES, storedBytes, type Attention } from "@/lib/attention";
import { KIND_LABEL, formatBytes, type Kind } from "@/lib/files";
import { IdleGuard } from "../library/idle-guard";
import type { LibraryData } from "../library/library";
import { Viewer } from "../library/viewer";
import { StageTrack } from "../library/stage-track";
import { KindIcon } from "../library/tile";
import { episodeProgress, formatDay, nextStepHref } from "@/lib/stages";
import { Tabs } from "../tabs";
import lib from "../library/library.module.css";
import s from "./home.module.css";

function when(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "today";
  if (d.toDateString() === yesterday.toDateString()) return "yesterday";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** "2 of 3 episodes posted · last Dec 28, 2026" */
function postedLine(days: (string | null)[]): string {
  const posted = days.filter((d): d is string => Boolean(d)).sort();
  const base = `${posted.length} of ${days.length} ${days.length === 1 ? "episode" : "episodes"} posted`;
  return posted.length ? `${base} · last ${formatDay(posted[posted.length - 1])}` : base;
}

/** The first screen after sign-in: series, recent files, storage, and anything that needs fixing. */
export function Home({ data, loadError, items }: { data: LibraryData; loadError: boolean; items: Attention[] }) {
  const [viewing, setViewing] = useState<string | null>(null);
  const ready = useMemo(() => data.files.filter((f) => f.status === "ready"), [data.files]);
  // A watermarked copy shows the same picture as its original, so only originals are listed.
  const recent = ready.filter((f) => !f.source_file_id).slice(0, 5);
  const used = data.storage?.used ?? storedBytes(data.files);
  const share = used / STORAGE_LIMIT_BYTES;

  // Every episode with files, in series, season and episode order, with where it is.
  const eps = data.series.flatMap((series) =>
    data.seasons
      .filter((x) => x.series_id === series.id)
      .flatMap((season) =>
        data.episodes
          .filter((e) => e.season_id === season.id && data.files.some((f) => f.episode_id === e.id))
          .map((episode) => ({ series, season, episode, progress: episodeProgress(episode, data.files) })),
      ),
  );
  const upNext = eps.filter((e) => e.progress.at !== "done").slice(0, 5);
  // "Make a teaser" starts from the most recently uploaded episode video.
  const latestVideo = ready.find((f) => f.kind === "episode" && !f.source_file_id && f.episode_id);
  const teaserHref = latestVideo ? `/cuts/new?episode=${latestVideo.episode_id}` : "/library?add=1";

  const cards = data.series.map((series) => {
    const files = data.files.filter((f) => f.series_id === series.id && f.status !== "rejected");
    const seasons = data.seasons.filter((x) => x.series_id === series.id).map((x) => x.number);
    // Count the originals that finished uploading: watermarked copies and unfinished uploads aren't extra episodes.
    const originals = files.filter((f) => f.status === "ready" && !f.source_file_id);
    // The same two parts as the series page: its kit, then its episodes.
    const script = originals.find((f) => f.kind === "script" && !f.season_id);
    const notes = script ? data.storyNotes?.find((n) => n.file_id === script.id) : undefined;
    const songs = originals.filter((f) => f.kind === "song").length;
    const loose = originals.filter((f) => f.kind === "still" && f.season_id && !f.episode_id).length;
    const kit = [
      script ? (notes?.status === "done" ? "Script, story notes ✓" : "Script") : "No script yet",
      songs > 0 && plural(songs, "song"),
      loose > 0 && plural(loose, "season still"),
    ].filter((x): x is string => Boolean(x));
    return {
      series,
      seasons,
      kit,
      bytes: files.reduce((sum, f) => sum + f.size_bytes, 0),
      latest: files[0]?.created_at ?? null,
      frames: files
        .filter((f) => !f.source_file_id)
        .slice(0, 4)
        .map((f) => ({ kind: f.kind, url: f.thumb_url ?? null })),
      episodes: eps.filter((e) => e.series.id === series.id),
    };
  });

  return (
    <div className={s.page}>
      <Tabs current="Home" />
      <header className={s.top}>
        <Image src="/beat-sheet-lockup.svg" alt="Beat Sheet" width={150} height={39} className={s.mark} priority />
        <form action="/auth/signout" method="post" className={s.signout}>
          <button type="submit" className={lib.ghost}>
            Sign out
          </button>
        </form>
        <PhoneMenu />
      </header>

      <main className={s.main}>
        <h1 className={s.srOnly}>Home</h1>
        <div className={s.start}>
          <Link href={teaserHref} className={s.make}>
            <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true" className={s.makeIcon}>
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>
              <span className={s.makeTitle}>Make a teaser</span>
              <span className={s.makeLine}>
                {latestVideo
                  ? "From your latest episode. The first cut lands on the beat, with the ending held back."
                  : "Upload an episode first. Its shots and dialogue are found for you."}
              </span>
            </span>
          </Link>
          <div className={s.quick}>
            <Link href="/library?add=1" className={s.quickCard}>
              <b>Upload files</b>
              <span>Episodes, songs and stills, all at once</span>
            </Link>
            <Link href="/watermark" className={s.quickCard}>
              <b>Watermark</b>
              <span>The studio&apos;s logo, kept clear of faces</span>
            </Link>
          </div>
        </div>

        {loadError && (
          <p className={lib.error} role="alert">
            Some of your files couldn&apos;t be loaded. Refresh to try again.
          </p>
        )}

        <div className={s.grid}>
          <div className={s.col}>
            {upNext.length > 0 && (
              <section aria-labelledby="next-h" className={s.oNext}>
                <div className={s.sectionHead}>
                  <h2 id="next-h" className={s.h2}>
                    Up next
                  </h2>
                </div>
                <ul className={s.next}>
                  {upNext.map(({ series, season, episode, progress }) => (
                    <li key={episode.id}>
                      <Link href={nextStepHref(episode.id, progress)} className={s.nextRow}>
                        <span className={s.nextName}>
                          <b>
                            Episode {episode.number}
                            {episode.title ? `: ${episode.title}` : ""}
                          </b>
                          <span className={lib.muted}>
                            {series.title} · Season {season.number}
                          </span>
                        </span>
                        <StageTrack progress={progress} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="series-h" className={s.oSeries}>
              <div className={s.sectionHead}>
                <h2 id="series-h" className={s.h2}>
                  Your series
                </h2>
                {cards.length > 0 && (
                  <Link href="/library" className={s.more}>
                    All series →
                  </Link>
                )}
              </div>
              <div className={s.series}>
                {cards.map((c) => (
                  <Link key={c.series.id} href={`/library?series=${c.series.id}`} className={s.card}>
                    <span className={s.frames} aria-hidden="true">
                      {[0, 1, 2, 3].map((i) => (
                        <span key={i} className={`${s.frame} ${s[`t_${c.frames[i]?.kind ?? "none"}`] ?? ""}`}>
                          {c.frames[i]?.url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={c.frames[i].url!} alt="" loading="lazy" className={s.frameImg} />
                          ) : (
                            c.frames[i] && <KindIcon kind={c.frames[i].kind} className={s.kindIcon} />
                          )}
                        </span>
                      ))}
                    </span>
                    <span className={s.cardBody}>
                      <span className={s.cardTitle}>{c.series.title}</span>
                      {c.series.description && <span className={s.cardDescription}>{c.series.description}</span>}
                      <span className={lib.muted}>
                        {[
                          c.seasons.length ? c.seasons.map((n) => `Season ${n}`).join(", ") : "No seasons yet",
                          c.latest ? `added ${when(c.latest)}` : null,
                          c.bytes ? formatBytes(c.bytes) : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className={s.part}>
                        <b>Kit</b> <span>{c.kit.join(" · ")}</span>
                      </span>
                      <span className={s.part}>
                        <b>Episodes</b>{" "}
                        <span className={c.episodes.length ? s.posted : undefined}>
                          {c.episodes.length
                            ? postedLine(c.episodes.map((e) => e.episode.posted_on ?? null))
                            : "None yet"}
                        </span>
                      </span>
                    </span>
                  </Link>
                ))}
                <Link href="/library?add=1" className={s.newSeries}>
                  + New series
                  <span className={lib.muted}>Add its first files</span>
                </Link>
              </div>
            </section>

            <section aria-labelledby="recent-h" className={s.oRecent}>
              <div className={s.sectionHead}>
                <h2 id="recent-h" className={s.h2}>
                  Recently added
                </h2>
                {ready.length > 0 && (
                  <Link href="/library?view=all" className={s.more}>
                    See all →
                  </Link>
                )}
              </div>
              {recent.length === 0 ? (
                <p className={lib.muted}>Nothing yet. Add an episode, stills or the series script to get started.</p>
              ) : (
                <ul className={s.recent}>
                  {recent.map((f) => (
                    <li key={f.id}>
                      <button className={s.file} onClick={() => setViewing(f.id)}>
                        <span className={`${s.thumb} ${s[`t_${f.kind}`] ?? ""}`}>
                          {f.thumb_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={f.thumb_url} alt="" loading="lazy" className={s.thumbImg} />
                          ) : (
                            <KindIcon kind={f.kind} className={s.kindIcon} />
                          )}
                          <span className={s.kind}>{KIND_LABEL[f.kind as Kind] ?? f.kind}</span>
                          {f.kind === "episode" && (
                            <span className={s.play} aria-hidden="true">
                              ▶
                            </span>
                          )}
                        </span>
                        <span className={s.name} title={f.original_name}>
                          {f.original_name}
                        </span>
                        <span className={s.meta}>
                          {formatBytes(f.size_bytes)} · {when(f.created_at)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className={s.side}>
            {items.length > 0 && <NeedsAttention items={items} />}
            <section className={`${s.panel} ${s.oStorage}`} aria-labelledby="storage-h">
              <h2 id="storage-h" className={s.h2}>
                Storage
              </h2>
              <div
                className={s.bar}
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(share * 100)}
                aria-label="Storage used"
              >
                <i
                  style={{ width: `${Math.min(100, share * 100)}%` }}
                  className={share >= 0.95 ? s.barFull : share >= 0.8 ? s.barLow : ""}
                />
              </div>
              <p className={s.big}>
                {formatBytes(used)} <span className={lib.muted}>of {formatBytes(STORAGE_LIMIT_BYTES)}</span>
              </p>
              <p className={lib.muted}>
                Everything you&apos;ve uploaded, including watermarked copies and files in Recently deleted. A finished
                episode is often 30 to 50 MB, so roughly 20 to 30 episodes fit.
              </p>
            </section>
          </aside>
        </div>
      </main>

      <IdleGuard busy={false} />
      {viewing && <Viewer files={recent} startId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function NeedsAttention({ items }: { items: Attention[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(fileId: string) {
    setBusy(fileId);
    setError(null);
    const res = await fetch(`/api/files/${fileId}`, { method: "DELETE" });
    setBusy(null);
    if (!res.ok) setError("Couldn't remove it. Try again.");
    else router.refresh();
  }

  return (
    <section className={`${s.panel} ${s.attention}`} aria-labelledby="attention-h">
      <h2 id="attention-h" className={s.h2}>
        Needs attention <span className={s.count}>{items.length}</span>
      </h2>
      {error && (
        <p className={lib.error} role="alert">
          {error}
        </p>
      )}
      <ul className={s.items}>
        {items.map((item) => {
          switch (item.type) {
            case "stuck":
              return (
                <li key={`stuck-${item.fileId}`} className={s.item}>
                  <b className={s.itemName}>{item.name}</b>
                  <span className={lib.muted}>
                    This upload stopped before it finished. Remove it, then add the file again.
                  </span>
                  <button className={lib.link} onClick={() => remove(item.fileId)} disabled={busy === item.fileId}>
                    {busy === item.fileId ? "Removing…" : "Remove"}
                  </button>
                </li>
              );
            case "rejected":
              return (
                <li key={`rejected-${item.fileId}`} className={s.item}>
                  <b className={s.itemName}>{item.name}</b>
                  <span className={lib.muted}>Refused: {item.reason}</span>
                  <button className={lib.link} onClick={() => remove(item.fileId)} disabled={busy === item.fileId}>
                    {busy === item.fileId ? "Removing…" : "Remove"}
                  </button>
                </li>
              );
            case "storage":
              return (
                <li key="storage" className={`${s.item} ${item.level === "full" ? s.itemBad : ""}`}>
                  <b>{item.level === "full" ? "Storage is almost full" : "Storage is running low"}</b>
                  <span className={lib.muted}>
                    {formatBytes(item.used)} of {formatBytes(item.limit)} used.{" "}
                    {item.level === "full"
                      ? "New uploads may be refused. Delete files you don't need, or move to Supabase Pro."
                      : `${formatBytes(item.limit - item.used)} left.`}
                  </span>
                </li>
              );
            case "noScript":
              return (
                <li key={`script-${item.seasonId}`} className={s.item}>
                  <b>{item.label} has no script</b>
                  <span className={lib.muted}>
                    The AI reads the script to find each episode&apos;s turning points and what promos must never show.
                  </span>
                  <Link className={lib.link} href={`/library?series=${item.seriesId}&add=1`}>
                    Add the script
                  </Link>
                </li>
              );
            case "noNumber":
              return <NumberItem key={`number-${item.fileId}`} item={item} />;
          }
        })}
      </ul>
    </section>
  );
}

function NumberItem({ item }: { item: Extract<Attention, { type: "noNumber" }> }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/files/${item.fileId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ episode: Number(value) }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setError(json.error ?? "Couldn't save the number. Try again.");
    else router.refresh();
  }

  const id = `ep-${item.fileId}`;
  return (
    <li className={s.item}>
      <b className={s.itemName}>{item.name}</b>
      <span className={lib.muted}>
        Filed in {item.seasonLabel} without an episode number, so it won&apos;t sort into place.
      </span>
      <form className={s.numberForm} onSubmit={save}>
        <label htmlFor={id} className={lib.muted}>
          Episode
        </label>
        <input
          id={id}
          className={`${lib.input} ${s.numberInput}`}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={3}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button className={lib.ghost} disabled={!value || busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </form>
      {error && (
        <span id={`${id}-error`} className={lib.bad} role="alert">
          {error}
        </span>
      )}
    </li>
  );
}

/** On a phone, Sign out sits behind a menu button; the main sections are in the bottom tab bar. */
function PhoneMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div className={s.phoneMenu}>
      <button
        ref={button}
        className={lib.menuButton}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="home-menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true" className={lib.burger} />
      </button>
      {open && (
        <div id="home-menu" ref={panel} className={s.menuPanel}>
          <form action="/auth/signout" method="post">
            <button type="submit" className={lib.ghost}>
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
