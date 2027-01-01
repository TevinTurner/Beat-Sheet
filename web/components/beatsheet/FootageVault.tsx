"use client";

import { useEffect, useState } from "react";
import { clock, type DailiesItem } from "@/lib/dailies";
import { VAULT_BYTES, deleteFootage, listFootage, megabytes, type FootageRow } from "@/lib/footage";

const WHEN = new Intl.DateTimeFormat(undefined, { month: "short", day: "2-digit" });

/** Everything kept in private storage: the meter, each file, and the way back to the tray. */
export function FootageVault({
  refreshKey,
  items,
  onAdd,
}: {
  refreshKey: number;
  items: DailiesItem[];
  onAdd: (row: FootageRow) => void;
}) {
  const [rows, setRows] = useState<FootageRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    listFootage()
      .then((r) => live && (setRows(r), setError(null)))
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : "Couldn't read your footage."));
    return () => {
      live = false;
    };
  }, [refreshKey]);

  async function remove(row: FootageRow) {
    setBusy(row.id);
    try {
      await deleteFootage(row);
      setRows((list) => (list ?? []).filter((r) => r.id !== row.id));
      setConfirm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete that file.");
    } finally {
      setBusy(null);
    }
  }

  const used = (rows ?? []).reduce((s, r) => s + r.size, 0);
  const share = Math.min(1, used / VAULT_BYTES);
  const inTray = new Set(items.map((i) => i.footageId).filter(Boolean));
  const shown = all ? (rows ?? []) : (rows ?? []).slice(0, 6);

  return (
    <section aria-labelledby="vault-title" className="rounded-[4px] border border-hairline bg-slate-matte">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-3">
        <h2 id="vault-title" className="font-mono text-[11px] tracking-[0.18em] text-amber-tungsten">
          STORED FOOTAGE // VAULT
        </h2>
        {rows && (
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px] tracking-[0.14em] text-ink-muted">
              {megabytes(used)} OF {megabytes(VAULT_BYTES)}
            </span>
            <span
              role="meter"
              aria-label="Storage used"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(share * 100)}
              className="block h-1 w-28 overflow-hidden rounded-[1px] bg-obsidian"
            >
              <span
                className={`block h-1 ${share > 0.9 ? "bg-tally-red" : "bg-amber-tungsten"}`}
                style={{ width: `${Math.max(share * 100, used ? 2 : 0)}%` }}
              />
            </span>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="px-5 pt-3 text-[13px] text-tally-red">
          {error}
        </p>
      )}
      {!rows && !error ? (
        <p className="px-5 py-4 font-mono text-[11px] tracking-[0.12em] text-ink-muted">OPENING THE VAULT…</p>
      ) : rows && rows.length === 0 ? (
        <p className="px-5 py-4 text-[13px] text-ink-muted">
          Nothing stored yet. Files you drop in the tray are saved here, up to 50 MB each.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-hairline">
            {shown.map((r) => (
              <li key={r.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] text-ink-primary" title={r.name}>
                    {r.name}
                  </p>
                  <p className="font-mono text-[10px] tracking-[0.1em] text-ink-muted">
                    {r.kind === "video" ? "CLIP" : r.kind === "audio" ? "SCORE" : "STAMP"}
                    {r.duration_sec ? ` · ${clock(r.duration_sec)}` : ""} · {megabytes(r.size)} ·{" "}
                    {WHEN.format(new Date(r.created_at)).toUpperCase()}
                    {r.hearing?.dialogue.length ? ` · ${r.hearing.dialogue.length} LINES HEARD` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {confirm === r.id ? (
                    <>
                      <button type="button" className="key" onClick={() => setConfirm(null)}>
                        Keep
                      </button>
                      <button
                        type="button"
                        className="key text-tally-red"
                        disabled={busy === r.id}
                        onClick={() => void remove(r)}
                      >
                        {busy === r.id ? "Deleting…" : "Delete for good"}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="key"
                        disabled={inTray.has(r.id)}
                        onClick={() => onAdd(r)}
                        aria-label={`Put ${r.name} in the tray`}
                      >
                        {inTray.has(r.id) ? "In the tray" : "Add to tray"}
                      </button>
                      <button
                        type="button"
                        className="key"
                        onClick={() => setConfirm(r.id)}
                        aria-label={`Delete ${r.name} from storage`}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {(rows?.length ?? 0) > 6 && (
            <div className="border-t border-hairline px-5 py-2">
              <button
                type="button"
                className="font-mono text-[10px] tracking-[0.14em] text-ink-muted hover:text-ink-primary"
                onClick={() => setAll((a) => !a)}
              >
                {all ? "SHOW THE LATEST 6" : `SHOW ALL ${rows?.length}`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
