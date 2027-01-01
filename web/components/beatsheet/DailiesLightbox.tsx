"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { MAX_ITEMS, clock, stampFor, type DailiesItem } from "@/lib/dailies";
import { MAX_SAVED_BYTES, probeItem, saveFootage } from "@/lib/footage";
import { ACCEPT_ATTRIBUTE, MediaFileSchema } from "@/lib/security";

/**
 * The illuminated contact-sheet tray. One drop takes video, audio and a PNG watermark together;
 * each file is checked, kept in the browser as a blob: URL and saved straight to private storage (never through a
 * serverless function, so no serverless payload
 * limit), and read for its duration and a still.
 */
export function DailiesLightbox({
  items,
  setItems,
  onSaved,
}: {
  items: DailiesItem[];
  setItems: Dispatch<SetStateAction<DailiesItem[]>>;
  /** A file reached the vault. */
  onSaved: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const update = (id: string, patch: Partial<DailiesItem>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  function add(files: File[]) {
    const problems: string[] = [];
    const room = MAX_ITEMS - items.length;
    const accepted: DailiesItem[] = [];
    for (const file of files) {
      const parsed = MediaFileSchema.safeParse(file);
      if (!parsed.success) {
        problems.push(parsed.error.issues[0]?.message ?? `${file.name} can't be used.`);
        continue;
      }
      if (accepted.length >= room) {
        problems.push(`The tray holds ${MAX_ITEMS} files. ${file.name} was left out.`);
        continue;
      }
      const url = URL.createObjectURL(file);
      accepted.push({
        id: crypto.randomUUID(),
        name: file.name,
        kind: parsed.data.kind,
        mime: parsed.data.mime,
        size: file.size,
        url,
        duration: null,
        thumbnail: parsed.data.kind === "image" ? url : null,
        width: null,
        height: null,
        status: "reading",
        file,
      });
    }
    setErrors(problems);
    if (!accepted.length) return;
    setItems((list) => [...list, ...accepted]);

    for (const item of accepted) void develop(item);
  }

  /** Read the file, then keep it in the vault so saved cuts can bring it back anywhere. */
  async function develop(item: DailiesItem) {
    const info = await probeItem(item);
    update(item.id, info);
    await keep({ ...item, ...info });
  }

  async function keep(item: DailiesItem) {
    if (item.size > MAX_SAVED_BYTES) {
      update(item.id, { vault: { state: "too-big" } });
      return;
    }
    update(item.id, { vault: { state: "uploading", progress: 0 } });
    try {
      const footageId = await saveFootage(item, (progress) =>
        update(item.id, { vault: { state: "uploading", progress } }),
      );
      update(item.id, { footageId, vault: { state: "saved" } });
      onSaved();
    } catch (err) {
      update(item.id, { vault: { state: "failed", error: err instanceof Error ? err.message : "Upload failed." } });
    }
  }

  function remove(item: DailiesItem) {
    URL.revokeObjectURL(item.url);
    setItems((list) => list.filter((i) => i.id !== item.id));
  }

  return (
    <section
      aria-labelledby="lightbox-title"
      className="overflow-hidden rounded-[4px] border border-hairline bg-lightbox-warm"
    >
      <div className="sprockets" aria-hidden="true" />
      <div className="flex items-center justify-between border-b border-hairline px-5 py-3">
        <h2 id="lightbox-title" className="font-mono text-[11px] tracking-[0.18em] text-amber-tungsten">
          ILLUMINATED DAILIES LIGHTBOX // TRAY 01
        </h2>
        <span className="font-mono text-[10px] tracking-[0.14em] text-ink-muted">
          {String(items.length).padStart(2, "0")}/{MAX_ITEMS}
        </span>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(Array.from(e.dataTransfer.files));
        }}
        className="relative min-h-[340px] p-5"
        style={{
          backgroundImage: over
            ? "radial-gradient(ellipse 70% 60% at 50% 45%, rgba(255, 226, 170, 0.16), rgba(255, 226, 170, 0.03) 70%)"
            : "radial-gradient(ellipse 70% 60% at 50% 45%, rgba(255, 226, 170, 0.07), transparent 75%)",
        }}
      >
        {items.length === 0 ? (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="flex min-h-[300px] w-full flex-col items-center justify-center gap-4 rounded-[3px] text-center"
          >
            <span className="font-serif text-[40px] leading-none text-ink-primary">Lay your dailies on the light.</span>
            <span className="max-w-md text-[14px] leading-relaxed text-ink-muted">
              Drop clips, a score and a PNG watermark here together, or choose files. Each one is saved to your private
              storage, so your cuts reopen with their footage on any device.
            </span>
            <span className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">
              MP4 · MOV ≤ 250 MB &nbsp;/&nbsp; MP3 · WAV ≤ 50 MB &nbsp;/&nbsp; PNG ≤ 5 MB &nbsp;/&nbsp; SAVED UP TO 50
              MB
            </span>
            <span className="key mt-2">Choose files</span>
          </button>
        ) : (
          <>
            <ul
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
              aria-label="Files in the tray"
            >
              {items.map((item) => (
                <Frame
                  key={item.id}
                  item={item}
                  stamp={stampFor(item, items)}
                  onRemove={() => remove(item)}
                  onRetry={() => void keep(item)}
                />
              ))}
            </ul>
            <div className="mt-5 flex items-center justify-between gap-3">
              <p className="text-[13px] text-ink-muted">Drop more onto the tray, any type, in any order.</p>
              <button
                type="button"
                className="key"
                onClick={() => input.current?.click()}
                disabled={items.length >= MAX_ITEMS}
              >
                Add files
              </button>
            </div>
          </>
        )}

        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT_ATTRIBUTE}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            add(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 border-t border-hairline px-5 py-3">
          {errors.map((m, i) => (
            <li key={i} className="flex items-start gap-2 font-mono text-[11px] leading-relaxed text-tally-red">
              <span className="tally mt-[5px] shrink-0" aria-hidden="true" />
              {m}
            </li>
          ))}
        </ul>
      )}
      <div className="sprockets" aria-hidden="true" />
    </section>
  );
}

function Frame({
  item,
  stamp,
  onRemove,
  onRetry,
}: {
  item: DailiesItem;
  stamp: string;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const lines = item.hearing?.dialogue ?? [];
  const tipId = `dialogue-${item.id}`;
  return (
    <li className="group relative">
      <figure
        className="rounded-[2px] border border-black/60 bg-[#0c0b0a] p-1.5"
        tabIndex={lines.length ? 0 : undefined}
        aria-describedby={lines.length ? tipId : undefined}
      >
        <div className="relative aspect-[4/3] overflow-hidden bg-black">
          {item.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob: and data: URLs, drawn in the browser
            <img
              src={item.thumbnail}
              alt=""
              className={`h-full w-full ${item.kind === "image" ? "object-contain p-3" : "object-cover"}`}
              style={
                item.kind === "image"
                  ? {
                      backgroundImage: "repeating-conic-gradient(#1a1a1d 0% 25%, #121214 0% 50%)",
                      backgroundSize: "14px 14px",
                    }
                  : undefined
              }
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {item.kind === "audio" ? (
                <Waveform />
              ) : (
                <span className="font-mono text-[10px] tracking-[0.16em] text-ink-muted">
                  {item.status === "reading" ? "DEVELOPING…" : "NO PREVIEW"}
                </span>
              )}
            </div>
          )}
        </div>
        <figcaption className="mt-1.5 space-y-0.5 px-0.5">
          <span className="block font-mono text-[10px] tracking-[0.08em] text-amber-tungsten">{stamp}</span>
          {item.hearing && !item.hearing.dialogue.length && item.hearing.note && (
            <span className="block font-mono text-[9px] tracking-[0.08em] text-ink-muted">
              {item.hearing.note.toUpperCase()}
            </span>
          )}
          <span className="block truncate text-[12px] text-ink-muted" title={item.name}>
            {item.name}
          </span>
          <VaultLine item={item} onRetry={onRetry} />
        </figcaption>
      </figure>
      {lines.length > 0 && (
        <div
          id={tipId}
          role="tooltip"
          className="pointer-events-none absolute inset-x-1.5 top-1.5 z-20 hidden max-h-[calc(100%-12px)] overflow-hidden rounded-[3px] border border-hairline bg-obsidian/95 p-3 group-focus-within:block group-hover:block"
        >
          <p className="label mb-2">
            Dialogue · {lines.length} {lines.length === 1 ? "line" : "lines"}
          </p>
          <ol className="space-y-1.5">
            {lines.slice(0, 6).map((l, i) => (
              <li key={i} className="grid grid-cols-[44px_1fr] gap-2 text-[12px] leading-snug">
                <span className="font-mono text-[10px] text-amber-tungsten">{clock(l.start)}</span>
                <span className="text-ink-primary">{l.text}</span>
              </li>
            ))}
          </ol>
          {lines.length > 6 && <p className="mt-2 font-mono text-[10px] text-ink-muted">+ {lines.length - 6} more</p>}
        </div>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Take ${item.name} off the tray (it stays in storage)`}
        className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-[2px] border border-hairline bg-obsidian/85 font-mono text-[13px] text-ink-primary opacity-0 transition-opacity hover:text-tally-red focus-visible:opacity-100 group-hover:opacity-100"
      >
        ×
      </button>
    </li>
  );
}

/** Where a file stands in the vault, in one line under its name. */
function VaultLine({ item, onRetry }: { item: DailiesItem; onRetry: () => void }) {
  const v = item.vault;
  if (!v) return null;
  const base = "block font-mono text-[9px] tracking-[0.1em]";
  if (v.state === "uploading")
    return (
      <span className={`${base} text-ink-muted`} role="status">
        SAVING {Math.round(v.progress * 100)}%
        <span className="mt-1 block h-px bg-hairline" aria-hidden="true">
          <span className="block h-px bg-amber-tungsten" style={{ width: `${Math.round(v.progress * 100)}%` }} />
        </span>
      </span>
    );
  if (v.state === "saved") return <span className={`${base} text-amber-tungsten`}>● SAVED</span>;
  if (v.state === "too-big")
    return <span className={`${base} text-ink-muted`}>NOT SAVED · OVER 50 MB, THIS SESSION ONLY</span>;
  return (
    <span className={`${base} text-tally-red`}>
      NOT SAVED ·{" "}
      <button type="button" className="underline underline-offset-2" onClick={onRetry} title={v.error}>
        TRY AGAIN
      </button>
    </span>
  );
}

/** A still, drawn waveform for audio frames (decorative). */
function Waveform() {
  const bars = [4, 9, 6, 14, 10, 18, 12, 7, 15, 20, 11, 6, 13, 17, 8, 5, 12, 16, 9, 4];
  return (
    <svg viewBox="0 0 100 40" className="h-10 w-3/4" aria-hidden="true">
      {bars.map((h, i) => (
        <rect key={i} x={i * 5 + 1} y={20 - h} width="2.5" height={h * 2} rx="1" fill="#E5A93C" opacity="0.75" />
      ))}
    </svg>
  );
}
