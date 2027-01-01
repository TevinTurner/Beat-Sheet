import type { BeatSheetPlan, DirectRequest } from "./edl-schema";
import { rulesFor } from "./genre-playbooks";

/** Screen time of one beat, in seconds. */
export const beatSeconds = (b: { trimStartSec: number; trimEndSec: number; speedMultiplier: number }) =>
  (b.trimEndSec - b.trimStartSec) / b.speedMultiplier;

export const planSeconds = (plan: BeatSheetPlan) => plan.edl.reduce((s, b) => s + beatSeconds(b), 0);

/**
 * Small slips the model makes are fixed here rather than retried: a trim a fraction past the end of
 * its clip, a J-cut on a clip without sound, the wrong episode badge casing. Returns a new plan.
 */
export function repairPlan(plan: BeatSheetPlan, req: DirectRequest): BeatSheetPlan {
  const clips = new Map(req.clips.map((c) => [c.id, c]));
  return {
    ...plan,
    edl: plan.edl.map((b) => {
      const clip = clips.get(b.sourceClipId);
      if (!clip) return b;
      const end = Math.min(b.trimEndSec, clip.durationSec);
      const start = Math.min(b.trimStartSec, Math.max(0, end - 0.2));
      return {
        ...b,
        trimStartSec: round2(start),
        trimEndSec: round2(end),
        audioOnlyJCutSec: clip.hasAudio ? b.audioOnlyJCutSec : 0,
        blackoutVoiceover: clip.hasAudio ? b.blackoutVoiceover : false,
        smoothSloMo: b.speedMultiplier < 1 ? b.smoothSloMo : false,
      };
    }),
    posterPlan: {
      ...plan.posterPlan,
      keyFrameTimestampSec: round2(
        Math.min(
          plan.posterPlan.keyFrameTimestampSec,
          Math.max(0, (clips.get(plan.posterPlan.keyFrameClipId)?.durationSec ?? 0) - 0.1),
        ),
      ),
    },
  };
}

/**
 * What the plan gets wrong against the footage and the playbook, in words the model can act on.
 * An empty list means the plan is usable.
 */
export function checkPlan(plan: BeatSheetPlan, req: DirectRequest): string[] {
  const problems: string[] = [];
  const clips = new Map(req.clips.map((c) => [c.id, c]));
  const { format, playbook, doodles } = rulesFor(req.cutFormat, req.genreTrope, req.directorNote);
  const ids = new Set<string>();

  plan.edl.forEach((b, i) => {
    const n = `Beat ${i + 1} (${b.id})`;
    if (ids.has(b.id)) problems.push(`${n}: the id is used twice. Give every beat its own id.`);
    ids.add(b.id);
    const clip = clips.get(b.sourceClipId);
    if (!clip) {
      problems.push(`${n}: sourceClipId "${b.sourceClipId}" is not one of the clips. Use a clip id exactly as given.`);
      return;
    }
    if (b.trimEndSec <= b.trimStartSec) problems.push(`${n}: trimEndSec must be after trimStartSec.`);
    if (b.trimStartSec >= clip.durationSec)
      problems.push(`${n}: starts at ${b.trimStartSec} s but ${clip.label} is only ${clip.durationSec} s long.`);
    if (beatSeconds(b) < 0.3) problems.push(`${n}: lasts under 0.3 s on screen, too short to read.`);
    if (!playbook.transitions.includes(b.transitionIn) && !(i === 0 && b.transitionIn === "cut"))
      problems.push(`${n}: transitionIn "${b.transitionIn}" isn't in this playbook.`);
    if (!playbook.motions.includes(b.cameraMotion))
      problems.push(`${n}: cameraMotion "${b.cameraMotion}" isn't in this playbook.`);
    if (!doodles.includes(b.doodleOverlay))
      problems.push(`${n}: doodleOverlay "${b.doodleOverlay}" isn't allowed here.`);
    if (!playbook.textStyles.includes(b.textStyle))
      problems.push(`${n}: textStyle "${b.textStyle}" isn't in this playbook.`);
    if (b.textStyle !== "none" && !b.onScreenText) problems.push(`${n}: textStyle is set but onScreenText is empty.`);
    if (b.blackoutVoiceover && clip.dialogue.length === 0)
      problems.push(`${n}: a blackout voiceover needs a clip with dialogue; ${clip.label} has none.`);
  });

  const total = planSeconds(plan);
  if (total < format.rangeSec[0] || total > format.rangeSec[1])
    problems.push(
      `The cut runs ${total.toFixed(1)} s on screen; it must be ${format.rangeSec[0]} to ${format.rangeSec[1]} s. Adjust trims or speeds.`,
    );
  if (plan.edl.length < format.beats[0] || plan.edl.length > format.beats[1])
    problems.push(`The cut has ${plan.edl.length} beats; this format needs ${format.beats[0]} to ${format.beats[1]}.`);

  const anyDialogue = req.clips.some((c) => c.dialogue.length > 0);
  const blackouts = plan.edl.filter((b) => b.blackoutVoiceover).length;
  if (playbook.blackout === "required" && anyDialogue && blackouts !== 1)
    problems.push(
      `This genre needs exactly one blackoutVoiceover beat (a whispered threat or vow); the cut has ${blackouts}.`,
    );

  const poster = plan.posterPlan;
  if (!clips.has(poster.keyFrameClipId))
    problems.push(`posterPlan.keyFrameClipId "${poster.keyFrameClipId}" is not one of the clips.`);
  return problems;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
