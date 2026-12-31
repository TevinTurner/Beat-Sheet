"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "../library/bulk-ui";
import type { CutRow, SetupChoices } from "@/lib/cut-data";
import { MODE_INFO, PLATFORM_LABEL, REVEAL_LABEL } from "@/lib/cuts";
import { SetupForm } from "./setup-form";
import s from "./cuts.module.css";

/** A cut: its settings, what comes next, and Change settings and Delete. */
export function CutView({ cut, version, choices }: { cut: CutRow; version: number; choices: SetupChoices }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const episodes = choices.episodes.filter((e) => cut.episode_ids.includes(e.id));
  const song = choices.songs.find((x) => x.id === cut.song_file_id);
  const info = MODE_INFO[cut.mode];
  const firstEpisode = episodes[0];

  if (editing)
    return (
      <SetupForm
        choices={choices}
        cutId={cut.id}
        start={{
          mode: cut.mode,
          episodeIds: cut.episode_ids,
          songId: cut.song_file_id,
          reveal: cut.reveal,
          platform: cut.platform,
        }}
        onDone={() => setEditing(false)}
      />
    );

  return (
    <div className={s.view}>
      <dl className={s.facts}>
        <div>
          <dt>Making</dt>
          <dd>
            {info.label}, {cut.mode === "promo" ? `under ${info.max} s` : `${info.min} to ${info.max} s`}
          </dd>
        </div>
        <div>
          <dt>{episodes.length === 1 ? "Episode" : "Episodes"}</dt>
          <dd>{episodes.map((e) => `Episode ${e.number}`).join(", ") || "None found"}</dd>
        </div>
        <div>
          <dt>Song</dt>
          <dd>
            {song ? song.name : cut.song_file_id ? "Song not found: choose another" : "No song (added in the app)"}
          </dd>
        </div>
        <div>
          <dt>May reveal</dt>
          <dd>{REVEAL_LABEL[cut.reveal]}</dd>
        </div>
        <div>
          <dt>Going to</dt>
          <dd>{PLATFORM_LABEL[cut.platform]}</dd>
        </div>
      </dl>
      <div className={s.buttons}>
        <button className={s.ghost} onClick={() => setEditing(true)}>
          Change settings
        </button>
        <button className={s.ghost} onClick={() => setDeleting(true)}>
          Delete cut
        </button>
      </div>

      <section className={s.next} aria-labelledby="next-h">
        <h2 id="next-h" className={s.h2}>
          Next: pick an angle
        </h2>
        <p>
          Beat Sheet will offer two or three one-line directions for this {info.label.toLowerCase()}, built from the
          episode&apos;s story notes and shot notes, then make the first cut on the beat sheet. That&apos;s the next
          step being built.
        </p>
        <p className={s.hint}>
          Saved as version {version}. Every change saves a new version, so Undo and Back to the first cut always work.
        </p>
      </section>

      {deleting && (
        <ConfirmDialog
          title="Delete this cut?"
          body="The cut and its versions go for good. The episodes, song and files stay as they are."
          action="Delete cut"
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            const res = await fetch(`/api/cuts/${cut.id}`, { method: "DELETE" });
            if (!res.ok) {
              const json = await res.json().catch(() => ({}));
              throw new Error(json.error ?? "Couldn't delete the cut. Try again.");
            }
            router.push(firstEpisode ? `/library?episode=${firstEpisode.id}` : "/library");
          }}
        />
      )}
    </div>
  );
}
