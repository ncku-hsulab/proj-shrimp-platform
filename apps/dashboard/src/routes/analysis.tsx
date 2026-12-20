import { createFileRoute } from "@tanstack/react-router";
import { Analysis } from "@/features/analysis/Analysis";
export const Route = createFileRoute("/analysis")({ component: Analysis });
