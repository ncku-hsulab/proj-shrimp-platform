import { createFileRoute } from "@tanstack/react-router";
import { Families } from "@/features/trace/Families";
export const Route = createFileRoute("/families")({ component: Families });
