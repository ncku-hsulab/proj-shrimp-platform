import { useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Dialog } from "@ui";
import type { Pond } from "@/api/types";
import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";
import { useJump } from "@/hooks/useJump";
import { useSheetStep } from "@/hooks/useSheetStep";
import { balance, fmt } from "@/lib/farm";
import { actions, editorKinds, type Assignment } from "@/lib/workflow";

export function BeforeClosure({
  pond,
  nursery,
  close,
}: {
  pond: Pond;
  nursery: boolean;
  close: () => void;
}) {
  const { edit } = useApp();
  const jump = useJump();
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
  const { sheet, advance } = useSheetStep(close);
  function option(assignment: Assignment, label: string = actions[assignment]) {
    return (
      <button
        type="button"
        onClick={() =>
          advance(() =>
            edit({ pond, assignment, kind: editorKinds[assignment], send: assignment === "send" }),
          )
        }
      >
        {label}
        <ChevronRight size={16} />
      </button>
    );
  }
  return (
    <Dialog
      {...sheet}
      title={pond.code + " 尚有 " + fmt(balance(pond)) + " 尾"}
      description="結清在池數量後即可封存"
    >
      <div className="tray">
        {pond.status === "holding" ? (
          option("lifecycle", "解除蓄養")
        ) : (
          <>
            {pond.holdings.length > 0 && (
              <>
                {nursery ? option("retain") : option("harvest")}
                {option("move", "移池、分缸或減損")}
                {option("send")}
              </>
            )}
            {pond.tagged > 0 && pond.site === "annan" && (
              <button
                type="button"
                onClick={() =>
                  advance(() => {
                    write("brood:selection", { filter: "active", term: pond.code });
                    write("focusTag", "");
                    void navigate({ to: "/breeding" });
                  })
                }
              >
                查看 {fmt(pond.tagged)} 尾眼標個體
                <ChevronRight size={16} />
              </button>
            )}
          </>
        )}
        <button type="button" onClick={() => advance(() => jump.report(pond, pond.cycleId))}>
          核對池期報表
          <ChevronRight size={16} />
        </button>
      </div>
    </Dialog>
  );
}
