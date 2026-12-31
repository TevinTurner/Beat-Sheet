"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from "react";
import {
  KIND_LABEL,
  UPLOAD_KINDS,
  LIMITS,
  MAX_BATCH,
  MAX_FILE_BYTES,
  formatBytes,
  guessEpisode,
  guessKind,
  guessSeason,
  isSeriesWide,
  mimeFromName,
  type Kind,
} from "@/lib/files";
import { hashFile, sendFile, type Prepared } from "./upload";
import { Tabs } from "../tabs";
import { IdleGuard } from "./idle-guard";
import { EditDialog } from "./edit-dialog";
import { Viewer, downloadFile } from "./viewer";
import { FileMenu } from "./file-menu";
import { Tile } from "./tile";
import { BulkBar, Check, CollectDialog, ConfirmDialog, DeletedList, MoveDialog, Toast } from "./bulk-ui";
import { StorageMeter, VersionsDialog } from "./versions-ui";
import { STUCK_AFTER_MS } from "@/lib/attention";
import type { Destination } from "@/lib/bulk";
import { episodeProgress, formatDay, passed, postedWhere, STAGE_LABEL, type Stage } from "@/lib/stages";
import { StageTrack } from "./stage-track";
import { pieceCount } from "@/lib/pieces";
import type { StoryNotesRow } from "@/lib/story-notes";
import type { ShotNotesRow } from "@/lib/shot-notes";
import type { CutSummary } from "@/lib/cuts";
import { ShotNotesPanel, type ShotReady } from "./shot-notes-panel";
import { ScriptPanel, type ScriptReadingRow } from "./script-panel";
import s from "./library.module.css";

export type Series = {
  id: string;
  title: string;
  description: string | null;
  /** The watermark the Watermark tab starts with for this series; empty means the account default. */
  default_watermark_id?: string | null;
  /** The shape the series is shot in: vertical (9:16) or widescreen (16:9). */
  frame?: "vertical" | "wide";
};

export const FRAME_LABEL = { vertical: "Vertical · 9:16", wide: "Widescreen · 16:9" } as const;
/** A series in Recently deleted. */
export type DeletedSeries = { id: string; title: string; deleted_at: string; files: number };
export type Season = { id: string; series_id: string; number: number };
export type Episode = {
  id: string;
  season_id: string;
  number: number;
  title: string | null;
  synopsis: string | null;
  ready_at?: string | null;
  posted_on?: string | null;
  posted_tiktok?: boolean;
  posted_instagram?: boolean;
  script_confirmed_hash?: string | null;
};
/** A hand-picked set of files across series and episodes; a file can be in several. */
export type Collection = { id: string; name: string; file_ids: string[] };
export type FileRow = {
  id: string;
  kind: string;
  series_id: string | null;
  season_id: string | null;
  episode_id: string | null;
  original_name: string;
  size_bytes: number;
  status: string;
  reject_reason: string | null;
  note: string | null;
  thumb_url?: string | null;
  source_file_id?: string | null;
  deleted_at?: string | null;
  replaces_id?: string | null;
  /** A watermarked copy of an earlier version, shown under the newest one. */
  outdated?: boolean;
  /** How many versions this file has (only set from 2). */
  version?: number;
  /** What the worker found, in a few words: "24 shots", "96 BPM, 210 beats". */
  found?: string | null;
  created_at: string;
};
export type LibraryData = {
  series: Series[];
  seasons: Season[];
  episodes: Episode[];
  collections: Collection[];
  files: FileRow[];
  /** Files in Recently deleted (30 days, then removed for good). */
  deleted?: FileRow[];
  /** Series in Recently deleted, each with how many files went with it. */
  deletedSeries?: DeletedSeries[];
  /** Earlier versions of each current file, newest first. */
  earlier?: Record<string, FileRow[]>;
  storage?: { used: number; limit: number };
  watermarks?: { id: string; name: string; is_default: boolean }[];
  /** What each script contains, read in plain code when it was uploaded. */
  readings?: ScriptReadingRow[];
  /** What Claude found in each script (Read with AI), after the worker checked it. */
  storyNotes?: StoryNotesRow[];
  /** What Claude saw in each episode's shots (Read with AI), after the worker checked it. */
  shotNotes?: ShotNotesRow[];
  /** For each episode video: what must happen before its shots can be read, and the most it can cost. */
  shotReady?: ShotReady[];
  cuts?: CutSummary[];
};

type Editing = { type: "series" | "episode" | "file"; id: string };
export type View =
  | { type: "all" }
  | { type: "series"; id: string }
  | { type: "collection"; id: string }
  | { type: "episode"; id: string }
  | { type: "deleted" };
type Duplicate = { id: string; name: string; deleted: boolean; where: string };
type Match = {
  index: number;
  id: string;
  name: string;
  deleted: boolean;
  seriesId: string | null;
  seasonId: string | null;
  episodeId: string | null;
};
type Pending = {
  file: File;
  kind: Kind | "";
  episode: string;
  problem: string | null;
  hash?: string | null;
  /** Already in the library: skipped unless "Upload anyway" is chosen. */
  duplicate?: Duplicate;
  skip?: boolean;
};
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
  const [naming, setNaming] = useState<"series" | "collection" | "rename" | null>(null);
  const [collecting, setCollecting] = useState<string[] | null>(null);
  const [droppingCollection, setDroppingCollection] = useState<Collection | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState<{ ids: string[]; id: string } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastPicked = useRef<string | null>(null);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<Kind | "all">("all");
  const [unmarkedOnly, setUnmarkedOnly] = useState(false);
  const [toast, setToast] = useState<{ message: string; undo?: () => void } | null>(null);
  const [moving, setMoving] = useState<string[] | null>(null);
  const [purging, setPurging] = useState<string[] | null>(null);
  const [deletingFiles, setDeletingFiles] = useState<string[] | null>(null);
  const [deletingSeries, setDeletingSeries] = useState<string | null>(null);
  const [purgingSeries, setPurgingSeries] = useState<DeletedSeries | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [overTarget, setOverTarget] = useState<string | null>(null);
  const [replacing, setReplacing] = useState<FileRow | null>(null);
  const [versionsOf, setVersionsOf] = useState<FileRow | null>(null);
  const replacePicker = useRef<HTMLInputElement>(null);
  const [openedAt] = useState(() => Date.now());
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
    setSelected(new Set());
  }

  // The Undo notice stays for six seconds.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function startNaming(kind: "series" | "collection") {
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
      case "series":
        return data.files.filter((f) => f.series_id === view.id);
      case "collection": {
        const ids = new Set(data.collections.find((c) => c.id === view.id)?.file_ids ?? []);
        return data.files.filter((f) => ids.has(f.id));
      }
      case "episode":
        return data.files.filter((f) => f.episode_id === view.id);
      case "deleted":
        return data.deleted ?? [];
    }
  }, [data.files, data.deleted, data.collections, view]);

  // Search and filters narrow whatever the current view shows.
  const watermarked = useMemo(
    () => new Set(data.files.flatMap((f) => (f.source_file_id ? [f.source_file_id] : []))),
    [data.files],
  );
  const filtering = query.trim() !== "" || kindFilter !== "all" || unmarkedOnly;
  // Counts in the side list leave out watermarked copies: a copy isn't another episode or still.
  const originals = useMemo(() => data.files.filter((f) => !f.source_file_id), [data.files]);
  const shown = useMemo(() => {
    // An episode page has no search bar, so it always shows all of the episode's files.
    if (view.type === "episode") return visible;
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return visible.filter(
      (f) =>
        words.every((w) => f.original_name.toLowerCase().includes(w)) &&
        (kindFilter === "all" || f.kind === kindFilter) &&
        (!unmarkedOnly || (view.type !== "deleted" && needsWatermark(f, watermarked))),
    );
  }, [visible, query, kindFilter, unmarkedOnly, view.type, watermarked]);
  const shownIds = useMemo(() => new Set(shown.map((f) => f.id)), [shown]);
  const selectedIds = [...selected].filter((id) => shownIds.has(id));
  const selectedFiles = shown.filter((f) => selected.has(f.id));

  function clearFilters() {
    setQuery("");
    setKindFilter("all");
    setUnmarkedOnly(false);
  }

  /** Ticks or unticks a file; with Shift, everything between it and the last one ticked. */
  function select(id: string, shift: boolean) {
    const from = lastPicked.current;
    const order =
      shift && from
        ? Array.from(document.querySelectorAll<HTMLInputElement>("[data-select]"), (el) => el.dataset.select!)
        : [];
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !prev.has(id);
      const a = from ? order.indexOf(from) : -1;
      const b = order.indexOf(id);
      const range = a >= 0 && b >= 0 ? order.slice(Math.min(a, b), Math.max(a, b) + 1) : [id];
      for (const x of range) {
        if (on) next.add(x);
        else next.delete(x);
      }
      return next;
    });
    lastPicked.current = id;
  }

  // Esc clears the selection (when no dialog is open).
  useEffect(() => {
    if (!selected.size || moving || collecting || purging || deletingFiles || viewing || editing || pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(new Set());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected.size, moving, collecting, purging, deletingFiles, viewing, editing, pending]);

  async function bulk(body: unknown): Promise<string[]> {
    return (await postJson<{ ids: string[] }>("/api/files/bulk", body)).ids;
  }

  async function removeFiles(ids: string[]) {
    setBulkBusy(true);
    try {
      const done = await bulk({ action: "delete", ids });
      const extra = done.length - ids.length;
      setSelected(new Set());
      setToast({
        message: `Moved ${count(ids.length)} to Recently deleted${extra > 0 ? `, with ${extra} watermarked ${extra === 1 ? "copy" : "copies"}` : ""}.`,
        undo: () => void restoreFiles(done, true),
      });
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't delete them.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function restoreFiles(ids: string[], undoing = false) {
    setBulkBusy(true);
    try {
      const done = await bulk({ action: "restore", ids });
      setSelected(new Set());
      setToast({ message: undoing ? "Undone." : `Restored ${count(done.length)}.` });
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't restore them.");
    } finally {
      setBulkBusy(false);
    }
  }

  async function purgeFiles(ids: string[]) {
    const done = await bulk({ action: "purge", ids });
    setPurging(null);
    setSelected(new Set());
    setToast({ message: `Deleted ${count(done.length)} for good.` });
    router.refresh();
  }

  async function setSeriesDeleted(id: string, deleted: boolean, undoing = false) {
    const res = await fetch(`/api/series/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deleted }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "That didn't work. Try again.");
    const title = [...data.series, ...(data.deletedSeries ?? [])].find((x) => x.id === id)?.title ?? "the series";
    if (deleted) {
      setDeletingSeries(null);
      if ((view.type === "series" && view.id === id) || view.type === "episode") go({ type: "all" });
      setToast({
        message: `Deleted “${title}” and ${count(json.files ?? 0)}. They're in Recently deleted for 30 days.`,
        undo: () => void setSeriesDeleted(id, false, true).catch((err) => setNotice(err.message)),
      });
    } else setToast({ message: undoing ? "Undone." : `Restored “${title}” and ${count(json.files ?? 0)}.` });
    router.refresh();
  }

  async function purgeSeries(target: DeletedSeries) {
    const res = await fetch(`/api/series/${target.id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error ?? "That didn't work. Try again.");
    setPurgingSeries(null);
    setToast({ message: `Deleted “${target.title}” for good.` });
    router.refresh();
  }

  async function moveTo(ids: string[], to: Destination) {
    await bulk({ action: "move", ids, to });
    setMoving(null);
    setSelected(new Set());
    setToast({ message: `Moved ${count(ids.length)} to ${placeName(to)}.` });
    router.refresh();
  }

  // Collections: add files to one (an existing one, or a new one made on the way), or take them out.
  async function collect(ids: string[], pick: { id: string } | { name: string }) {
    const made = "name" in pick ? await postJson<{ id: string; name: string }>("/api/collections", pick) : null;
    const id = made?.id ?? ("id" in pick ? pick.id : "");
    const name = made?.name ?? data.collections.find((c) => c.id === id)?.name ?? "the collection";
    await bulk({ action: "collect", ids, collectionId: id });
    setCollecting(null);
    setSelected(new Set());
    setToast({ message: `Added ${count(ids.length)} to ${name}.`, undo: () => void uncollect(ids, id, true) });
    router.refresh();
  }

  async function uncollect(ids: string[], collectionId: string, undoing = false) {
    try {
      await bulk({ action: "uncollect", ids, collectionId });
      setSelected(new Set());
      const name = data.collections.find((c) => c.id === collectionId)?.name ?? "the collection";
      setToast(
        undoing
          ? { message: "Undone." }
          : {
              message: `Took ${count(ids.length)} out of ${name}. ${ids.length === 1 ? "It's" : "They're"} still in the library.`,
              undo: () => void collect(ids, { id: collectionId }).catch(() => {}),
            },
      );
      router.refresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't take them out.");
    }
  }

  function placeName(to: Destination): string {
    switch (to.type) {
      case "series":
        return seriesTitle(to.seriesId) ?? "the series";
      case "season":
        return `Season ${seasonOf(to.seasonId)?.number ?? ""}`.trim();
      case "episode":
        return `Episode ${episodeOf(to.episodeId)?.number ?? ""}`.trim();
      case "newSeason":
        return `Season ${to.number}`;
      case "newEpisode":
        return `Episode ${to.number}`;
    }
  }

  const watermarkable = selectedFiles.filter((f) => needsWatermarkKind(f));
  function watermarkSelected() {
    if (watermarkable.length > 50) return setNotice("The Watermark tab takes up to 50 files at a time.");
    router.push(`/watermark?files=${watermarkable.map((f) => f.id).join(",")}`);
  }

  async function downloadSelected() {
    const list = selectedFiles.filter((f) => f.status === "ready");
    setBulkBusy(true);
    for (const [i, f] of list.entries()) {
      setToast({ message: `Downloading ${i + 1} of ${list.length}…` });
      try {
        await downloadFile(f.id);
        await new Promise((r) => setTimeout(r, 600)); // browsers drop downloads started too close together
      } catch (err) {
        setNotice(err instanceof Error ? err.message : `Couldn't download ${f.original_name}.`);
      }
    }
    setToast({ message: `Downloaded ${count(list.length)}.` });
    setBulkBusy(false);
  }

  // Dragging files onto a series, season or episode moves them there; onto a collection adds them to it.
  function dragFiles(e: DragEvent<HTMLElement>, id: string) {
    const ids = selected.has(id) && selectedIds.length ? selectedIds : [id];
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(ids));
    e.dataTransfer.effectAllowed = "move";
    const label = document.createElement("div");
    label.className = s.dragLabel;
    label.textContent = count(ids.length);
    document.body.appendChild(label);
    e.dataTransfer.setDragImage(label, 14, 14);
    window.setTimeout(() => label.remove(), 0);
  }

  function dropProps(key: string, to: DropTarget) {
    return {
      "data-over": overTarget === key ? "true" : undefined,
      onDragOver: (e: DragEvent<HTMLElement>) => {
        if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        if (overTarget !== key) setOverTarget(key);
      },
      onDragLeave: () => setOverTarget((t) => (t === key ? null : t)),
      onDrop: (e: DragEvent<HTMLElement>) => {
        const raw = e.dataTransfer.getData(DRAG_TYPE);
        setOverTarget(null);
        if (!raw) return;
        e.preventDefault();
        e.stopPropagation();
        const ids = (JSON.parse(raw) as unknown[]).filter((x): x is string => typeof x === "string");
        const done = to.type === "collection" ? collect(ids, { id: to.collectionId }) : moveTo(ids, to);
        void done.catch((err) => setNotice(err instanceof Error ? err.message : "Couldn't do that. Try again."));
      },
    };
  }

  function jump(anchor: string) {
    setMenuOpen(false);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(
      () => document.getElementById(anchor)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }),
      0,
    );
  }

  function openEpisodeNumber() {
    return view.type === "episode" ? data.episodes.find((e) => e.id === view.id)?.number : undefined;
  }

  function openFiling(list: FileList | File[]) {
    const files = Array.from(list);
    if (!files.length) return;
    if (files.length > MAX_BATCH) {
      setNotice(`Up to ${MAX_BATCH} files at a time. Try a smaller batch.`);
      return;
    }
    setNotice(null);
    const rows: Pending[] = files.map((file) => ({
      file,
      kind: guessKind(file.name) ?? "",
      // Files added on an episode's page go to that episode unless the name says otherwise.
      episode: (guessEpisode(file.name) ?? openEpisodeNumber())?.toString() ?? "",
      problem: problemWith(file),
    }));
    setPending(rows);
    void checkDuplicates(rows);
  }

  // Fingerprint each file and ask the server which are already in the library. Duplicates are
  // skipped unless the owner chooses "Upload anyway".
  async function checkDuplicates(list: Pending[]) {
    const hashes = await Promise.all(list.map((p) => (p.problem ? null : hashFile(p.file))));
    let matches: Match[] = [];
    try {
      const items = list.map((p, i) => ({ hash: hashes[i], name: p.file.name, size: p.file.size }));
      matches = (await postJson<{ matches: Match[] }>("/api/files/duplicates", { items })).matches;
    } catch {
      // the check is a convenience: if it fails, files upload as usual
    }
    setPending((cur) => {
      if (!cur || cur.length !== list.length || cur.some((p, i) => p.file !== list[i].file)) return cur;
      return cur.map((p, i) => {
        const m = matches.find((x) => x.index === i);
        if (!m || p.problem) return { ...p, hash: hashes[i] };
        const where = [
          seriesTitle(m.seriesId),
          seasonOf(m.seasonId) && `Season ${seasonOf(m.seasonId)!.number}`,
          episodeOf(m.episodeId) && `Episode ${episodeOf(m.episodeId)!.number}`,
        ]
          .filter(Boolean)
          .join(", ");
        return { ...p, hash: hashes[i], duplicate: { id: m.id, name: m.name, deleted: m.deleted, where }, skip: true };
      });
    });
  }

  // Replace with a new version: the new file takes the old one's place; the old one is kept.
  async function replaceWith(target: FileRow, file: File) {
    const problem = problemWith(file);
    if (problem) return setNotice(problem);
    if (guessKind(file.name) !== target.kind)
      return setNotice(
        `The new version should be a ${KIND_LABEL[target.kind as Kind]?.toLowerCase() ?? "file"} like the old one.`,
      );
    try {
      const hash = await hashFile(file);
      const prepared = await postJson<Prepared>(`/api/files/${target.id}/versions`, {
        name: file.name,
        size: file.size,
        hash,
      });
      const job: Job = { key: prepared.id, file, prepared, progress: 0, state: "waiting" };
      setJobs((all) => [job, ...all.filter((j) => j.state !== "done")]);
      setToast({ message: `Uploading a new version of ${target.original_name}. The old one is kept.` });
      void runAll([job]);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Couldn't start the new version.");
    }
  }

  function onDrop(e: DragEvent) {
    if (!e.dataTransfer.types.includes("Files")) return;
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

  async function startUpload(form: UploadForm) {
    if (!pending) return;
    const usable = pending.filter((p) => !p.problem && !p.skip);
    let seriesId = form.seriesId;
    if (seriesId === "new") {
      const made = await postJson<Series>("/api/series", { title: form.newTitle });
      seriesId = made.id;
      setView({ type: "series", id: made.id });
    }
    const prepared = await postJson<{ items: Prepared[] }>("/api/uploads", {
      seriesId: seriesId || null,
      season: form.season || null,
      collectionId: form.collectionId || null,
      items: usable.map((p) => ({
        name: p.file.name,
        size: p.file.size,
        kind: p.kind,
        episode: p.episode || null,
        hash: p.hash ?? null,
      })),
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

  async function createCollection(name: string) {
    const made = await postJson<{ id: string }>("/api/collections", { name });
    setNaming(null);
    setView({ type: "collection", id: made.id });
    router.refresh();
  }

  async function renameCollection(name: string) {
    if (view.type !== "collection") return;
    await postJson(`/api/collections/${view.id}`, { name }, "PATCH");
    setNaming(null);
    router.refresh();
  }

  async function deleteCollection(c: Collection) {
    await postJson(`/api/collections/${c.id}`, {}, "DELETE");
    setDroppingCollection(null);
    go({ type: "all" });
    setToast({ message: `Deleted the collection ${c.name}. Its files are still in the library.` });
    router.refresh();
  }

  function toggleCollection(f: FileRow, collectionId: string, add: boolean) {
    const done = add ? collect([f.id], { id: collectionId }) : uncollect([f.id], collectionId);
    void done.catch((err) => setNotice(err instanceof Error ? err.message : "Couldn't change the collection."));
  }

  function openFile(f: FileRow, list: FileRow[]) {
    setViewing({ ids: list.filter((x) => x.status === "ready").map((x) => x.id), id: f.id });
  }

  // Every delete asks first, in a popup.
  function deleteFile(f: FileRow) {
    setDeletingFiles([f.id]);
  }

  const openCollection = view.type === "collection" ? data.collections.find((c) => c.id === view.id) : undefined;
  const openEpisode = view.type === "episode" ? data.episodes.find((e) => e.id === view.id) : undefined;
  const openSeason = openEpisode ? data.seasons.find((x) => x.id === openEpisode.season_id) : undefined;
  // The series whose tree is open in the side list: the series itself, or the open episode's.
  const treeSeriesId = view.type === "series" ? view.id : (openSeason?.series_id ?? null);
  const title =
    view.type === "all"
      ? "All files"
      : view.type === "deleted"
        ? "Recently deleted"
        : view.type === "series"
          ? (seriesTitle(view.id) ?? "Series")
          : view.type === "episode"
            ? openEpisode
              ? `Episode ${openEpisode.number}${openEpisode.title ? `: ${openEpisode.title}` : ""}`
              : "Episode"
            : (openCollection?.name ?? "Collection");

  const layout = useSyncExternalStore(subscribeLayout, readLayout, () => "list" as Layout);
  const rowActions: RowActions = {
    now: openedAt,
    collections: data.collections,
    layout,
    onToggleCollection: toggleCollection,
    onDelete: deleteFile,
    onOpen: openFile,
    onEdit: (f) => setEditing({ type: "file", id: f.id }),
    onDownload: (f) =>
      void downloadFile(f.id).catch((err) =>
        setNotice(err instanceof Error ? err.message : "Couldn't download the file."),
      ),
    onWatermark: (f) => router.push(`/watermark?files=${f.id}`),
    onReplace: (f) => {
      setReplacing(f);
      replacePicker.current?.click();
    },
    onVersions: setVersionsOf,
    selected,
    selecting: selectedIds.length > 0,
    onSelect: select,
    onDragFiles: dragFiles,
  };
  const deletedCount = (data.deleted?.length ?? 0) + (data.deletedSeries?.length ?? 0);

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
        <div className={s.navClose}>
          <span>Library</span>
          <button
            aria-label="Close menu"
            onClick={() => {
              setMenuOpen(false);
              menuButton.current?.focus();
            }}
          >
            ×
          </button>
        </div>
        <button className={view.type === "all" ? s.navOn : s.nav} onClick={() => go({ type: "all" })}>
          All files <span className={s.count}>{originals.length}</span>
        </button>

        <div className={s.group}>
          <span className={s.groupLabel}>Series</span>
          <button className={s.add} onClick={() => startNaming("series")} aria-label="New series">
            + New
          </button>
        </div>
        {data.series.length === 0 && <p className={s.hint}>No series yet.</p>}
        {data.series.map((x) => (
          <div key={x.id} className={s.navTree}>
            <button
              className={view.type === "series" && view.id === x.id ? s.navOn : s.nav}
              onClick={() => go({ type: "series", id: x.id })}
              {...dropProps(`series:${x.id}`, { type: "series", seriesId: x.id })}
            >
              {x.title} <span className={s.count}>{originals.filter((f) => f.series_id === x.id).length}</span>
            </button>
            {/* The open series lists its seasons and episodes: click to jump there, or drop files on one. */}
            {treeSeriesId === x.id &&
              data.seasons
                .filter((season) => season.series_id === x.id)
                .map((season) => (
                  <div key={season.id}>
                    <button
                      className={s.navSub}
                      onClick={() =>
                        view.type === "series" ? jump(`season-${season.id}`) : go({ type: "series", id: x.id })
                      }
                      {...dropProps(`season:${season.id}`, { type: "season", seasonId: season.id })}
                    >
                      Season {season.number}
                    </button>
                    {data.episodes
                      .filter((ep) => ep.season_id === season.id)
                      .map((ep) => (
                        <button
                          key={ep.id}
                          className={`${s.navSub2} ${view.type === "episode" && view.id === ep.id ? s.navSubOn : ""}`}
                          aria-current={view.type === "episode" && view.id === ep.id ? "page" : undefined}
                          onClick={() => go({ type: "episode", id: ep.id })}
                          {...dropProps(`episode:${ep.id}`, { type: "episode", episodeId: ep.id })}
                        >
                          Episode {ep.number}
                          {ep.title && <span className={s.navEpTitle}> · {ep.title}</span>}
                        </button>
                      ))}
                  </div>
                ))}
          </div>
        ))}

        <div className={s.group}>
          <span className={s.groupLabel}>Collections</span>
          <button className={s.add} onClick={() => startNaming("collection")} aria-label="New collection">
            + New
          </button>
        </div>
        {data.collections.length === 0 && (
          <p className={s.hint}>Hand-picked sets from any series, like &ldquo;Instagram picks&rdquo;.</p>
        )}
        {data.collections.map((x) => (
          <button
            key={x.id}
            className={view.type === "collection" && view.id === x.id ? s.navOn : s.nav}
            onClick={() => go({ type: "collection", id: x.id })}
            {...dropProps(`collection:${x.id}`, { type: "collection", collectionId: x.id })}
          >
            {x.name} <span className={s.count}>{pieceCount(data.files.filter((f) => x.file_ids.includes(f.id)))}</span>
          </button>
        ))}

        {(deletedCount > 0 || view.type === "deleted") && (
          <button
            className={`${view.type === "deleted" ? s.navOn : s.nav} ${s.navDeleted}`}
            onClick={() => go({ type: "deleted" })}
          >
            Recently deleted <span className={s.count}>{deletedCount}</span>
          </button>
        )}

        {data.storage && <StorageMeter used={data.storage.used} limit={data.storage.limit} />}

        {/* On a phone, Sign out lives here instead of the top bar. */}
        <form action="/auth/signout" method="post" className={s.navSignout}>
          <button type="submit" className={s.ghost}>
            Sign out
          </button>
        </form>
      </nav>

      <main
        className={`${s.main} ${dragging ? s.dragging : ""} ${selectedIds.length ? s.mainRoomy : ""}`}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return; // files dragged within the library aren't uploads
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
            {openEpisode && openSeason && (
              <p className={s.crumbs}>
                <button className={s.link} onClick={() => go({ type: "series", id: openSeason.series_id })}>
                  {seriesTitle(openSeason.series_id)}
                </button>{" "}
                › Season {openSeason.number}
              </p>
            )}
            <div className={s.titleRow}>
              <h1 className={s.h1}>{title}</h1>
              {openEpisode && (
                <EditButton
                  onClick={() => setEditing({ type: "episode", id: openEpisode.id })}
                  label={`Edit episode ${openEpisode.number}`}
                />
              )}
              {view.type === "series" && (
                <EditButton onClick={() => setEditing({ type: "series", id: view.id })} label="Edit series" />
              )}
              {openCollection && (
                <>
                  <EditButton onClick={() => setNaming("rename")} label="Edit collection" />
                </>
              )}
            </div>
            {openCollection && (
              <p className={s.description}>
                A hand-picked set. Each file still lives in its series and episode; taking it out of here never deletes
                it.
              </p>
            )}
            {openEpisode?.synopsis && <p className={s.description}>{openEpisode.synopsis}</p>}
            {view.type === "series" && data.series.some((x) => x.id === view.id) && (
              <p className={s.frameLine}>
                {FRAME_LABEL[data.series.find((x) => x.id === view.id)!.frame ?? "vertical"]}
              </p>
            )}
            {view.type === "series" && data.series.find((x) => x.id === view.id)?.description && (
              <p className={s.description}>{data.series.find((x) => x.id === view.id)!.description}</p>
            )}
          </div>
          <div className={s.tools} hidden={view.type === "deleted"}>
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
          <input
            ref={replacePicker}
            type="file"
            hidden
            aria-label="Choose the new version"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file && replacing) void replaceWith(replacing, file);
              setReplacing(null);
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

        {visible.length > 0 && view.type !== "episode" && (
          <div className={s.filters} role="search">
            <input
              type="search"
              className={`${s.input} ${s.search}`}
              placeholder="Search files"
              aria-label="Search files"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className={s.select}
              aria-label="Type of file"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as Kind | "all")}
            >
              <option value="all">All types</option>
              {UPLOAD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}s
                </option>
              ))}
            </select>
            {view.type !== "deleted" && (
              <label className={s.toggle}>
                <input type="checkbox" checked={unmarkedOnly} onChange={(e) => setUnmarkedOnly(e.target.checked)} />
                Not watermarked yet
              </label>
            )}
            {filtering && (
              <button className={s.link} onClick={clearFilters}>
                Clear
              </button>
            )}
          </div>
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

        {view.type === "deleted" ? (
          <DeletedList
            series={data.deletedSeries ?? []}
            onRestoreSeries={(id) => void setSeriesDeleted(id, false).catch((err) => setNotice(err.message))}
            onPurgeSeries={setPurgingSeries}
            files={shown}
            selected={selected}
            onSelect={select}
            onRestore={(ids) => void restoreFiles(ids)}
            onPurge={setPurging}
          />
        ) : view.type !== "episode" && visible.length > 0 && shown.length === 0 ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>No files match.</p>
            <button className={s.link} onClick={clearFilters}>
              Clear the search and filters
            </button>
          </div>
        ) : visible.length === 0 && openCollection ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>This collection is empty.</p>
            <p className={s.muted}>
              Go to a series, tick some files and choose <b>Add to collection…</b>, or drag files onto{" "}
              <b>{openCollection.name}</b> in the side list.
            </p>
          </div>
        ) : data.files.length === 0 && view.type === "all" ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>Your library is empty.</p>
            <ol className={s.steps}>
              <li>
                <b>Add files</b>: episodes, stills, scripts and songs. Drop them anywhere on this page. You&apos;ll name
                the series and episode as you file them.
              </li>
              <li>
                <b>Watermark</b> stills and episodes in the Watermark tab, after adding your logo in Settings.
              </li>
              <li>
                <b>Download</b> the watermarked copies to post. Use collections for hand-picked sets, like a press kit.
              </li>
            </ol>
          </div>
        ) : openEpisode ? (
          <EpisodeView
            key={`${openEpisode.id}:${openEpisode.ready_at}:${openEpisode.posted_on}`}
            episode={openEpisode}
            files={visible}
            allFiles={data.files}
            shotReady={data.shotReady ?? []}
            shotNotes={data.shotNotes ?? []}
            cuts={data.cuts ?? []}
            seriesHref={(() => {
              const sid = seasonOf(openEpisode.season_id)?.series_id;
              return sid ? `/library?series=${sid}` : null;
            })()}
            onAdd={() => picker.current?.click()}
            onSaved={() => router.refresh()}
            {...rowActions}
          />
        ) : visible.length === 0 ? (
          <div className={s.empty}>
            <p className={s.emptyTitle}>Nothing here yet.</p>
            <p className={s.muted}>
              Drop episodes, the series script, a song or stills anywhere on this page, or choose <b>Add files</b>. Up
              to {MAX_BATCH} at a time, {formatBytes(MAX_FILE_BYTES)} each for now.
            </p>
          </div>
        ) : view.type === "series" ? (
          <SeriesView
            allFiles={data.files}
            onOpenEpisode={(ep) => go({ type: "episode", id: ep.id })}
            files={shown}
            dropProps={dropProps}
            seasons={data.seasons.filter((x) => x.series_id === view.id)}
            episodes={data.episodes}
            seriesId={view.id}
            readings={data.readings ?? []}
            storyNotes={data.storyNotes ?? []}
            onChanged={() => router.refresh()}
            {...rowActions}
            onEditEpisode={(ep) => setEditing({ type: "episode", id: ep.id })}
          />
        ) : (
          <FileList
            files={shown}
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
        {selectedIds.length > 0 && (
          <BulkBar
            count={selectedIds.length}
            total={shown.length}
            deletedView={view.type === "deleted"}
            watermarkable={watermarkable.length}
            busy={bulkBusy}
            onSelectAll={() => setSelected(new Set(shown.map((f) => f.id)))}
            onClear={() => setSelected(new Set())}
            onMove={() => setMoving(selectedIds)}
            onCollect={() => setCollecting(selectedIds)}
            onUncollect={openCollection ? () => void uncollect(selectedIds, openCollection.id) : undefined}
            onWatermark={watermarkSelected}
            onDownload={() => void downloadSelected()}
            onDelete={() => setDeletingFiles(selectedIds)}
            onRestore={() => void restoreFiles(selectedIds)}
            onPurge={() => setPurging(selectedIds)}
          />
        )}
        {toast && (
          <Toast
            message={toast.message}
            raised={selectedIds.length > 0}
            onUndo={
              toast.undo
                ? () => {
                    toast.undo!();
                    setToast(null);
                  }
                : undefined
            }
            onClose={() => setToast(null)}
          />
        )}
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
      {naming === "collection" && (
        <NameDialog
          title="New collection"
          label="Collection name"
          placeholder="Instagram picks"
          hint="A hand-picked set from any series. A file can be in several collections and stays in its episode too."
          maxLength={80}
          taken={data.collections.map((x) => x.name)}
          action="Create collection"
          onCancel={() => setNaming(null)}
          onSave={createCollection}
        />
      )}
      {naming === "rename" && openCollection && (
        <NameDialog
          title="Edit collection"
          label="Collection name"
          placeholder={openCollection.name}
          initial={openCollection.name}
          hint="Its files stay as they are."
          maxLength={80}
          taken={data.collections.filter((x) => x.id !== openCollection.id).map((x) => x.name)}
          action="Save"
          onCancel={() => setNaming(null)}
          onSave={renameCollection}
          deleteLabel="Delete collection…"
          onDelete={() => {
            setNaming(null);
            setDroppingCollection(openCollection);
          }}
        />
      )}
      {collecting && (
        <CollectDialog
          count={collecting.length}
          collections={data.collections}
          onCancel={() => setCollecting(null)}
          onCollect={(pick) => collect(collecting, pick)}
        />
      )}
      {droppingCollection && (
        <ConfirmDialog
          title={`Delete the collection ${droppingCollection.name}?`}
          body="Only the collection goes. Its files stay in the library, in their series and episodes."
          action="Delete collection"
          onCancel={() => setDroppingCollection(null)}
          onConfirm={() => deleteCollection(droppingCollection)}
        />
      )}

      <IdleGuard busy={jobs.some((j) => j.state === "waiting" || j.state === "sending" || j.state === "checking")} />
      {moving && (
        <MoveDialog
          count={moving.length}
          series={data.series}
          seasons={data.seasons}
          episodes={data.episodes}
          defaultSeriesId={view.type === "series" ? view.id : null}
          hasScripts={data.files.some((f) => moving.includes(f.id) && isSeriesWide(f.kind))}
          onCancel={() => setMoving(null)}
          onMove={(to) => moveTo(moving, to)}
        />
      )}
      {deletingFiles && (
        <ConfirmDialog
          title={
            deletingFiles.length === 1
              ? `Delete “${[...data.files, ...Object.values(data.earlier ?? {}).flat()].find((f) => f.id === deletingFiles[0])?.original_name ?? "this file"}”?`
              : `Delete ${count(deletingFiles.length)}?`
          }
          body={`${deletingFiles.length === 1 ? "It goes" : "They go"} to Recently deleted, with any watermarked copies. You can restore ${deletingFiles.length === 1 ? "it" : "them"} there for 30 days; after that ${deletingFiles.length === 1 ? "it's" : "they're"} removed for good.`}
          action="Delete"
          onCancel={() => setDeletingFiles(null)}
          onConfirm={async () => {
            const ids = deletingFiles;
            setDeletingFiles(null);
            await removeFiles(ids);
          }}
        />
      )}
      {deletingSeries && (
        <ConfirmDialog
          title={`Delete “${data.series.find((x) => x.id === deletingSeries)?.title ?? "this series"}”?`}
          body={(() => {
            const n = data.files.filter((f) => f.series_id === deletingSeries).length;
            return `The series, its seasons and episodes${n ? ` and its ${count(n)}` : ""} go to Recently deleted. You can restore it all there for 30 days; after that it's removed for good.`;
          })()}
          action="Delete series"
          onCancel={() => setDeletingSeries(null)}
          onConfirm={() => setSeriesDeleted(deletingSeries, true)}
        />
      )}
      {purgingSeries && (
        <ConfirmDialog
          title={`Delete “${purgingSeries.title}” for good?`}
          body="The series, its seasons and episodes, and all its files (including any already in Recently deleted) are removed from storage now, instead of after 30 days. This can't be undone."
          action="Delete for good"
          onCancel={() => setPurgingSeries(null)}
          onConfirm={() => purgeSeries(purgingSeries)}
        />
      )}
      {purging && (
        <ConfirmDialog
          title={`Delete ${count(purging.length)} for good?`}
          body="They're removed from storage now, instead of after 30 days. This can't be undone."
          action="Delete for good"
          onCancel={() => setPurging(null)}
          onConfirm={() => purgeFiles(purging)}
        />
      )}
      {viewing && (
        <Viewer
          files={viewing.ids
            .map((id) => [...data.files, ...Object.values(data.earlier ?? {}).flat()].find((f) => f.id === id))
            .filter((f) => f !== undefined)}
          startId={viewing.id}
          onClose={() => setViewing(null)}
          onEdit={(id) => setEditing({ type: "file", id })}
        />
      )}
      {editing && (
        <Editor
          editing={editing}
          data={data}
          onDone={() => setEditing(null)}
          onDeleteSeries={(id) => {
            setEditing(null);
            setDeletingSeries(id);
          }}
        />
      )}
      {versionsOf && (
        <VersionsDialog
          current={versionsOf}
          earlier={data.earlier?.[versionsOf.id] ?? []}
          onClose={() => setVersionsOf(null)}
          onOpen={(f, list) => {
            setVersionsOf(null);
            openFile(f, list);
          }}
          onDownload={(f) =>
            void downloadFile(f.id).catch((err) =>
              setNotice(err instanceof Error ? err.message : "Couldn't download the file."),
            )
          }
          onReplace={() => {
            setReplacing(versionsOf);
            setVersionsOf(null);
            replacePicker.current?.click();
          }}
          onDelete={(f) => {
            setVersionsOf(null);
            setDeletingFiles([f.id]);
          }}
        />
      )}
      {pending && (
        <Filing
          pending={pending}
          setPending={setPending}
          series={data.series}
          collections={data.collections}
          defaultSeriesId={treeSeriesId ?? data.series[0]?.id ?? "new"}
          defaultSeason={openSeason?.number}
          defaultCollectionId={view.type === "collection" ? view.id : ""}
          onCancel={() => setPending(null)}
          onUpload={startUpload}
        />
      )}
    </div>
  );
}

const DRAG_TYPE = "application/x-beat-sheet-files";
type DropTarget = Destination | { type: "collection"; collectionId: string };
type UploadForm = { seriesId: string; newTitle: string; season: string; collectionId: string };
const count = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
const needsWatermarkKind = (f: FileRow) =>
  f.status === "ready" && !f.source_file_id && (f.kind === "still" || f.kind === "episode");
/** A still or episode original with no watermarked copy yet. */
const needsWatermark = (f: FileRow, watermarked: Set<string>) => needsWatermarkKind(f) && !watermarked.has(f.id);

function friendly(message: string): string {
  if (/413|too large|exceeded/i.test(message)) return "The file is too large.";
  if (/401|403|signature|jwt|expired/i.test(message)) return "The upload link ran out. Add the file again.";
  if (/network|failed to fetch|offline/i.test(message))
    return "The connection dropped. Try again when you're back online.";
  return "The upload stopped. Try again.";
}

type Layout = "list" | "grid";
type RowActions = {
  /** When the page opened: used to tell a stopped upload from one in progress. */
  now: number;
  collections: Collection[];
  layout: Layout;
  onToggleCollection: (f: FileRow, collectionId: string, add: boolean) => void;
  onDelete: (f: FileRow) => void;
  onOpen: (f: FileRow, list: FileRow[]) => void;
  onEdit: (f: FileRow) => void;
  onDownload: (f: FileRow) => void;
  onWatermark: (f: FileRow) => void;
  onReplace: (f: FileRow) => void;
  onVersions: (f: FileRow) => void;
  selected: Set<string>;
  selecting: boolean;
  onSelect: (id: string, shift: boolean) => void;
  onDragFiles: (e: DragEvent<HTMLElement>, id: string) => void;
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
/** Status shows only when a file isn't ready. */
function Status({ f, now }: { f: FileRow; now: number }) {
  if (f.status === "ready") return null;
  if (f.status === "rejected")
    return <span className={`${s.status} ${s.statusBad}`}>{f.reject_reason ?? "Refused"}</span>;
  // Same rule as Home: still "uploading" an hour later means the upload stopped.
  const stopped = now - Date.parse(f.created_at) >= STUCK_AFTER_MS;
  return stopped ? (
    <span className={`${s.status} ${s.statusStopped}`} title="Delete it, then add the file again.">
      Upload stopped: delete it and add it again
    </span>
  ) : (
    <span className={`${s.status} ${s.statusBusy}`}>Uploading</span>
  );
}

type ListProps = RowActions & {
  files: FileRow[];
  describe?: (f: FileRow) => string;
  /** One list in kind order, without the small headings (a series kit or an episode, where each row says its kind). */
  flat?: boolean;
};

/** Files group by what they are, in this order, under small headings (only when there's more than one kind). */
const KIND_ORDER = ["episode", "still", "script", "song", "logo"];
const KIND_GROUP: Record<string, string> = {
  episode: "Video",
  still: "Stills",
  script: "Scripts",
  song: "Songs",
  logo: "Logos",
};

function FileList({ files, flat, ...rest }: ListProps) {
  if (flat) {
    const rank = (k: string) => (KIND_ORDER.includes(k) ? KIND_ORDER.indexOf(k) : KIND_ORDER.length);
    return <OneKind files={[...files].sort((a, b) => rank(a.kind) - rank(b.kind))} {...rest} />;
  }
  const kinds = KIND_ORDER.filter((k) => files.some((f) => f.kind === k));
  const others = files.filter((f) => !KIND_ORDER.includes(f.kind));
  if (kinds.length + (others.length ? 1 : 0) < 2) return <OneKind files={files} {...rest} />;
  return (
    <>
      {kinds.map((k) => (
        <div key={k} className={s.kindGroup}>
          <h4 className={s.kindHead}>
            {k === "episode" ? "Episode video" : KIND_GROUP[k]}{" "}
            <span className={s.count}>{pieceCount(files.filter((f) => f.kind === k))}</span>
          </h4>
          <OneKind files={files.filter((f) => f.kind === k)} {...rest} />
        </div>
      ))}
      {others.length > 0 && <OneKind files={others} {...rest} />}
    </>
  );
}

/** Each watermarked copy sits right under the original it came from. */
function OneKind({ files, ...rest }: ListProps) {
  const copiesOf = new Map<string, FileRow[]>();
  for (const f of files)
    if (f.source_file_id) copiesOf.set(f.source_file_id, [...(copiesOf.get(f.source_file_id) ?? []), f]);
  const ordered: FileRow[] = [];
  for (const f of files) {
    if (f.source_file_id) continue;
    ordered.push(f, ...(copiesOf.get(f.id) ?? []));
    copiesOf.delete(f.id);
  }
  // Copies whose original isn't shown here (outside this collection, or deleted) still show, at the end.
  for (const rest of copiesOf.values()) ordered.push(...rest);
  return <FileRows files={ordered} {...rest} />;
}

function FileRows({ files, describe, ...a }: ListProps) {
  const menu = (f: FileRow, className?: string) => (
    <FileMenu
      name={f.original_name}
      inCollections={a.collections.filter((c) => c.file_ids.includes(f.id)).map((c) => c.id)}
      collections={a.collections}
      canOpen={f.status === "ready"}
      className={className}
      onOpen={() => a.onOpen(f, files)}
      onEdit={() => a.onEdit(f)}
      onToggleCollection={(id, add) => a.onToggleCollection(f, id, add)}
      onDownload={() => a.onDownload(f)}
      onWatermark={
        f.status === "ready" && !f.source_file_id && (f.kind === "still" || f.kind === "episode")
          ? () => a.onWatermark(f)
          : undefined
      }
      onReplace={f.status === "ready" && !f.source_file_id ? () => a.onReplace(f) : undefined}
      versions={f.version}
      onVersions={() => a.onVersions(f)}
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
    <>
      <span className={`${s.kind} ${s[`k_${f.kind}`] ?? ""}`}>{KIND_LABEL[f.kind as Kind] ?? f.kind}</span>
      {f.version && (
        <button className={s.versionBadge} onClick={() => a.onVersions(f)} title="See earlier versions">
          v{f.version}
        </button>
      )}
    </>
  );

  if (a.layout === "grid") {
    return (
      <ul className={s.grid}>
        {files.map((f) => (
          <li
            key={f.id}
            className={`${s.card} ${f.source_file_id ? s.cardCopy : ""} ${a.selecting ? s.selecting : ""}`}
            data-picked={a.selected.has(f.id) ? "true" : undefined}
            draggable={f.status === "ready"}
            onDragStart={(e) => a.onDragFiles(e, f.id)}
          >
            <div className={s.cardTile}>
              <Check
                id={f.id}
                name={f.original_name}
                checked={a.selected.has(f.id)}
                onSelect={a.onSelect}
                className={s.cardCheck}
              />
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
                {f.source_file_id && <Copy outdated={f.outdated} />}
              </span>
              {menu(f, s.cardMenu)}
              {f.note && <span className={s.noteDot} title={`Note: ${f.note}`} />}
              {f.status !== "ready" && (
                <span className={s.cardStatus}>
                  <Status f={f} now={a.now} />
                </span>
              )}
            </div>
            <span className={s.cardName} title={f.original_name}>
              {f.original_name}
            </span>
            <span className={s.sub}>
              {formatBytes(f.size_bytes)}
              {f.found && <> · {f.found}</>}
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
        <li
          key={f.id}
          className={`${s.file} ${f.source_file_id ? s.copy : ""}`}
          data-picked={a.selected.has(f.id) ? "true" : undefined}
          draggable={f.status === "ready"}
          onDragStart={(e) => a.onDragFiles(e, f.id)}
        >
          <Check id={f.id} name={f.original_name} checked={a.selected.has(f.id)} onSelect={a.onSelect} />
          {f.source_file_id && (
            <span className={s.copyMark} aria-hidden="true">
              ↳
            </span>
          )}
          <Tile kind={f.kind} url={f.thumb_url} />
          <span className={s.fileMain}>
            <span className={s.fileName} title={f.original_name}>
              {name(f)}
            </span>
            <span className={s.sub}>
              {label(f)}
              {f.source_file_id && <Copy outdated={f.outdated} />}
              {f.found && <span>{f.found}</span>}
              {describe && describe(f) && <span>{describe(f)}</span>}
              <Status f={f} now={a.now} />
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

const Copy = ({ outdated }: { outdated?: boolean }) =>
  outdated ? (
    <span
      className={`${s.copyBadge} ${s.outdatedBadge}`}
      title="Made from an earlier version. Watermark the new one again."
    >
      Watermarked · out of date
    </span>
  ) : (
    <span className={s.copyBadge}>Watermarked</span>
  );

type DropProps = (key: string, to: DropTarget) => Record<string, unknown>;

function SeriesView({
  files,
  allFiles,
  seasons,
  episodes,
  onEditEpisode,
  onOpenEpisode,
  dropProps,
  seriesId,
  readings,
  storyNotes,
  onChanged,
  ...actions
}: RowActions & {
  seriesId: string;
  readings: ScriptReadingRow[];
  storyNotes: StoryNotesRow[];
  onChanged: () => void;
  files: FileRow[];
  /** Every current file, so an episode's stage is right even while the list is filtered. */
  allFiles: FileRow[];
  seasons: Season[];
  episodes: Episode[];
  onEditEpisode: (ep: Episode) => void;
  onOpenEpisode: (ep: Episode) => void;
  dropProps: DropProps;
}) {
  // The series kit: what the series has to work with, in one card at the top. The script (with
  // what it contains), the songs, and stills not tied to an episode, under their season.
  const seriesWide = files.filter((f) => !f.season_id);
  const seasonStills = seasons
    .map((season) => ({ season, files: files.filter((f) => f.season_id === season.id && !f.episode_id) }))
    .filter((x) => x.files.length > 0);
  const scriptFiles = seriesWide.filter((f) => f.kind === "script");
  const restOfKit = seriesWide.filter((f) => f.kind !== "script");
  const scripts = scriptFiles.filter((f) => !f.source_file_id);
  // The series' script (the newest, if there are several), even while the list is filtered.
  const script = allFiles.find(
    (f) => f.kind === "script" && f.series_id === seriesId && !f.season_id && !f.source_file_id && f.status === "ready",
  );
  const showScript = Boolean(script && scriptFiles.some((f) => f.id === script.id));
  return (
    <div className={s.series}>
      {(seriesWide.length > 0 || seasonStills.length > 0) && (
        <section className={s.season} aria-labelledby="kit-h">
          <h2 id="kit-h" className={s.h2}>
            Series kit
          </h2>
          <div className={s.epCard}>
            {scriptFiles.length > 0 && <FileList files={scriptFiles} flat {...actions} />}
            {showScript && script && (
              <ScriptPanel
                file={script}
                reading={readings.find((r) => r.file_id === script.id) ?? null}
                notes={storyNotes.find((n) => n.file_id === script.id) ?? null}
                seasons={seasons}
                episodes={episodes}
                onChanged={onChanged}
              />
            )}
            {scripts.length > 1 && (
              <p className={s.muted}>
                A series has one script. To update it, choose <b>Replace with a new version</b> in its ⋯ menu; the old
                one is kept as an earlier version.
              </p>
            )}
            {restOfKit.length > 0 && <FileList files={restOfKit} flat {...actions} />}
            {seasonStills.map(({ season, files: loose }) => (
              <div key={season.id} className={s.kindGroup}>
                <h4 className={s.kindHead}>
                  Season {season.number} stills, not tied to an episode{" "}
                  <span className={s.count}>{pieceCount(loose)}</span>
                </h4>
                <FileList files={loose} flat {...actions} />
              </div>
            ))}
          </div>
        </section>
      )}
      {seasons.map((season) => {
        // Files not tied to an episode are in the series kit, so a season here is its episodes.
        const inSeason = files.filter((f) => f.season_id === season.id && f.episode_id);
        if (!inSeason.length) return null;
        const eps = episodes.filter((e) => e.season_id === season.id);
        return (
          <section key={season.id} className={s.season}>
            <h2
              id={`season-${season.id}`}
              className={`${s.h2} ${s.dropZone}`}
              {...dropProps(`season-h:${season.id}`, { type: "season", seasonId: season.id })}
            >
              Season {season.number} episodes
            </h2>
            {eps.map((ep) => {
              const inEp = inSeason.filter((f) => f.episode_id === ep.id);
              if (!inEp.length) return null;
              const progress = episodeProgress(ep, allFiles);
              return (
                <article key={ep.id} id={`episode-${ep.id}`} className={s.epCard}>
                  <div
                    className={`${s.epHead} ${s.dropZone}`}
                    {...dropProps(`episode-h:${ep.id}`, { type: "episode", episodeId: ep.id })}
                  >
                    <h3 className={s.epName}>
                      <button className={s.epOpen} onClick={() => onOpenEpisode(ep)}>
                        Episode {ep.number}
                        {ep.title && <span className={s.epTitle}>: {ep.title}</span>}
                      </button>
                    </h3>
                    <StageTrack progress={progress} posted={ep.posted_on ? formatDay(ep.posted_on) : null} />
                    <span className={s.grow} />
                    <EditButton onClick={() => onEditEpisode(ep)} label={`Edit episode ${ep.number}`} />
                    <button className={s.ghostSmall} onClick={() => onOpenEpisode(ep)}>
                      Open
                    </button>
                  </div>
                  {ep.synopsis && <p className={s.synopsis}>{ep.synopsis}</p>}
                  <FileList files={inEp} flat {...actions} />
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/** One episode: where it is (five stages, with the next step), then its files. */
function EpisodeView({
  episode,
  files,
  allFiles,
  shotReady,
  shotNotes,
  cuts,
  seriesHref,
  onAdd,
  onSaved,
  ...actions
}: RowActions & {
  episode: Episode;
  files: FileRow[];
  allFiles: FileRow[];
  shotReady: ShotReady[];
  shotNotes: ShotNotesRow[];
  cuts: CutSummary[];
  seriesHref: string | null;
  onAdd: () => void;
  onSaved: () => void;
}) {
  const episodeCuts = cuts.filter((c) => c.episode_ids.includes(episode.id));
  // Shot notes are read from the episode's video (the original, newest version).
  const video = shotReady.find((r) => r.episode_id === episode.id);
  // Ticks show straight away; the page's fresh data then takes over (the view is keyed on it).
  const [readyNow, setReadyNow] = useState(Boolean(episode.ready_at));
  const progress = episodeProgress({ ...episode, ready_at: readyNow ? (episode.ready_at ?? "now") : null }, allFiles);
  const stills = allFiles.filter(
    (f) => f.episode_id === episode.id && f.kind === "still" && !f.source_file_id && f.status === "ready",
  ).length;
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [editingPost, setEditingPost] = useState(false);
  const [postOn, setPostOn] = useState(episode.posted_on ?? today);
  const [tiktok, setTiktok] = useState(episode.posted_tiktok ?? false);
  const [instagram, setInstagram] = useState(episode.posted_instagram ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: object): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await postJson(`/api/episodes/${episode.id}`, body, "PATCH");
      setEditingPost(false);
      onSaved();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const mark = (stage: Stage) =>
    passed(progress, stage) ? s.stepDone : progress.at === stage ? s.stepNow : s.stepLater;
  const showPostForm = !episode.posted_on || editingPost;

  return (
    <div className={s.series}>
      <section className={s.epCard} aria-labelledby="stages-h">
        <h2 id="stages-h" className={s.h2}>
          Progress
        </h2>
        <ol className={s.steps2}>
          <li className={mark("upload")}>
            <b>{STAGE_LABEL.upload}</b>
            {progress.done.upload ? (
              <span>The episode video is in.</span>
            ) : (
              <span>
                <button className={s.link} onClick={onAdd}>
                  Add the episode video
                </button>
              </span>
            )}
          </li>
          <li className={mark("gather")}>
            <b>{STAGE_LABEL.gather}</b>
            {progress.done.gather ? (
              <span>
                {stills} {stills === 1 ? "still" : "stills"} for the poster frame and thumbnail.
              </span>
            ) : (
              <span>
                <button className={s.link} onClick={onAdd}>
                  Add a still
                </button>{" "}
                for the poster frame and thumbnail. A song is optional.
              </span>
            )}
          </li>
          <li className={mark("watermark")}>
            <b>{STAGE_LABEL.watermark}</b>
            {progress.done.watermark ? (
              <span>The video has a watermarked copy.</span>
            ) : progress.videoId ? (
              <span>
                <Link href={`/watermark?files=${progress.videoId}`}>Watermark the video</Link>
              </span>
            ) : (
              <span>After the video is in.</span>
            )}
          </li>
          <li className={mark("ready")}>
            <b>{STAGE_LABEL.ready}</b>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={readyNow}
                disabled={busy}
                onChange={(e) => {
                  const on = e.target.checked;
                  setReadyNow(on);
                  void save({ ready: on }).then((ok) => ok || setReadyNow(!on));
                }}
              />
              It&apos;s good to go
            </label>
          </li>
          <li className={mark("posted")}>
            <b>{STAGE_LABEL.posted}</b>
            {showPostForm ? (
              <form
                className={s.postForm}
                onSubmit={(e) => {
                  e.preventDefault();
                  void save({ posted: { on: postOn, tiktok, instagram } });
                }}
              >
                <label className={s.fieldSmall}>
                  <span>Day</span>
                  <input
                    className={s.input}
                    type="date"
                    value={postOn}
                    max={today}
                    onChange={(e) => setPostOn(e.target.value)}
                  />
                </label>
                <label className={s.toggle}>
                  <input type="checkbox" checked={tiktok} onChange={(e) => setTiktok(e.target.checked)} />
                  TikTok
                </label>
                <label className={s.toggle}>
                  <input type="checkbox" checked={instagram} onChange={(e) => setInstagram(e.target.checked)} />
                  Instagram
                </label>
                <button className={s.ghost} type="submit" disabled={busy || !postOn || (!tiktok && !instagram)}>
                  Mark posted
                </button>
                {editingPost && (
                  <button type="button" className={s.link} onClick={() => setEditingPost(false)}>
                    Cancel
                  </button>
                )}
              </form>
            ) : (
              <span>
                {formatDay(episode.posted_on!)} on{" "}
                {postedWhere(Boolean(episode.posted_tiktok), Boolean(episode.posted_instagram))}.{" "}
                <button className={s.link} onClick={() => setEditingPost(true)}>
                  Change
                </button>
                <span className={s.sep} aria-hidden="true">
                  ·
                </span>
                <button className={s.link} disabled={busy} onClick={() => void save({ posted: null })}>
                  Mark as not posted
                </button>
              </span>
            )}
          </li>
        </ol>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </section>

      <section className={s.season}>
        <h2 className={s.h2}>Files</h2>
        {files.length ? (
          <FileList files={files} flat {...actions} />
        ) : (
          <div className={s.empty}>
            <p className={s.emptyTitle}>No files in this episode yet.</p>
            <button className={s.link} onClick={onAdd}>
              Add files
            </button>
          </div>
        )}
      </section>

      {video && (
        <ShotNotesPanel
          ready={video}
          row={shotNotes.find((n) => n.file_id === video.file_id) ?? null}
          seriesHref={seriesHref}
          onChanged={onSaved}
        />
      )}

      <section className={s.epCard} aria-labelledby="cuts-h">
        <div className={s.cutsHead}>
          <h2 id="cuts-h" className={s.h2}>
            Cuts
          </h2>
          <Link href={`/cuts/new?episode=${episode.id}`} className={s.primary}>
            New cut
          </Link>
        </div>
        {episodeCuts.length === 0 ? (
          <p className={s.muted}>A teaser, trailer, episode promo or fan montage made from this episode.</p>
        ) : (
          <ul className={s.cutList}>
            {episodeCuts.map((c) => (
              <li key={c.id}>
                <Link href={`/cuts/${c.id}`} className={s.link}>
                  {c.title}
                </Link>
                <span className={s.muted}>
                  Changed {new Date(c.updated_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Filing({
  pending,
  setPending,
  series,
  collections,
  defaultSeriesId,
  defaultSeason,
  defaultCollectionId,
  onCancel,
  onUpload,
}: {
  pending: Pending[];
  setPending: (p: Pending[]) => void;
  series: Series[];
  collections: Collection[];
  defaultSeriesId: string;
  defaultSeason?: number;
  defaultCollectionId: string;
  onCancel: () => void;
  onUpload: (form: UploadForm) => Promise<void>;
}) {
  const guessedSeason = pending.map((p) => guessSeason(p.file.name)).find((n) => n !== null);
  const [seriesId, setSeriesId] = useState(defaultSeriesId);
  const [newTitle, setNewTitle] = useState("");
  const [season, setSeason] = useState(String(guessedSeason ?? defaultSeason ?? 1));
  const [collectionId, setCollectionId] = useState(defaultCollectionId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usable = pending.filter((p) => !p.problem && !p.skip);
  const checking = pending.some((p) => !p.problem && p.hash === undefined);
  const onlyScripts = usable.length > 0 && usable.every((p) => isSeriesWide(p.kind));
  const noEpisode = usable.some((p) => p.kind === "still" && !p.episode);
  const missing = usable.find((p) => !p.kind) ?? usable.find((p) => p.kind === "episode" && !p.episode);
  const ready = usable.length > 0 && !checking && !missing && (seriesId !== "new" || newTitle.trim().length > 0);

  const set = (i: number, patch: Partial<Pending>) =>
    setPending(pending.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onUpload({ seriesId, newTitle, season, collectionId });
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
          {!onlyScripts && (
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
          )}
        </div>

        {collections.length > 0 && (
          <label className={s.field}>
            <span>Also add to a collection (optional)</span>
            <select className={s.select} value={collectionId} onChange={(e) => setCollectionId(e.target.value)}>
              <option value="">No collection</option>
              {collections.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <ul className={s.pending}>
          {pending.map((p, i) => (
            <li key={i} className={s.pendingRow}>
              <span className={s.fileName} title={p.file.name}>
                {p.file.name}
                <span className={s.where2}>{formatBytes(p.file.size)}</span>
              </span>
              {p.problem ? (
                <span className={s.bad}>{p.problem} It will be skipped.</span>
              ) : p.duplicate && p.skip ? (
                <span className={s.dupe}>
                  Already in the library{p.duplicate.deleted ? " (in Recently deleted)" : ""}
                  {p.duplicate.where ? `: ${p.duplicate.where}` : ""}. Skipped.{" "}
                  <button className={s.link} onClick={() => set(i, { skip: false })}>
                    Upload anyway
                  </button>
                </span>
              ) : (
                <>
                  <select
                    className={s.select}
                    aria-label={`What ${p.file.name} is`}
                    value={p.kind}
                    onChange={(e) => set(i, { kind: e.target.value as Kind })}
                  >
                    <option value="">What is it?</option>
                    {UPLOAD_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {KIND_LABEL[k]}
                      </option>
                    ))}
                  </select>
                  {!isSeriesWide(p.kind) ? (
                    <input
                      className={s.epInput}
                      type="number"
                      min={1}
                      max={999}
                      placeholder="Episode #"
                      aria-label={`Episode number for ${p.file.name}`}
                      value={p.episode}
                      onChange={(e) => set(i, { episode: e.target.value })}
                    />
                  ) : (
                    <span className={s.muted}>Whole series</span>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>

        {missing && <p className={s.muted}>Choose what each file is, and an episode number for each episode.</p>}
        {checking && <p className={s.muted}>Checking for files already in the library…</p>}
        {noEpisode && !missing && (
          <p className={s.muted}>
            Stills without an episode number go in the series kit, under their season. The script and songs always go to
            the whole series.
          </p>
        )}
        {usable.some((p) => /logo|watermark/i.test(p.file.name)) && (
          <p className={s.muted}>
            A watermark logo? Add it in <Link href="/settings">Settings → Watermarks</Link> instead, so the Watermark
            tab can use it.
          </p>
        )}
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
            {busy
              ? "Starting…"
              : usable.length === 0 && !checking
                ? "Nothing new to upload"
                : `Upload ${usable.length}`}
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
  initial = "",
  maxLength,
  taken,
  action,
  onCancel,
  onSave,
  deleteLabel,
  onDelete,
}: {
  title: string;
  label: string;
  placeholder: string;
  hint: string;
  initial?: string;
  maxLength: number;
  taken: string[];
  action: string;
  onCancel: () => void;
  onSave: (name: string) => Promise<void>;
  /** A delete button at the far side of the actions, for something that can be deleted. */
  deleteLabel?: string;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const trimmed = name.trim();
  const duplicate = taken.some((t) => t.trim().toLowerCase() === trimmed.toLowerCase());

  useEffect(() => {
    input.current?.select();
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
          {onDelete && (
            <button type="button" className={`${s.link} ${s.actionsDelete}`} onClick={onDelete} disabled={busy}>
              {deleteLabel}
            </button>
          )}
          <button type="button" className={s.ghost} onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={s.primary} disabled={!trimmed || duplicate || busy}>
            {busy ? "Saving…" : action}
          </button>
        </div>
      </form>
    </div>
  );
}

async function patch(url: string, body: Record<string, string | null>) {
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
function Editor({
  editing,
  data,
  onDone,
  onDeleteSeries,
}: {
  editing: Editing;
  data: LibraryData;
  onDone: () => void;
  onDeleteSeries: (id: string) => void;
}) {
  const router = useRouter();
  const save = (url: string, initial: Record<string, string>) => async (values: Record<string, string>) => {
    await patch(url, changedOnly(values, initial));
    router.refresh();
    onDone();
  };

  if (editing.type === "series") {
    const series = data.series.find((x) => x.id === editing.id);
    if (!series) return null;
    const marks = data.watermarks ?? [];
    const initial = {
      title: series.title,
      description: series.description ?? "",
      defaultWatermarkId: series.default_watermark_id ?? "",
      frame: series.frame ?? "vertical",
    };
    const saveSeries = async (values: Record<string, string>) => {
      const changes: Record<string, string | null> = changedOnly(values, initial);
      if ("defaultWatermarkId" in changes) changes.defaultWatermarkId = changes.defaultWatermarkId || null;
      await patch(`/api/series/${series.id}`, changes);
      router.refresh();
      onDone();
    };
    const accountDefault = marks.find((m) => m.is_default)?.name;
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
          {
            key: "frame",
            label: "Frame",
            kind: "choice" as const,
            max: 0,
            initial: initial.frame,
            options: [
              { value: "vertical", label: "Vertical (9:16), made for phones" },
              { value: "wide", label: "Widescreen (16:9), for a bigger screen" },
            ],
            hint: "The shape the whole series is shot in. Episodes export in it; a widescreen series also gets tall promos for TikTok and Reels.",
          },
          ...(marks.length > 1
            ? [
                {
                  key: "defaultWatermarkId",
                  label: "Watermark",
                  kind: "choice" as const,
                  max: 0,
                  initial: initial.defaultWatermarkId,
                  options: [
                    { value: "", label: accountDefault ? `Your default (${accountDefault})` : "Your default" },
                    ...marks.map((m) => ({ value: m.id, label: m.name })),
                  ],
                  hint: "The one the Watermark tab starts with for this series' stills and episodes.",
                },
              ]
            : []),
        ]}
        onSave={saveSeries}
        onCancel={onDone}
        danger={{ label: "Delete series…", onClick: () => onDeleteSeries(series.id) }}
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
