"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import {
  KIND_LABEL,
  KINDS,
  LIMITS,
  MAX_BATCH,
  MAX_FILE_BYTES,
  formatBytes,
  guessEpisode,
  guessKind,
  guessSeason,
  mimeFromName,
  type Kind,
} from "@/lib/files";
import { sendFile, type Prepared } from "./upload";
import { Tabs } from "../tabs";
import { IdleGuard } from "./idle-guard";
import { EditDialog } from "./edit-dialog";
import { Viewer, downloadFile } from "./viewer";
import { FileMenu } from "./file-menu";
import s from "./library.module.css";

type Series = { id: string; title: string; description: string | null };
type Season = { id: string; series_id: string; number: number };
type Episode = { id: string; season_id: string; number: number; title: string | null; synopsis: string | null };
type Folder = { id: string; name: string };
type FileRow = {
  id: string;
  kind: string;
  series_id: string | null;
  season_id: string | null;
  episode_id: string | null;
  folder_id: string | null;
  original_name: string;
  size_bytes: number;
  status: string;
  reject_reason: string | null;
  note: string | null;
  thumb_url?: string | null;
  source_file_id?: string | null;
  created_at: string;
};
export type LibraryData = {
  series: Series[];
  seasons: Season[];
  episodes: Episode[];
  folders: Folder[];
  files: FileRow[];
};

type Editing = { type: "series" | "episode" | "file"; id: string };
export type View =
  | { type: "all" }
  | { type: "logos" }
  | { type: "series"; id: string }
  | { type: "folder"; id: string };
type Pending = { file: File; kind: Kind | ""; episode: string; problem: string | null };
type Job = {
  key: string;
  file: File;
  prepared: Prepared;
  progress: number;
  state: "waiting" | "sending" | "checking" | "done" | "failed";
  message?: string;
};

async function postJson<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
  return json as T;
}

function problemWith(file: File): string | null {
  if (!mimeFromName(file.name)) return "Beat Sheet doesn't take this type of file.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_FILE_BYTES) return `Over ${formatBytes(MAX_FILE_BYTES)}, the limit for now.`;
  return null;
}

export function Library({
  data,
  loadError,
  start = null,
  openPicker = false,
  storageEndpoint,
  publishableKey,
}: {
  data: LibraryData;
  loadError: boolean;
  start?: View | null;
  openPicker?: boolean;
  storageEndpoint: string;
  publishableKey: string;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(
    start ?? (data.series[0] ? { type: "series", id: data.series[0].id } : { type: "all" }),
  );
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending[] | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [naming, setNaming] = useState<"series" | "folder" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState<{ ids: string[]; id: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<FileRow | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);

  // The side menu becomes a slide-in panel in narrow windows. Esc closes it; focus moves in and back.
  useEffect(() => {
    if (!menuOpen) return;
    nav.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  function go(next: View) {
    setView(next);
    setMenuOpen(false);
  }

  function startNaming(kind: "series" | "folder") {
    setMenuOpen(false);
    setNaming(kind);
  }
  const picker = useRef<HTMLInputElement>(null);

  // From Home's Add files: open the file picker straight away where the browser allows it
  // (some only open it on a click on this page), then tidy the address.
  useEffect(() => {
    if (!openPicker) return;
    picker.current?.click();
    router.replace("/library", { scroll: false });
  }, [openPicker, router]);

  const seriesTitle = (id: string | null) => data.series.find((x) => x.id === id)?.title;
  const seasonOf = (id: string | null) => data.seasons.find((x) => x.id === id);
  const episodeOf = (id: string | null) => data.episodes.find((x) => x.id === id);

  const visible = useMemo(() => {
    switch (view.type) {
      case "all":
        return data.files;
      case "logos":
        return data.files.filter((f) => f.kind === "logo");
      case "series":
        return data.files.filter((f) => f.series_id === view.id);
      case "folder":
        return data.files.filter((f) => f.folder_id === view.id);
    }
  }, [data.files, view]);

  function openFiling(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length) return;
    if (files.length > MAX_BATCH) {
      setNotice(`Up to ${MAX_BATCH} files at a time. Try a smaller batch.`);
      return;
    }
    setNotice(null);
    setPending(
      files.map((file) => ({
        file,
        kind: guessKind(file.name) ?? "",
        episode: guessEpisode(file.name)?.toString() ?? "",
        problem: problemWith(file),
      })),
    );
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    openFiling(e.dataTransfer.files);
  }

  async function runJob(job: Job) {
    const update = (patch: Partial<Job>) =>
      setJobs((all) => all.map((j) => (j.key === job.key ? { ...j, ...patch } : j)));
    try {
      update({ state: "sending", message: undefined });
      await sendFile(job.file, job.prepared, storageEndpoint, publishableKey, (p) => update({ progress: p }));
      update({ state: "checking", progress: 1 });
      const result = await postJson<{ status: string; reason?: string }>(
        `/api/uploads/${job.prepared.id}/complete`,
        {},
      );
      if (result.status === "ready") update({ state: "done" });
      else update({ state: "failed", message: result.reason ?? "The file was refused." });
    } catch (err) {
      update({ state: "failed", message: err instanceof Error ? friendly(err.message) : "The upload stopped." });
    }
  }

  async function runAll(list: Job[]) {
    const queue = [...list];
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (queue.length) await runJob(queue.shift()!);
    });
    await Promise.all(workers);
    router.refresh();
    // Thumbnails arrive a few seconds after an upload; look again twice so they appear on their own.
    setTimeout(() => router.refresh(), 8000);
    setTimeout(() => router.refresh(), 25000);
  }

  async function startUpload(form: { seriesId: string; newTitle: string; season: string; folderId: string }) {
    if (!pending) return;
    const usable = pending.filter((p) => !p.problem);
    let seriesId = form.seriesId;
    if (seriesId === "new") {
      const made = await postJson<Series>("/api/series", { title: form.newTitle });
      seriesId = made.id;
      setView({ type: "series", id: made.id });
    }
    const prepared = await postJson<{ items: Prepared[] }>("/api/uploads", {
      seriesId: seriesId || null,
      season: form.season || null,
      folderId: form.folderId || null,
      items: usable.map((p) => ({ name: p.file.name, size: p.file.size, kind: p.kind, episode: p.episode || null })),
    });
    const newJobs: Job[] = prepared.items.map((item, i) => ({
      key: item.id,
      file: usable[i].file,
      prepared: item,
      progress: 0,
      state: "waiting",
    }));
    setPending(null);
    setJobs((all) => [...newJobs, ...all.filter((j) => j.state !== "done")]);
    router.refresh();
    void runAll(newJobs);
  }

  async function createSeries(title: string) {
    const made = await postJson<Series>("/api/series", { title });
    setNaming(null);
    setView({ type: "series", id: made.id });
    router.refresh();
  }

  async function createFolder(name: string) {
    const made = await postJson<Folder>("/api/folders", { name });
    setNaming(null);
    setView({ type: "folder", id: made.id });
    router.refresh();
  }

  async function moveFile(id: string, folderId: string) {
    try {
      await postJson(`/api/files/${id}`, { folderId: folderId || null }, "PATCH");
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't move the file.");
    }
  }

  function openFile(f: FileRow, list: FileRow[]) {
    setViewing({ ids: list.filter((x) => x.status === "ready").map((x) => x.id), id: f.id });
  }

  function deleteFile(f: FileRow) {
    setDeleting(f);
  }

  async function confirmDelete(f: FileRow) {
    const res = await fetch(`/api/files/${f.id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json.error ?? "Couldn't delete the file. Try again.");
    }
    setDeleting(null);
    router.refresh();
  }

  const title =
    view.type === "all"
      ? "All files"
      : view.type === "logos"
        ? "Logos"
        : view.type === "series"
          ? (seriesTitle(view.id) ?? "Series")
          : (data.folders.find((f) => f.id === view.id)?.name ?? "Folder");

  const layout = useSyncExternalStore(subscribeLayout, readLayout, () => "list" as Layout);
  const rowActions: RowActions = {
    folders: data.folders,
    layout,
    onMove: moveFile,
    onDelete: deleteFile,
    onOpen: openFile,
    onEdit: (f) => setEditing({ type: "file", id: f.id }),
    onDownload: (f) =>
      void downloadFile(f.id).catch((err) =>
        setNotice(err instanceof Error ? err.message : "Couldn't download the file."),
      ),
    onWatermark: (f) => router.push(`/watermark?files=${f.id}`),
  };

  const logoCount = data.files.filter((f) => f.kind === "logo").length;
  const activeJobs = jobs.filter((j) => j.state !== "done");
  const doneCount = jobs.filter((j) => j.state === "done").length;

  return (
    <div className={s.app}>
      <header className={s.top}>
        <button
          ref={menuButton}
          className={s.menuButton}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="library-nav"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span aria-hidden="true" className={s.burger} />
        </button>
        <Image src="/beat-sheet-lockup.svg" alt="Beat Sheet" width={150} height={39} className={s.mark} />
        <Tabs current="Library" />
        <form action="/auth/signout" method="post" className={s.signout}>
          <button type="submit" className={s.ghost}>
            Sign out
          </button>
        </form>
      </header>

      {menuOpen && <div className={s.navScrim} onClick={() => setMenuOpen(false)} aria-hidden="true" />}
      <nav id="library-nav" ref={nav} className={`${s.side} ${menuOpen ? s.sideOpen : ""}`} aria-label="Library">
        <button className={view.type === "all" ? s.navOn : s.nav} onClick={() => go({ type: "all" })}>
          All files <span className={s.count}>{data.files.length}</span>
        </button>
        {/* Logos live outside any series; shown once there is one (the watermark station uses them in milestone 2). */}
        {(logoCount > 0 || view.type === "logos") && (
          <button className={view.type === "logos" ? s.navOn : s.nav} onClick={() => go({ type: "logos" })}>
            Logos <span className={s.count}>{logoCount}</span>
          </button>
        )}

        <div className={s.group}>
          <span className={s.groupLabel}>Series</span>
          <button className={s.add} onClick={() => startNaming("series")} aria-label="New series">
            + New
          </button>
        </div>
        {data.series.length === 0 && <p className={s.hint}>No series yet.</p>}
        {data.series.map((x) => (
          <button
            key={x.id}
            className={view.type === "series" && view.id === x.id ? s.navOn : s.nav}
            onClick={() => go({ type: "series", id: x.id })}
          >
            {x.title} <span className={s.count}>{data.files.filter((f) => f.series_id === x.id).length}</span>
          </button>
        ))}

        <div className={s.group}>
          <span className={s.groupLabel}>Folders</span>
          <button className={s.add} onClick={() => startNaming("folder")} aria-label="New folder">
            + New
          </button>
        </div>
        {data.folders.length === 0 && <p className={s.hint}>No folders yet.</p>}
        {data.folders.map((x) => (
          <button
            key={x.id}
            className={view.type === "folder" && view.id === x.id ? s.navOn : s.nav}
            onClick={() => go({ type: "folder", id: x.id })}
          >
            {x.name} <span className={s.count}>{data.files.filter((f) => f.folder_id === x.id).length}</span>
          </button>
        ))}

        {/* On a phone, Sign out lives here instead of the top bar. */}
        <form action="/auth/signout" method="post" className={s.navSignout}>
          <button type="submit" className={s.ghost}>
            Sign out
          </button>
        </form>
      </nav>

      <main
        className={`${s.main} ${dragging ? s.dragging : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setDragging(false);
        }}
        onDrop={onDrop}
      >
        <div className={s.head}>
          <div className={s.headText}>
            <div className={s.titleRow}>
              <h1 className={s.h1}>{title}</h1>
              {view.type === "series" && (
                <EditButton onClick={() => setEditing({ type: "series", id: view.id })} label="Edit series" />
              )}
            </div>
            {view.type === "series" && data.series.find((x) => x.id === view.id)?.description && (
              <p className={s.description}>{data.series.find((x) => x.id === view.id)!.description}</p>
            )}
          </div>
          <div className={s.tools}>
            <div className={s.seg} role="group" aria-label="Show files as">
              <button aria-pressed={layout === "list"} onClick={() => writeLayout("list")} title="List">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                <span className={s.srOnly}>List</span>
              </button>
              <button aria-pressed={layout === "grid"} onClick={() => writeLayout("grid")} title="Grid">
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <rect x="4" y="4" width="7" height="7" rx="1" />
                  <rect x="13" y="4" width="7" height="7" rx="1" />
                  <rect x="4" y="13" width="7" height="7" rx="1" />
                  <rect x="13" y="13" width="7" height="7" rx="1" />
                </svg>
                <span className={s.srOnly}>Grid</span>
              </button>
            </div>
            <button className={s.primary} onClick={() => picker.current?.click()}>
              Add files
            </button>
          </div>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept=".mp4,.m4v,.mov,.jpg,.jpeg,.png,.webp,.mp3,.wav,.m4a,.aac,.fountain,.txt"
            onChange={(e) => {
              if (e.target.files) openFiling(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {loadError && (
          <p className={s.error} role="alert">
            The library didn&apos;t load completely. Refresh the page to try again.
          </p>
        )}
        {notice && (
          <p className={s.error} role="alert">
            {notice}{" "}
            <button className={s.link} onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </p>
        )}

        {(activeJobs.length > 0 || doneCount > 0) && (
          <section className={s.queue} aria-live="polite" aria-label="Uploads">
            <h2 className={s.h2}>Uploads {doneCount > 0 && <span className={s.muted}>· {doneCount} filed</span>}</h2>
            {activeJobs.map((j) => (
              <div key={j.key} className={s.job}>
                <span className={s.jobName}>{j.file.name}</span>
                {j.state === "failed" ? (
                  <>
                    <span className={s.bad}>{j.message}</span>
                    <button className={s.link} onClick={() => void runJob(j).then(() => router.refresh())}>
                      Try again
                    </button>
                  </>
                ) : (
                  <>
                    <span className={s.bar}>
                      <span style={{ width: `${Math.round(j.progress * 100)}%` }} />
                    </span>
                    <span className={s.muted}>
                      {j.state === "waiting"
                        ? "Waiting"
                        : j.state === "checking"
                          ? "Checking"
                          : `${Math.round(j.progress * 100)}%`}
                    </span>
                  </>
                )}
              </div>
            ))}
            {activeJobs.length === 0 && (
              <button className={s.link} onClick={() => setJobs([])}>
                Clear
              </button>
            )}
          </section>
        )}

        {visible.length === 0 ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>Nothing here yet.</p>
            <p className={s.muted}>
              Drop episodes, the season script, a song or stills anywhere on this page, or choose <b>Add files</b>. Up
              to {MAX_BATCH} at a time, {formatBytes(MAX_FILE_BYTES)} each for now.
            </p>
          </div>
        ) : view.type === "series" ? (
          <SeriesView
            files={visible}
            seasons={data.seasons.filter((x) => x.series_id === view.id)}
            episodes={data.episodes}
            {...rowActions}
            onEditEpisode={(ep) => setEditing({ type: "episode", id: ep.id })}
          />
        ) : (
          <FileList
            files={visible}
            describe={(f) =>
              [
                seriesTitle(f.series_id),
                seasonOf(f.season_id) && `S${seasonOf(f.season_id)!.number}`,
                episodeOf(f.episode_id) && `E${episodeOf(f.episode_id)!.number}`,
              ]
                .filter(Boolean)
                .join(" · ")
            }
            {...rowActions}
          />
        )}

        {dragging && <div className={s.dropHint}>Drop to add to the library</div>}
      </main>

      {naming === "series" && (
        <NameDialog
          title="New series"
          label="Series name"
          placeholder="Production No. 001"
          hint="Seasons and episodes are added as you upload."
          maxLength={120}
          taken={data.series.map((x) => x.title)}
          action="Create series"
          onCancel={() => setNaming(null)}
          onSave={createSeries}
        />
      )}
      {naming === "folder" && (
        <NameDialog
          title="New folder"
          label="Folder name"
          placeholder="Press stills"
          hint="Folders hold anything you like, alongside the series it belongs to."
          maxLength={80}
          taken={data.folders.map((x) => x.name)}
          action="Create folder"
          onCancel={() => setNaming(null)}
          onSave={createFolder}
        />
      )}

      <IdleGuard busy={jobs.some((j) => j.state === "waiting" || j.state === "sending" || j.state === "checking")} />
      {deleting && <DeleteDialog file={deleting} onCancel={() => setDeleting(null)} onDelete={confirmDelete} />}
      {viewing && (
        <Viewer
          files={viewing.ids.map((id) => data.files.find((f) => f.id === id)).filter((f) => f !== undefined)}
          startId={viewing.id}
          onClose={() => setViewing(null)}
          onEdit={(id) => setEditing({ type: "file", id })}
        />
      )}
      {editing && <Editor editing={editing} data={data} onDone={() => setEditing(null)} />}
      {pending && (
        <Filing
          pending={pending}
          setPending={setPending}
          series={data.series}
          folders={data.folders}
          defaultSeriesId={view.type === "series" ? view.id : (data.series[0]?.id ?? "new")}
          defaultFolderId={view.type === "folder" ? view.id : ""}
          onCancel={() => setPending(null)}
          onUpload={startUpload}
        />
      )}
    </div>
  );
}

function friendly(message: string): string {
  if (/413|too large|exceeded/i.test(message)) return "The file is too large.";
  if (/401|403|signature|jwt|expired/i.test(message)) return "The upload link ran out. Add the file again.";
  if (/network|failed to fetch|offline/i.test(message))
    return "The connection dropped. Try again when you're back online.";
  return "The upload stopped. Try again.";
}

type Layout = "list" | "grid";
type RowActions = {
  folders: Folder[];
  layout: Layout;
  onMove: (id: string, folderId: string) => void;
  onDelete: (f: FileRow) => void;
  onOpen: (f: FileRow, list: FileRow[]) => void;
  onEdit: (f: FileRow) => void;
  onDownload: (f: FileRow) => void;
  onWatermark: (f: FileRow) => void;
};

// The list/grid choice is remembered on this device.
const LAYOUT_KEY = "beat-sheet:layout";
const layoutListeners = new Set<() => void>();
function subscribeLayout(fn: () => void) {
  layoutListeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    layoutListeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function readLayout(): Layout {
  return localStorage.getItem(LAYOUT_KEY) === "grid" ? "grid" : "list";
}
function writeLayout(next: Layout) {
  localStorage.setItem(LAYOUT_KEY, next);
  layoutListeners.forEach((fn) => fn());
}

/** The worker's thumbnail when there is one; otherwise a tile shaded by kind, with a small mark. */
function Tile({ kind, url, big = false }: { kind: string; url?: string | null; big?: boolean }) {
  const glyph = kind === "episode" ? "▶" : kind === "song" ? "♪" : kind === "script" ? "¶" : kind === "logo" ? "◆" : "";
  return (
    <span className={`${big ? s.tileBig : s.tile} ${s[`t_${kind}`] ?? ""}`} aria-hidden="true">
      {url ? (
        // Private, short-lived links to small JPEGs: Next's image optimiser isn't needed.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className={s.tileImg} />
      ) : (
        glyph
      )}
      {url && kind === "episode" && <span className={s.tilePlay}>▶</span>}
    </span>
  );
}

/** Status shows only when a file isn't ready. */
function Status({ f }: { f: FileRow }) {
  if (f.status === "ready") return null;
  return f.status === "rejected" ? (
    <span className={`${s.status} ${s.statusBad}`}>{f.reject_reason ?? "Refused"}</span>
  ) : (
    <span className={`${s.status} ${s.statusBusy}`}>Uploading</span>
  );
}

type ListProps = RowActions & { files: FileRow[]; describe?: (f: FileRow) => string };

/** Each watermarked copy sits right under the original it came from. */
function FileList({ files, ...rest }: ListProps) {
  const copiesOf = new Map<string, FileRow[]>();
  for (const f of files)
    if (f.source_file_id) copiesOf.set(f.source_file_id, [...(copiesOf.get(f.source_file_id) ?? []), f]);
  const ordered: FileRow[] = [];
  for (const f of files) {
    if (f.source_file_id) continue;
    ordered.push(f, ...(copiesOf.get(f.id) ?? []));
    copiesOf.delete(f.id);
  }
  // Copies whose original is elsewhere (another folder, or deleted) still show, at the end.
  for (const rest of copiesOf.values()) ordered.push(...rest);
  return <FileRows files={ordered} {...rest} />;
}

function FileRows({ files, describe, ...a }: ListProps) {
  const menu = (f: FileRow, className?: string) => (
    <FileMenu
      name={f.original_name}
      folderId={f.folder_id}
      folders={a.folders}
      canOpen={f.status === "ready"}
      className={className}
      onOpen={() => a.onOpen(f, files)}
      onEdit={() => a.onEdit(f)}
      onMove={(id) => a.onMove(f.id, id)}
      onDownload={() => a.onDownload(f)}
      onWatermark={
        f.status === "ready" && !f.source_file_id && (f.kind === "still" || f.kind === "episode")
          ? () => a.onWatermark(f)
          : undefined
      }
      onDelete={() => a.onDelete(f)}
    />
  );
  const name = (f: FileRow) =>
    f.status === "ready" ? (
      <button className={s.open} onClick={() => a.onOpen(f, files)}>
        {f.original_name}
      </button>
    ) : (
      f.original_name
    );
  const label = (f: FileRow) => (
    <span className={`${s.kind} ${s[`k_${f.kind}`] ?? ""}`}>{KIND_LABEL[f.kind as Kind] ?? f.kind}</span>
  );

  if (a.layout === "grid") {
    return (
      <ul className={s.grid}>
        {files.map((f) => (
          <li key={f.id} className={`${s.card} ${f.source_file_id ? s.cardCopy : ""}`}>
            <div className={s.cardTile}>
              {f.status === "ready" ? (
                <button
                  className={s.tileButton}
                  onClick={() => a.onOpen(f, files)}
                  aria-label={`Open ${f.original_name}`}
                >
                  <Tile kind={f.kind} url={f.thumb_url} big />
                </button>
              ) : (
                <Tile kind={f.kind} url={f.thumb_url} big />
              )}
              <span className={s.cardKind}>
                {label(f)}
                {f.source_file_id && <Copy />}
              </span>
              {menu(f, s.cardMenu)}
              {f.note && <span className={s.noteDot} title={`Note: ${f.note}`} />}
              {f.status !== "ready" && (
                <span className={s.cardStatus}>
                  <Status f={f} />
                </span>
              )}
            </div>
            <span className={s.cardName} title={f.original_name}>
              {f.original_name}
            </span>
            <span className={s.sub}>
              {formatBytes(f.size_bytes)}
              {describe && describe(f) && <> · {describe(f)}</>}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className={s.files}>
      {files.map((f) => (
        <li key={f.id} className={`${s.file} ${f.source_file_id ? s.copy : ""}`}>
          <Tile kind={f.kind} url={f.thumb_url} />
          <span className={s.fileMain}>
            <span className={s.fileName} title={f.original_name}>
              {name(f)}
            </span>
            <span className={s.sub}>
              {label(f)}
              {f.source_file_id && <Copy />}
              {describe && describe(f) && <span>{describe(f)}</span>}
              <Status f={f} />
              {f.note && (
                <span className={s.note} title={f.note}>
                  {f.note}
                </span>
              )}
            </span>
          </span>
          <span className={s.size}>{formatBytes(f.size_bytes)}</span>
          {menu(f)}
        </li>
      ))}
    </ul>
  );
}

const Copy = () => <span className={s.copyBadge}>Watermarked</span>;

function SeriesView({
  files,
  seasons,
  episodes,
  onEditEpisode,
  ...actions
}: RowActions & {
  files: FileRow[];
  seasons: Season[];
  episodes: Episode[];
  onEditEpisode: (ep: Episode) => void;
}) {
  const seriesWide = files.filter((f) => !f.season_id);
  return (
    <div className={s.series}>
      {seasons.map((season) => {
        const inSeason = files.filter((f) => f.season_id === season.id);
        if (!inSeason.length) return null;
        const eps = episodes.filter((e) => e.season_id === season.id);
        const seasonWide = inSeason.filter((f) => !f.episode_id);
        return (
          <section key={season.id} className={s.season}>
            <h2 className={s.h2}>Season {season.number}</h2>
            {seasonWide.length > 0 && (
              <>
                <h3 className={s.h3}>For the whole season</h3>
                <FileList files={seasonWide} {...actions} />
              </>
            )}
            {eps.map((ep) => {
              const inEp = inSeason.filter((f) => f.episode_id === ep.id);
              if (!inEp.length) return null;
              return (
                <div key={ep.id}>
                  <div className={s.titleRow}>
                    <h3 className={s.h3}>
                      Episode {ep.number}
                      {ep.title && <span className={s.epTitle}>: {ep.title}</span>}
                    </h3>
                    <EditButton onClick={() => onEditEpisode(ep)} label={`Edit episode ${ep.number}`} />
                  </div>
                  {ep.synopsis && <p className={s.synopsis}>{ep.synopsis}</p>}
                  <FileList files={inEp} {...actions} />
                </div>
              );
            })}
          </section>
        );
      })}
      {seriesWide.length > 0 && (
        <section className={s.season}>
          <h2 className={s.h2}>For the whole series</h2>
          <FileList files={seriesWide} {...actions} />
        </section>
      )}
    </div>
  );
}

function Filing({
  pending,
  setPending,
  series,
  folders,
  defaultSeriesId,
  defaultFolderId,
  onCancel,
  onUpload,
}: {
  pending: Pending[];
  setPending: (p: Pending[]) => void;
  series: Series[];
  folders: Folder[];
  defaultSeriesId: string;
  defaultFolderId: string;
  onCancel: () => void;
  onUpload: (form: { seriesId: string; newTitle: string; season: string; folderId: string }) => Promise<void>;
}) {
  const guessedSeason = pending.map((p) => guessSeason(p.file.name)).find((n) => n !== null);
  const [seriesId, setSeriesId] = useState(defaultSeriesId);
  const [newTitle, setNewTitle] = useState("");
  const [season, setSeason] = useState(String(guessedSeason ?? 1));
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usable = pending.filter((p) => !p.problem);
  const onlyLogos = usable.length > 0 && usable.every((p) => p.kind === "logo");
  const missing = usable.find((p) => !p.kind) ?? usable.find((p) => p.kind === "episode" && !p.episode);
  const ready = usable.length > 0 && !missing && (onlyLogos || seriesId !== "new" || newTitle.trim().length > 0);

  const set = (i: number, patch: Partial<Pending>) =>
    setPending(pending.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onUpload({ seriesId: onlyLogos ? "" : seriesId, newTitle, season: onlyLogos ? "" : season, folderId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start the upload.");
      setBusy(false);
    }
  }

  return (
    <div className={s.scrim} role="dialog" aria-modal="true" aria-labelledby="filing-title">
      <div className={s.sheet}>
        <h2 id="filing-title" className={s.h2}>
          File {pending.length} {pending.length === 1 ? "file" : "files"}
        </h2>

        {!onlyLogos && (
          <div className={s.row}>
            <label className={s.field}>
              <span>Series</span>
              <select className={s.select} value={seriesId} onChange={(e) => setSeriesId(e.target.value)}>
                {series.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
                <option value="new">New series…</option>
              </select>
            </label>
            {seriesId === "new" && (
              <label className={s.field}>
                <span>Name</span>
                <input
                  className={s.input}
                  value={newTitle}
                  maxLength={120}
                  placeholder="Production No. 001"
                  onChange={(e) => setNewTitle(e.target.value)}
                  autoFocus
                />
              </label>
            )}
            <label className={s.fieldSmall}>
              <span>Season</span>
              <input
                className={s.input}
                type="number"
                min={1}
                max={99}
                value={season}
                onChange={(e) => setSeason(e.target.value)}
              />
            </label>
          </div>
        )}

        <label className={s.field}>
          <span>Folder (optional)</span>
          <select className={s.select} value={folderId} onChange={(e) => setFolderId(e.target.value)}>
            <option value="">No folder</option>
            {folders.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>

        <ul className={s.pending}>
          {pending.map((p, i) => (
            <li key={i} className={s.pendingRow}>
              <span className={s.fileName} title={p.file.name}>
                {p.file.name}
                <span className={s.where2}>{formatBytes(p.file.size)}</span>
              </span>
              {p.problem ? (
                <span className={s.bad}>{p.problem} It will be skipped.</span>
              ) : (
                <>
                  <select
                    className={s.select}
                    aria-label={`What ${p.file.name} is`}
                    value={p.kind}
                    onChange={(e) => set(i, { kind: e.target.value as Kind })}
                  >
                    <option value="">What is it?</option>
                    {KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  {p.kind !== "logo" && p.kind !== "script" ? (
                    <input
                      className={s.epInput}
                      type="number"
                      min={1}
                      max={999}
                      placeholder={p.kind === "episode" ? "Ep #" : "Ep # (optional)"}
                      aria-label={`Episode number for ${p.file.name}`}
                      value={p.episode}
                      onChange={(e) => set(i, { episode: e.target.value })}
                    />
                  ) : (
                    <span className={s.muted}>{p.kind === "script" ? "Whole season" : "Settings"}</span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>

        {missing && <p className={s.muted}>Choose what each file is, and an episode number for each episode.</p>}
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}

        <div className={s.actions}>
          <button className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className={s.primary} onClick={submit} disabled={!ready || busy}>
            {busy ? "Starting…" : `Upload ${usable.length}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function NameDialog({
  title,
  label,
  placeholder,
  hint,
  maxLength,
  taken,
  action,
  onCancel,
  onSave,
}: {
  title: string;
  label: string;
  placeholder: string;
  hint: string;
  maxLength: number;
  taken: string[];
  action: string;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const trimmed = name.trim();
  const duplicate = taken.some((t) => t.trim().toLowerCase() === trimmed.toLowerCase());

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!trimmed || duplicate || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(trimmed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div
      className={s.scrim}
      role="dialog"
      aria-modal="true"
      aria-labelledby="name-dialog-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form className={`${s.sheet} ${s.small}`} onSubmit={submit}>
        <h2 id="name-dialog-title" className={s.h2}>
          {title}
        </h2>
        <label className={s.field}>
          <span>{label}</span>
          <input
            ref={input}
            className={s.input}
            value={name}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={duplicate || undefined}
            aria-describedby="name-dialog-hint"
          />
        </label>
        <p id="name-dialog-hint" className={duplicate ? s.bad : s.muted}>
          {duplicate ? "You already have one with this name." : hint}
        </p>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          <button type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.primary} disabled={!trimmed || duplicate || busy}>
            {busy ? "Creating…" : action}
          </button>
        </div>
      </form>
    </div>
  );
}

/** Asks before deleting a file. Cancel has focus, so pressing Enter by habit never deletes. */
function DeleteDialog({
  file,
  onCancel,
  onDelete,
}: {
  file: FileRow;
  onCancel: () => void;
  onDelete: (f: FileRow) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    cancel.current?.focus();
    return () => returnTo?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onCancel]);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await onDelete(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete the file. Try again.");
      setBusy(false);
    }
  }

  return (
    <div
      className={s.scrim}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        className={`${s.sheet} ${s.small}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        aria-describedby="delete-body"
      >
        <h2 id="delete-title" className={s.h2}>
          Delete this file?
        </h2>
        <p className={s.deleteName} title={file.original_name}>
          {file.original_name}
        </p>
        <p id="delete-body" className={s.muted}>
          It&apos;s removed from the Library and from storage. This can&apos;t be undone.
        </p>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
        <div className={s.actions}>
          <button ref={cancel} type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={s.danger} onClick={remove} disabled={busy}>
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

async function patch(url: string, body: Record<string, string>) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Couldn't save. Try again.");
}

/** Only the fields you changed are sent. */
function changedOnly(values: Record<string, string>, initial: Record<string, string>) {
  return Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== initial[k]));
}

/** The edit popup for a series, an episode or a file, with the fields each one has. */
function Editor({ editing, data, onDone }: { editing: Editing; data: LibraryData; onDone: () => void }) {
  const router = useRouter();
  const save = (url: string, initial: Record<string, string>) => async (values: Record<string, string>) => {
    await patch(url, changedOnly(values, initial));
    router.refresh();
    onDone();
  };

  if (editing.type === "series") {
    const series = data.series.find((x) => x.id === editing.id);
    if (!series) return null;
    const initial = { title: series.title, description: series.description ?? "" };
    return (
      <EditDialog
        title="Edit series"
        fields={[
          {
            key: "title",
            label: "Title",
            kind: "line",
            max: LIMITS.seriesTitle,
            initial: initial.title,
            required: true,
          },
          {
            key: "description",
            label: "Description",
            kind: "text",
            max: LIMITS.description,
            initial: initial.description,
            hint: "A logline or short summary. Shows on Home and at the top of the series.",
          },
        ]}
        onSave={save(`/api/series/${series.id}`, initial)}
        onCancel={onDone}
      />
    );
  }

  if (editing.type === "episode") {
    const ep = data.episodes.find((x) => x.id === editing.id);
    if (!ep) return null;
    const season = data.seasons.find((x) => x.id === ep.season_id);
    const seriesTitle = data.series.find((x) => x.id === season?.series_id)?.title;
    const initial = { title: ep.title ?? "", synopsis: ep.synopsis ?? "" };
    return (
      <EditDialog
        title={`Edit episode ${ep.number}`}
        subtitle={[seriesTitle, season && `Season ${season.number}`].filter(Boolean).join(" · ")}
        fields={[
          { key: "title", label: "Title", kind: "line", max: LIMITS.episodeTitle, initial: initial.title },
          {
            key: "synopsis",
            label: "Synopsis",
            kind: "text",
            max: LIMITS.synopsis,
            initial: initial.synopsis,
            hint: "What happens, in a few lines.",
          },
        ]}
        onSave={save(`/api/episodes/${ep.id}`, initial)}
        onCancel={onDone}
      />
    );
  }

  const file = data.files.find((x) => x.id === editing.id);
  if (!file) return null;
  const initial = { name: file.original_name, note: file.note ?? "" };
  return (
    <EditDialog
      title="Edit details"
      fields={[
        {
          key: "name",
          label: "Name",
          kind: "line",
          max: LIMITS.fileName,
          initial: initial.name,
          required: true,
          hint: "Keep the ending (like .mp4). Downloads use this name.",
        },
        {
          key: "note",
          label: "Note",
          kind: "text",
          max: LIMITS.note,
          initial: initial.note,
          hint: "For you only. For example: use this take, or the colour is off in the last shot.",
        },
      ]}
      onSave={save(`/api/files/${file.id}`, initial)}
      onCancel={onDone}
    />
  );
}

/** The small pencil button beside series and episode titles. */
function EditButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button className={s.edit} onClick={onClick} aria-label={label}>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
        <path d="M4 20h4L19 9l-4-4L4 16z" />
      </svg>
      Edit
    </button>
  );
}
