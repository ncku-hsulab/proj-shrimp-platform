import { createFileRoute } from "@tanstack/react-router";
import { PondDesk } from "@/features/workflow/PondDesk";
export const Route = createFileRoute("/ponds")({ component: PondDesk });
