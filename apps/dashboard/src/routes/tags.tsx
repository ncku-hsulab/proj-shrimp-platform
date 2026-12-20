import { createFileRoute } from "@tanstack/react-router";
import { BroodPage } from "@/features/brood/BroodPage";
export const Route = createFileRoute("/tags")({ component: BroodPage });
