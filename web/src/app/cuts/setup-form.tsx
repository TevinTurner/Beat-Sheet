"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SetupChoices } from "@/lib/cut-data";
import {
  defaultReveal,
  isTrailer,
  MODE_INFO,
  MODES,
  PLATFORM_LABEL,
  PLATFORMS,
  REVEAL_HINT,
  REVEAL_LABEL,
  REVEALS,
  type CutSettings,
  type Mode,
} from "@/lib/cuts";
import { niceTitle } from "@/lib/files";
import s from "./cuts.module.css";

const NO_SONG = "";

/**
 * Set up a cut: what you're making and what goes in, with how much it may reveal and where it's
 * going under More options. The same form changes an existing cut's settings (`cutId`).
 */
export function SetupForm({
  choices,
  start,
  cutId,
  onDone,
}: {
  choices: SetupChoices;
  start: Partial<CutSettings> & { episodeIds: string[] };
  cutId?: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(start.mode ?? "teaser");
  const [episodeIds, setEpisodeIds] = useState<string[]>(start.episodeIds);
  const [songId, setSongId] = useState<string>(
    start.songId !== undefined ? (start.songId ?? NO_SONG) : (choices.songs[0]?.id ?? NO_SONG),
  );
  const [reveal, setReveal] = useState(start.reveal ?? defaultReveal(start.mode ?? "teaser"));
  const [revealTouched, setRevealTouched] = useState(Boolean(start.reveal));
  const [platform, setPlatform] = useState(start.platform ?? "tiktok");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const several = isTrailer(mode);
  const chosen = choices.episodes.filter((e) => episodeIds.includes(e.id));
  const missingNotes = chosen.filter((e) => !e.notes);
  const multiSeason = new Set(choices.episodes.map((e) => e.season)).size > 1;

  function pickMode(next: Mode) {
    setMode(next);
    if (!revealTouched) setReveal(defaultReveal(next));
    // Leaving a trailer keeps the first chosen episode.
    if (!isTrailer(next) && episodeIds.length > 1) setEpisodeIds(episodeIds.slice(0, 1));
  }

  function toggleEpisode(id: string) {
    if (!several) return setEpisodeIds([id]);
    setEpisodeIds(episodeIds.includes(id) ? episodeIds.filter((x) => x !== id) : [...episodeIds, id]);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(cutId ? `/api/cuts/${cutId}` : "/api/cuts", {
        method: cutId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode, episodeIds, songId: songId || null, reveal, platform }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Couldn't save. Try again.");
      if (cutId) {
        onDone?.();
        router.refresh();
      } else router.push(`/cuts/${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
      setBusy(false);
    }
  }

  const label = (e: SetupChoices["episodes"][number]) =>
    `${multiSeason ? `Season ${e.season}, ` : ""}Episode ${e.number}${e.title ? `: ${niceTitle(e.title)}` : ""}`;

  return (
    <form onSubmit={save} className={s.form}>
      <fieldset className={s.group}>
        <legend className={s.legend}>What are you making?</legend>
        <div className={s.modes}>
          {MODES.map((m) => (
            <label key={m} className={s.mode}>
              <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => pickMode(m)} />
              <span className={s.modeBody}>
                <b>{MODE_INFO[m].label}</b>
                <span className={s.modeLength}>
                  {m === "promo" ? `Under ${MODE_INFO[m].max} s` : `${MODE_INFO[m].min} to ${MODE_INFO[m].max} s`}
                </span>
                <span className={s.hint}>{MODE_INFO[m].what}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={s.group}>
        <legend className={s.legend}>{several ? "Which episodes?" : "Which episode?"}</legend>
        {several && <p className={s.hint}>A trailer can use shots from several episodes. Choose one or more.</p>}
        <ul className={s.choices}>
          {choices.episodes.map((e) => (
            <li key={e.id}>
              <label className={s.choice}>
                <input
                  type={several ? "checkbox" : "radio"}
                  name="episode"
                  checked={episodeIds.includes(e.id)}
                  onChange={() => toggleEpisode(e.id)}
                />
                <span>
                  {label(e)}
                  {!e.notes && <span className={s.tag}>Not read by the AI yet</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {missingNotes.length > 0 && (
          <p className={s.hint}>
            {missingNotes.length === 1 && chosen.length === 1
              ? "This episode hasn't"
              : "Some of these episodes haven't"}{" "}
            been read by the AI yet, so the first cut will be picked from the footage alone, with the last quarter held
            back as the ending. The AI reads each episode on its own a few minutes after it&apos;s uploaded.
          </p>
        )}
      </fieldset>

      <fieldset className={s.group}>
        <legend className={s.legend}>Which song?</legend>
        <ul className={s.choices}>
          {choices.songs.map((song) => (
            <li key={song.id}>
              <label className={s.choice}>
                <input type="radio" name="song" checked={songId === song.id} onChange={() => setSongId(song.id)} />
                <span className={s.fileName}>
                  {song.name}
                  {song.found && <span className={s.aside}>{song.found}</span>}
                </span>
              </label>
            </li>
          ))}
          <li>
            <label className={s.choice}>
              <input type="radio" name="song" checked={songId === NO_SONG} onChange={() => setSongId(NO_SONG)} />
              <span>No song: I&apos;ll add the sound in TikTok or Instagram</span>
            </label>
          </li>
        </ul>
        {choices.songs.length === 0 && (
          <p className={s.hint}>This series has no songs yet. Add one to the series kit in the Library to cut to it.</p>
        )}
        {songId === NO_SONG && (
          <p className={s.hint}>
            The cut follows the clips&apos; own timing. Remember to add the song in the app when you post.
          </p>
        )}
      </fieldset>

      <details className={s.more}>
        <summary>
          More options{" "}
          <span className={s.hint}>
            {REVEAL_LABEL[reveal]} · {PLATFORM_LABEL[platform]}
          </span>
        </summary>
        <fieldset className={s.group}>
          <legend className={s.legend}>How much may it reveal?</legend>
          <ul className={s.choices}>
            {REVEALS.map((r) => (
              <li key={r}>
                <label className={s.choice}>
                  <input
                    type="radio"
                    name="reveal"
                    checked={reveal === r}
                    onChange={() => {
                      setReveal(r);
                      setRevealTouched(true);
                    }}
                  />
                  <span>
                    {REVEAL_LABEL[r]}
                    <span className={s.hint}>{REVEAL_HINT[r]}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className={s.hint}>Either way, the ending and anything the AI marks as a reveal stay out.</p>
        </fieldset>
        <fieldset className={s.group}>
          <legend className={s.legend}>Where is it going?</legend>
          <div className={s.seg}>
            {PLATFORMS.map((p) => (
              <label key={p} className={s.segItem}>
                <input type="radio" name="platform" checked={platform === p} onChange={() => setPlatform(p)} />
                <span>{PLATFORM_LABEL[p]}</span>
              </label>
            ))}
          </div>
          <p className={s.hint}>
            Sets where text can go, clear of that app&apos;s buttons and captions (the &ldquo;safe area&rdquo;). You can
            change it again at Export.
          </p>
        </fieldset>
      </details>

      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.buttons}>
        <button type="submit" className={s.primary} disabled={busy || episodeIds.length === 0}>
          {busy ? "Saving…" : cutId ? "Save changes" : "Set up the cut"}
        </button>
        {cutId && (
          <button type="button" className={s.ghost} onClick={onDone} disabled={busy}>
            Cancel
          </button>
        )}
        {episodeIds.length === 0 && <span className={s.hint}>Choose at least one episode.</span>}
      </div>
    </form>
  );
}
