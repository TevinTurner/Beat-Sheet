"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import {
  CAP_MAX_USD,
  CAP_MIN_USD,
  counted,
  formatUsd,
  monthSpend,
  PURPOSE_LABEL,
  type AiUsageRow,
} from "@/lib/ai-usage";
import lib from "../library/library.module.css";
import s from "./settings.module.css";

const when = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

/** Settings → Usage: this month's AI spend against the cap, each call, and the cap itself. */
export function UsagePanel({ rows, capUsd }: { rows: AiUsageRow[]; capUsd: number }) {
  const router = useRouter();
  const [cap, setCap] = useState(String(capUsd));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const capId = useId();
  const spent = monthSpend(rows);
  const share = capUsd > 0 ? Math.min(spent / capUsd, 1) : 1;
  const waiting = rows.some((r) => r.status === "reserved");

  async function save() {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const res = await fetch("/api/settings/ai-cap", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ capUsd: Number(cap) }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't save the cap.");
      setSaved("Saved.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the cap.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="usage" className={s.usage} aria-labelledby={`${capId}-h`}>
      <h2 id={`${capId}-h`} className={s.section}>
        Usage
      </h2>
      <p className={lib.muted}>
        What the AI has cost this month. When the cap is reached, the AI stops reading episodes and helping with cuts
        until the 1st or until you raise the cap. Everything else keeps working.
      </p>

      <div className={s.meter}>
        <div className={s.meterLine}>
          <b>{formatUsd(spent)}</b> of your {formatUsd(capUsd)} cap this month
          {waiting && <span className={lib.muted}> (includes calls still running, at their most)</span>}
        </div>
        <div
          className={s.meterBar}
          role="meter"
          aria-label="AI spend this month"
          aria-valuemin={0}
          aria-valuemax={capUsd}
          aria-valuenow={Number(spent.toFixed(2))}
          aria-valuetext={`${formatUsd(spent)} of ${formatUsd(capUsd)}`}
        >
          <span style={{ width: `${share * 100}%` }} data-full={share >= 1 || undefined} />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className={lib.muted}>Nothing yet this month.</p>
      ) : (
        <table className={s.calls}>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">What</th>
              <th scope="col" className={s.num}>
                Cost
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{when.format(new Date(r.created_at))}</td>
                <td>
                  {PURPOSE_LABEL[r.purpose] ?? "AI"}: {r.label}
                  {r.status === "reserved" && <span className={lib.muted}> · running</span>}
                  {r.status === "failed" && <span className={lib.muted}> · didn&apos;t finish</span>}
                </td>
                <td className={s.num}>{formatUsd(counted(r))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className={s.row}>
        <label htmlFor={capId} className={s.label}>
          Monthly cap
        </label>
        <div>
          <span className={s.capField}>
            $
            <input
              id={capId}
              className={s.input}
              type="number"
              inputMode="numeric"
              min={CAP_MIN_USD}
              max={CAP_MAX_USD}
              step={1}
              value={cap}
              aria-describedby={`${capId}-hint`}
              onChange={(e) => {
                setCap(e.target.value);
                setSaved(null);
              }}
            />
            <button className={lib.primary} disabled={busy || cap === String(capUsd)} onClick={save}>
              {busy ? "Saving…" : "Save"}
            </button>
          </span>
          <span id={`${capId}-hint`} className={s.hint}>
            Whole dollars, {CAP_MIN_USD} to {CAP_MAX_USD}. Keep it under the spending limit set in Anthropic&apos;s
            Console, which stays the safety net behind it.
          </span>
          <p role="status" className={lib.ok}>
            {saved}
          </p>
          {error && (
            <p className={lib.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
      <p className={lib.muted}>
        Costs are worked out from Anthropic&apos;s list prices as each call finishes, so they&apos;re estimates.
        Anthropic&apos;s bill is the final word.
      </p>
    </section>
  );
}
