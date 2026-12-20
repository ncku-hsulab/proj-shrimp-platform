import { createFileRoute } from "@tanstack/react-router";
import { Workflow } from "@/features/workflow/Workflow";
export const Route = createFileRoute("/")({ component: Workflow });
