import { createFileRoute } from "@tanstack/react-router";
import { SiteLogbook } from "@/features/logbook/SiteLogbook";
export const Route = createFileRoute("/logbook")({ component: SiteLogbook });
