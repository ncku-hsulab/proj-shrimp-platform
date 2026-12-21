import { useNavigate } from "@tanstack/react-router";
import { CalendarPlus } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useWorkspaceWriter } from "@/app/state";
import { writable } from "@/lib/farm";

export function CycleStartButton({ code = "", inventory }: { code?: string; inventory?: string }) {
  const { site, user, area } = useApp();
  const write = useWorkspaceWriter();
  const navigate = useNavigate();
  if (!writable(user, site)) return null;
  return (
    <Button
      size="sm"
      onClick={() => {
        write("cycleStart/" + site, { code, inventory: !!inventory });
        if (area !== "work") void navigate({ to: "/work" });
      }}
    >
      <CalendarPlus size={16} aria-hidden />
      {inventory ?? (area === "work" ? "建立池期" : "前往建立池期")}
    </Button>
  );
}
