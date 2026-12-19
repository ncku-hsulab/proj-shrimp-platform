import { createFileRoute } from "@tanstack/react-router";
import { PaperWorkspace } from "@/features/paper/PaperWorkspace";
export const Route = createFileRoute("/paper")({ component: PaperWorkspace });
