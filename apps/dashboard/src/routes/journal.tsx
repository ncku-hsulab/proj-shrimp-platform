import { createFileRoute } from "@tanstack/react-router";
import { Journal } from "@/features/journal/Journal";
export const Route = createFileRoute("/journal")({ component: Journal });
