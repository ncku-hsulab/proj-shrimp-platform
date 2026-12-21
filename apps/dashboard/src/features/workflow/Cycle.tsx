import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties } from "react";
import { slideSelection } from "@ui";
import type { Site } from "@/api/client";
import type { Progress } from "@/lib/progress";
import { actionsFor, shared, stages, stageLabel, supports, type Stage } from "@/lib/workflow";

// Six silhouettes keep the positions legible at phone size. Lines below trace
// the broodstock route; the distribution branch is a choice at dispatch.
function Glyph({ stage }: { stage: Stage }) {
  return (
    <svg
      width="44"
      height="44"
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {stage === "mature" && (
        <>
          <path d="M5 8c7 0 12 4 14 10M4 13c7-1 12 3 13 7m-10 0 12-1c9-7 21-2 21 8 0 8-6 12-12 11l-7 4 2-6-5-4 9 1c7 1 8-6 4-8-5-2-9 4-16 0l-8-5Z" />
          <path d="M26 16c-3 4-2 7 1 9m5-8c-2 2-3 4-2 7m6-4-4 5m7 0-5 3m5 4-6-1m2 5-4-4m-14-6-4 4m9-4-4 4" />
          <circle cx="18" cy="22.4" r="1.15" fill="currentColor" stroke="none" />
          <circle cx="13" cy="19" r="3.1" />
        </>
      )}
      {stage === "spawn" && (
        <>
          <path d="M5 16Q13 7 23 9c15 2 22 16 17 27M5 31q3 8 11 9m18-24 4-5M15 10l-2-5" />
          <circle cx="13" cy="23" r="5.5" />
          <circle cx="24.5" cy="18.5" r="5" />
          <circle cx="24" cy="32" r="6.8" />
          <circle cx="35" cy="26" r="3.5" />
          <path d="M21 32q0-3 3-3m-13-6 1-1m11-4 1-1" />
        </>
      )}
      {stage === "nursery" && (
        <>
          <path d="M6 13c5 0 7 2 11 5 7 4 15-2 17-7 1-3-2-4-4-3l-6 5c-3 2-5 2-8 0L6 9l3 3-3 1Zm9 10 4-4m1 6 4-5m10-10 8-3m-8 5 8 2" />
          <path d="m42 30-11 5c-5 4-13 4-18-2-3-4-1-7 4-6l7 4c2 2 6 1 8 0l10-5-2 3 2 1Zm-31 0-7-3m8 6-7 2m15 2 3 5m5-5 2 4" />
          <circle cx="30" cy="11" r=".65" />
          <circle cx="16" cy="30.6" r=".65" />
        </>
      )}
      {stage === "dispatch" && (
        <>
          <path d="M5 14v15q0 4 4 4h6c4 0 5-3 5-5V14M5 15c0-4 15-4 15 0s-15 4-15 0Zm1 9q3-3 7 0t7 0m4-1h4q4 0 4-4v-5q0-4 4-4h6m-5-5 5 5-5 5m-9 8q4 0 4 4v6q0 4 4 4h6m-5-5 5 5-5 5" />
        </>
      )}
      {stage === "grow" && (
        <>
          <ellipse cx="24" cy="15" rx="19" ry="8" />
          <path d="M5 15v16c0 12 38 12 38 0V15M5 23c0 10 38 10 38 0M11 20q6-5 14-3t12 3" />
          <path d="M15 33v3m18-3v3" />
        </>
      )}
      {stage === "finish" && (
        <>
          <path d="M4 13q6-2 14 4c7-4 18-4 24 2l-4 2 4 3c-8-3-13 3-22 3L8 23l-5 1m13-8Q11 9 5 9m17 7c-2 4-2 7 0 10m5-11c-1 4 0 7 1 9m4-9 2 7m-14 5-6 4m11-5-5 6m10-7-4 6" />
          <path d="M5 34c5 5 10-1 15 3s11 0 14 0l8 1" />
          <circle cx="15" cy="20" r="1" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}

// Each node sits on the same circular path as its incoming arc. A short
// drawing gesture marks a change of stage without a continuously moving dial.
export function Cycle({
  site,
  value,
  choose,
  hovered,
  onHover,
  pending,
  active,
  total,
  progress,
}: {
  site: Site;
  value?: Stage;
  choose: (stage: Stage) => void;
  hovered?: Stage;
  onHover: (stage?: Stage) => void;
  pending: number;
  active: number;
  total: number;
  progress: (stage: Stage) => Progress | undefined;
}) {
  const reduced = useReducedMotion();
  const whole = supports(site, "mature");
  const centre = value && progress(value);
  const peek = value && hovered && hovered !== value ? hovered : undefined;
  const work = peek && actionsFor(peek);
  const common = work?.filter((task) => shared.includes(task)).length ?? 0;
  return (
    <fieldset className="cycle-group" aria-label="標準養殖流程">
      <div className="life-cycle" data-limited={!whole || undefined}>
        <svg className="cycle-track" viewBox="0 0 400 400" fill="none" aria-hidden>
          {stages.map((stage, i) => (
            <g
              key={stage}
              transform={"rotate(" + (60 * (i - 1) - 30) + " 200 200)"}
              className={value === stage ? "arc-active" : ""}
            >
              <path d="M 245.07 45.44 A 161 161 0 0 1 309.8 82.25" />
              {whole && value === stage && !reduced && (
                <motion.path
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  d="M 245.07 45.44 A 161 161 0 0 1 309.8 82.25"
                />
              )}
              <path d="m302 82 8 .4-.6-8" />
            </g>
          ))}
        </svg>
        {stages.map((stage, i) => {
          const rad = ((i * 60 - 30) * Math.PI) / 180;
          const selected = (value ?? (whole ? undefined : "grow")) === stage;
          return (
            <motion.button
              type="button"
              key={stage}
              className="station"
              aria-pressed={selected}
              aria-controls={value ? "station-tasks" : undefined}
              style={
                {
                  left: 50 + 40.25 * Math.sin(rad) + "%",
                  top: 50 - 40.25 * Math.cos(rad) + "%",
                } as CSSProperties
              }
              disabled={!supports(site, stage)}
              onClick={() => choose(stage)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && supports(site, stage)) onHover(stage);
              }}
              onPointerLeave={() => onHover()}
              whileTap={supports(site, stage) && value !== stage ? { scale: 0.94 } : undefined}
            >
              <span className="station-illustration">
                {selected && <motion.i layoutId="chosen-station" transition={slideSelection} />}
                <Glyph stage={stage} />
              </span>
              <span data-journey={"/stages/" + stage}>{stageLabel[stage]}</span>
            </motion.button>
          );
        })}
        <div className="cycle-center" aria-live="polite">
          <motion.strong
            key={peek ?? value ?? "all"}
            initial={reduced ? false : { opacity: 0.2, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            {peek ? (
              stageLabel[peek]
            ) : (
              <>
                {pending || active}
                <small> / {total}</small>
              </>
            )}
          </motion.strong>
          <span>
            {work ? (
              <>
                {common} 項共用
                {work.length > common && (
                  <b className="own-count"> · {work.length - common} 項專屬</b>
                )}
              </>
            ) : (
              (value ? stageLabel[value] : "全場") + (pending ? "池待核對" : "池位在養")
            )}
          </span>
          {centre && !peek && (
            <span className="cycle-day">
              今日水質與投料 {centre.done} / {centre.total}
            </span>
          )}
        </div>
      </div>
    </fieldset>
  );
}
