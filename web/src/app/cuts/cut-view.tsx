"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "../library/bulk-ui";
import { formatUsd } from "@/lib/ai-usage";
import type { CutRow, SetupChoices } from "@/lib/cut-data";
import { cutSeconds, itemSeconds, MODE_INFO, PLATFORM_LABEL, REVEAL_LABEL, type CutFile } from "@/lib/cuts";
import { BeatSheet } from "./beat-sheet";
import { clock, post, SOUND_LABEL } from "./cut-ui";
import type { PreviewMedia } from "./player";
import { SetupForm } from "./setup-form";
import { CutShell } from "./shell";
import s from "./cuts.module.css";
import e from "./editor.module.css";

export type ShotInfo = { action: string; characters: string[] };
type Version = { number: number; madeBy: string; cut: CutFile };
const POLL_MS = 4000;
const OWN = "own";

/** A cut: its settings, then Pick an angle and the first cut, made by the worker in the background. */
export function CutView({
  cut,
  version,
  choices,
  state,
  aiProblem,
  plainProblem,
  anglesCeiling,
  picksCeiling,
  episodeOfFile,
  info,
  firstCut,
  beats,
  downbeats,
  media,
  previews,
  crumbs,
  title,
}: {
  crumbs: { href: string; label: string }[];
  title: string;
  cut: CutRow;
  version: Version | null;
  firstCut: Version | null;
  beats: number[];
  downbeats: number[];
  media: PreviewMedia;
  previews: "none" | "working" | "done" | "failed";
  choices: SetupChoices;
  state: "idle" | "working" | "done" | "failed";
  aiProblem: string | null;
  plainProblem: string | null;
  anglesCeiling: number;
  picksCeiling: number;
  episodeOfFile: Record<string, number>;
  info: Record<string, ShotInfo>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [again, setAgain] = useState(false);
  const episodes = choices.episodes.filter((e) => cut.episode_ids.includes(e.id));
  const song = choices.songs.find((x) => x.id === cut.song_file_id);
  const mode = MODE_INFO[cut.mode];
  const firstEpisode = episodes[0];
  const made = version && version.cut.items.length > 0 ? version : null;

  // While the worker is on it, look again every few seconds.
  useEffect(() => {
    if (state !== "working") return;
    const t = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [state, router]);

  const editor = Boolean(made && cut.pool?.length && !(again && state !== "working"));
  const back = crumbs.at(-1) ?? { href: "/library", label: "Library" };

  if (editing)
    return (
      <CutShell crumbs={crumbs} title={title}>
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
      </CutShell>
    );

  const facts = (
    <dl className={editor ? e.facts : s.facts}>
      <div>
        <dt>Making</dt>
        <dd>
          {mode.label}, {cut.mode === "promo" ? `under ${mode.max} s` : `${mode.min} to ${mode.max} s`}
        </dd>
      </div>
      <div>
        <dt>{episodes.length === 1 ? "Episode" : "Episodes"}</dt>
        <dd>{episodes.map((e) => `Episode ${e.number}`).join(", ") || "None found"}</dd>
      </div>
      <div>
        <dt>Song</dt>
        <dd>{song ? song.name : cut.song_file_id ? "Song not found: choose another" : "No song (added in the app)"}</dd>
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
  );
  const settingsButtons = (
    <div className={editor ? e.stack : s.buttons}>
      {editor && (
        <Link className={e.wide} href={`/cuts/${cut.id}/abc`}>
          A, B and C versions
        </Link>
      )}
      {editor && (
        <Link className={e.wide} href={`/cuts/${cut.id}/release`}>
          Posters, collages and captions
        </Link>
      )}
      <button className={editor ? e.wide : s.ghost} onClick={() => setEditing(true)} disabled={state === "working"}>
        Change settings
      </button>
      <button className={editor ? e.wide : s.ghost} onClick={() => setDeleting(true)} disabled={state === "working"}>
        Delete cut
      </button>
    </div>
  );
  const deleteDialog = deleting && (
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
  );

  if (editor && made && cut.pool?.length)
    return (
      <>
        <BeatSheet
          key={`${made.number}:${cut.song_file_id}`}
          title={title}
          back={back}
          cutPanel={
            <>
              {facts}
              {settingsButtons}
            </>
          }
          cutId={cut.id}
          mode={cut.mode}
          platform={cut.platform}
          angle={cut.angle}
          version={made}
          firstCut={firstCut}
          pool={cut.pool}
          beats={beats}
          downbeats={downbeats}
          hasSong={Boolean(cut.song_file_id) && beats.length >= 8}
          songs={choices.songs}
          songId={cut.song_file_id}
          onSwapSong={async (songId) => {
            const res = await fetch(`/api/cuts/${cut.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                mode: cut.mode,
                episodeIds: cut.episode_ids,
                songId,
                reveal: cut.reveal,
                platform: cut.platform,
              }),
            });
            if (!res.ok) {
              const json = await res.json().catch(() => ({}));
              throw new Error(json.error ?? "Couldn't change the song. Try again.");
            }
            router.refresh();
          }}
          working={state === "working"}
          takeProblem={cut.angle ? aiProblem : plainProblem}
          picksCeiling={picksCeiling}
          episodeOfFile={episodeOfFile}
          media={media}
          previews={previews}
          onAgain={() => setAgain(true)}
        />
        {deleteDialog}
      </>
    );

  return (
    <CutShell crumbs={crumbs} title={title}>
      <div className={s.view}>
        {facts}
        {settingsButtons}

        {made && !(again && state !== "working") ? (
          <FirstCut
            cut={cut}
            version={made}
            episodeOfFile={episodeOfFile}
            info={info}
            working={state === "working"}
            onAgain={() => setAgain(true)}
          />
        ) : (
          <AnglePicker
            cut={cut}
            state={state}
            aiProblem={aiProblem}
            plainProblem={plainProblem}
            anglesCeiling={anglesCeiling}
            picksCeiling={picksCeiling}
            onCancel={made ? () => setAgain(false) : undefined}
            onStarted={() => {
              setAgain(false);
              router.refresh();
            }}
          />
        )}

        {deleteDialog}
      </div>
    </CutShell>
  );
}

/** Pick an angle: suggested ones, your own words, or a cut without AI help. */
function AnglePicker({
  cut,
  state,
  aiProblem,
  plainProblem,
  anglesCeiling,
  picksCeiling,
  onCancel,
  onStarted,
}: {
  cut: CutRow;
  state: "idle" | "working" | "done" | "failed";
  aiProblem: string | null;
  plainProblem: string | null;
  anglesCeiling: number;
  picksCeiling: number;
  onCancel?: () => void;
  onStarted: () => void;
}) {
  const angles = cut.angles ?? [];
  const [choice, setChoice] = useState<string>(angles.length ? "0" : OWN);
  const [own, setOwn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = state === "working";
  const what = MODE_INFO[cut.mode].label.toLowerCase();
  const angleText =
    choice === OWN
      ? own.trim()
      : angles[Number(choice)]
        ? `${angles[Number(choice)].title}: ${angles[Number(choice)].line}`
        : "";

  async function run(url: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await post(url, body);
      onStarted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={s.next} aria-labelledby="angle-h">
      <h2 id="angle-h" className={s.h2}>
        Pick an angle
      </h2>
      {working ? (
        <p role="status" className={s.working}>
          <span className={s.dot} aria-hidden="true" />
          {cut.job === "angles"
            ? "Claude is thinking of angles. Usually under a minute."
            : "Making the first cut. Usually under a minute."}
        </p>
      ) : (
        <>
          <p>
            The angle is the one idea this {what} follows: what it opens on, builds to and ends on. Pick one, or write
            your own.
          </p>
          {state === "failed" && cut.job_error && (
            <p role="alert" className={s.paperError}>
              {cut.job_error}
            </p>
          )}
          {aiProblem ? (
            <p className={s.paperHint}>{aiProblem}</p>
          ) : angles.length === 0 ? (
            <>
              <div className={s.buttons}>
                <button className={s.primary} disabled={busy} onClick={() => run(`/api/cuts/${cut.id}/angles`, {})}>
                  Suggest angles
                </button>
                <span className={s.paperHint}>Up to {formatUsd(anglesCeiling)}, usually 2 or 3¢.</span>
              </div>
              <p className={s.paperHint}>
                Claude suggests two or three, from only the shots and story this cut may show, so it can&apos;t give the
                ending away.
              </p>
              <label className={s.ownLabel}>
                Or write your own
                <textarea
                  className={s.ownAngle}
                  rows={2}
                  maxLength={300}
                  value={own}
                  placeholder="Open on the key, build to her face, end on the door."
                  onChange={(e) => setOwn(e.target.value)}
                />
              </label>
              {own.trim() && (
                <div className={s.buttons}>
                  <button
                    className={s.ghostInk}
                    disabled={busy}
                    onClick={() => run(`/api/cuts/${cut.id}/first-cut`, { angle: own.trim() })}
                  >
                    Make the first cut
                  </button>
                  <span className={s.paperHint}>Up to {formatUsd(picksCeiling)}, usually a few cents.</span>
                </div>
              )}
            </>
          ) : (
            <>
              <ul className={s.angles}>
                {angles.map((a, i) => (
                  <li key={i}>
                    <label className={s.angle}>
                      <input
                        type="radio"
                        name="angle"
                        checked={choice === String(i)}
                        onChange={() => setChoice(String(i))}
                      />
                      <span>
                        <b>{a.title}</b> {a.line}
                      </span>
                    </label>
                  </li>
                ))}
                <li>
                  <label className={s.angle}>
                    <input type="radio" name="angle" checked={choice === OWN} onChange={() => setChoice(OWN)} />
                    <span>
                      <b>My own</b>
                      <textarea
                        className={s.ownAngle}
                        rows={2}
                        maxLength={300}
                        value={own}
                        placeholder="Open on the key, build to her face, end on the door."
                        onFocus={() => setChoice(OWN)}
                        onChange={(e) => setOwn(e.target.value)}
                        aria-label="Your own angle"
                      />
                    </span>
                  </label>
                </li>
              </ul>
              <div className={s.buttons}>
                <button
                  className={s.primary}
                  disabled={busy || !angleText}
                  onClick={() => run(`/api/cuts/${cut.id}/first-cut`, { angle: angleText })}
                >
                  Make the first cut
                </button>
                <span className={s.paperHint}>Up to {formatUsd(picksCeiling)}, usually a few cents.</span>
              </div>
              <p className={s.paperHint}>
                <button className={s.paperLink} disabled={busy} onClick={() => run(`/api/cuts/${cut.id}/angles`, {})}>
                  {angles.length ? "Suggest other angles" : "Suggest angles"}
                </button>{" "}
                (up to {formatUsd(anglesCeiling)}, usually 2 or 3¢). Claude only sees the shots and story this cut may
                show, so it can&apos;t give the ending away.
              </p>
            </>
          )}
          <p className={s.paperHint}>
            {plainProblem ? (
              plainProblem
            ) : (
              <>
                Or{" "}
                <button
                  className={s.paperLink}
                  disabled={busy}
                  onClick={() => run(`/api/cuts/${cut.id}/first-cut`, { ai: false })}
                >
                  cut without AI help
                </button>
                : the most charged shots that are safe to show, in story order, on the beat. Free.
              </>
            )}
          </p>
          {error && (
            <p role="alert" className={s.paperError}>
              {error}
            </p>
          )}
          {onCancel && (
            <button className={s.paperLink} onClick={onCancel} disabled={busy}>
              Keep the current cut
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** A cut made before the beat sheet arrived (no saved pool), listed in words. */
function FirstCut({
  cut,
  version,
  episodeOfFile,
  info,
  working,
  onAgain,
}: {
  cut: CutRow;
  version: Version;
  episodeOfFile: Record<string, number>;
  info: Record<string, ShotInfo>;
  working: boolean;
  onAgain: () => void;
}) {
  const mode = MODE_INFO[cut.mode];
  const length = cutSeconds(version.cut);
  const short = length < mode.min;
  const several = new Set(Object.values(episodeOfFile)).size > 1;
  const starts = version.cut.items.map((_, i) =>
    version.cut.items.slice(0, i).reduce((sum, it) => sum + itemSeconds(it), 0),
  );

  return (
    <section className={s.next} aria-labelledby="cut-h">
      <h2 id="cut-h" className={s.h2}>
        First cut
      </h2>
      <p>
        {cut.angle ? (
          <>
            <b>Angle:</b> {cut.angle}
          </>
        ) : (
          "Cut without AI help: the most charged safe shots, in story order."
        )}
      </p>
      <p className={s.paperHint}>
        {version.cut.items.length} shots · {length.toFixed(1)} s
        {short &&
          ` · shorter than a ${mode.label.toLowerCase()} usually runs (${mode.min} s): only so much is safe to show`}
        {" · "}every cut lands on a beat of the song where there is one.
      </p>
      <ol className={s.cutItems}>
        {version.cut.items.map((item, i) => {
          const start = starts[i];
          if (item.type === "card")
            return (
              <li key={i}>
                <span className={s.cutTime}>{clock(start)}</span>
                <span>Black card, {item.length.toFixed(1)} s</span>
              </li>
            );
          const what = item.shot ? info[`${item.file}:${item.shot}`] : undefined;
          return (
            <li key={i}>
              <span className={s.cutTime}>{clock(start)}</span>
              <span>
                <span className={s.cutWhat}>
                  {what?.action || "A shot"}
                  {what?.characters.length ? ` · ${what.characters.join(", ")}` : ""}
                </span>
                <span className={s.paperHint}>
                  {several && `Episode ${episodeOfFile[item.file]}, `}
                  {clock(item.in)} to {clock(item.out)} · {(item.out - item.in).toFixed(1)} s ·{" "}
                  {SOUND_LABEL[item.sound]}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className={s.paperHint}>
        Saved as version {version.number}, before the beat sheet arrived. Make it again to swap, move and set the sound
        of each shot there.
      </p>
      <button className={s.paperLink} onClick={onAgain} disabled={working}>
        Make it again
      </button>
    </section>
  );
}
