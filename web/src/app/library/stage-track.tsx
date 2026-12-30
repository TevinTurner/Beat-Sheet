import { STAGES, STAGE_LABEL, NEXT_STEP, passed, type Progress } from "@/lib/stages";
import t from "./stage-track.module.css";

/**
 * A row of five dots, one per stage, with what comes next written beside it.
 * Used on the series page's episode cards and on Home.
 */
export function StageTrack({ progress, posted }: { progress: Progress; posted?: string | null }) {
  const now = progress.at;
  const text = now === "done" ? (posted ? `Posted ${posted}` : "Posted") : `Next: ${NEXT_STEP[now].toLowerCase()}`;
  return (
    <span className={t.track}>
      <span className={t.dots} aria-hidden="true">
        {STAGES.map((stage) => (
          <i
            key={stage}
            title={STAGE_LABEL[stage]}
            className={passed(progress, stage) ? t.done : stage === now ? t.now : undefined}
          />
        ))}
      </span>
      <span className={now === "done" ? t.textDone : t.text}>
        <span className={t.srOnly}>
          {now === "done"
            ? "All five stages done. "
            : `At ${STAGE_LABEL[now]}, stage ${STAGES.indexOf(now) + 1} of 5. `}
        </span>
        {text}
      </span>
    </span>
  );
}
