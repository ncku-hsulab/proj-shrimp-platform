import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "@ui";
import { PondCode } from "@/components/PondCode";
import { labels, type Profile } from "./records";
import { spawnSteps, spawnTasks, type SpawnTask } from "./spawning";
import "./spawn-board.css";

type Props = {
  profiles: ReadonlyMap<string, Profile>;
  selected?: string;
  pick: (task: SpawnTask) => void;
  begin?: (task: SpawnTask) => void;
};

// Where each mother or egg batch stands tonight. The roster below keeps the
// full history of whichever animal is chosen here.
export function SpawnBoard({ profiles, selected, pick, begin }: Props) {
  const tasks = useMemo(() => spawnTasks(profiles.values()), [profiles]);
  return (
    <section className="spawn-board" aria-label="產卵進度">
      {spawnSteps.map(({ key, label }, i) => {
        const items = tasks.filter((t) => t.step === key);
        return (
          <div key={key} className="spawn-step" data-empty={!items.length || undefined}>
            <h2>
              {label} <span>{items.length}</span>
              {i < spawnSteps.length - 1 && <ChevronRight size={16} aria-hidden />}
            </h2>
            {items.map((task) => (
              <div
                key={task.id}
                className="spawn-task"
                data-active={selected === task.profile.animal.id || undefined}
              >
                <button type="button" onClick={() => pick(task)}>
                  <strong>{task.profile.animal.tag}</strong>
                  <span>
                    <PondCode site="annan" code={task.pond} /> · {task.detail}
                  </span>
                </button>
                {begin && (
                  <Button size="sm" onClick={() => begin(task)}>
                    {labels[task.action]}
                  </Button>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}
