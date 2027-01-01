"use client";

import { useState } from "react";
import type { SeoSocialKit } from "@/lib/edl-schema";

/** The social kit, each piece ready to copy. */
export function SocialCopy({ kit }: { kit: SeoSocialKit }) {
  const reels = kit.instagramReels;
  const yt = kit.youtube;
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Panel title="INSTAGRAM REELS">
        <Field label="Hook line" text={reels.hookLine} />
        <Field label="Caption" text={reels.caption} />
        <Field label={`Hashtags · ${reels.hashtags.length}`} text={reels.hashtags.map((t) => `#${t}`).join(" ")} />
        <Field
          label="All of it"
          text={`${reels.hookLine}\n\n${reels.caption}\n\n${reels.hashtags.map((t) => `#${t}`).join(" ")}`}
          hidden
        />
      </Panel>
      <Panel title="INSTAGRAM STORY">
        <Field label="Sticker prompt" text={kit.instagramStory.stickerPrompt} />
        <Field label="Teaser text" text={kit.instagramStory.shortTeaserText} />
      </Panel>
      <Panel title="YOUTUBE">
        <Field label={`SEO title · ${yt.seoTitle.length}/100`} text={yt.seoTitle} />
        <Field label="Description" text={yt.description} />
        <Field label={`Tags · ${yt.tags.length}`} text={yt.tags.join(", ")} />
      </Panel>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[3px] border border-hairline bg-console-elevated">
      <h3 className="border-b border-hairline px-4 py-2.5 font-mono text-[11px] tracking-[0.16em] text-amber-tungsten">
        {title}
      </h3>
      <div className="divide-y divide-hairline">{children}</div>
    </section>
  );
}

function Field({ label, text, hidden = false }: { label: string; text: string; hidden?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="label">{label}</span>
        <button type="button" className="key px-2 py-1" onClick={() => void copy()} aria-label={`Copy ${label}`}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {!hidden && <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-ink-primary">{text}</p>}
    </div>
  );
}
