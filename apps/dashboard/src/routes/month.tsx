import { createFileRoute } from "@tanstack/react-router";
import { MonthReport } from "@/features/month/MonthReport";

export const Route = createFileRoute("/month")({ component: MonthReport });
