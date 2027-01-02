"use client";

import Link from "next/link";
import { useState } from "react";
import { copyParts, type CaptionId } from "@/agents/keyArtAgent";
import { formatUsd } from "@/lib/ai-usage";
import { TROPE_LABEL } from "@/lib/free-music";
import type { ReleasePage } from "@/lib/key-art-data";
import type { Trope } from "@/schemas/creativeDirector";
import c from "../../cuts.module.css";
import type { Run } from "./release-view";
import s from "./release.module.css";

const PACK: Record<CaptionId, { name: string; where: string }> = {
  A_cliffhanger_hook: { name: "A. Cliffhanger hook", where: "TikTok and Reels" },
  B_trope_search_seo: { name: "B. Trope search", where: "Instagram and TikTok search" },
  C_youtube_ctr_pack: { name: "C. YouTube pack", where: "YouTube Shorts and episodes" },
};

export function Captions({ page, off, run, cutId }: { page: ReleasePage; off: boolean; run: Run; cutId: string }) {
  const [trope, setTrope] = useState<Trope | null>(page.trope);
  const [copied, setCopied] = useState<string | null>(null);
  const [byHand, setByHand] = useState(false);
  const packs = page.captions?.packs;

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setByHand(false);
      setCopied(key);
    } catch {
      setByHand(true);
    }
  }

  if (page.problem) return null;
  if (!page.researched.length || !trope)
    return (
      <p className={s.hint}>
        Captions use what&apos;s working for your trope. Research one first on the{" "}
        <Link href={`/cuts/${cutId}/abc`}>A, B and C page</Link>.
      </p>
    );
  return (
    <>
      <div className={c.buttons}>
        <label className={s.inline}>
          Trope
          <select value={trope} disabled={off} onChange={(e) => setTrope(e.target.value as Trope)}>
            {page.researched.map((t) => (
              <option key={t} value={t}>
                {TROPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <button className={packs ? c.ghost : c.primary} disabled={off} onClick={() => run({ action: "captions", trope }, "director")}>
          {packs ? "Write three new ones" : "Write 3 caption packs"}
        </button>
        <span className={s.hint}>Up to {formatUsd(page.captionsCeiling)}.</span>
      </div>
      {byHand && (
        <p className={s.hint} role="status">
          The browser didn&apos;t allow copying. Select the text and copy it from there.
        </p>
      )}
      {packs && (
        <ul className={s.packs}>
          {packs.map((p) => (
            <li key={p.variantId}>
              <h2>{PACK[p.variantId].name}</h2>
              <span className={s.hint}>{PACK[p.variantId].where}</span>
              {copyParts(p).map((part) => {
                const key = `${p.variantId}:${part.label}`;
                return (
                  <div key={key} className={s.part}>
                    <div>
                      <b>{part.label}</b>
                      <button className={c.paperLink} aria-label={`Copy ${PACK[p.variantId].name}, ${part.label}`} onClick={() => copy(key, part.text)}>
                        {copied === key ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p>{part.text}</p>
                  </div>
                );
              })}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
