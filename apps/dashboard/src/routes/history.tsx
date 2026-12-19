import { createFileRoute } from "@tanstack/react-router";
import { History } from "@/features/overview/History";
export const Route = createFileRoute("/history")({ component: History });
