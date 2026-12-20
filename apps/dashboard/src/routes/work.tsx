import { createFileRoute } from "@tanstack/react-router";
import { Workflow } from "@/features/workflow/Workflow";
export const Route = createFileRoute("/work")({ component: Workflow });
