import { createFileRoute } from "@tanstack/react-router";
import { BroodPage } from "@/features/brood/BroodPage";
export const Route = createFileRoute("/breeding")({ component: BroodPage });
