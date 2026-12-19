import { createFileRoute } from "@tanstack/react-router";
import { Transfers } from "@/features/exchange/Transfers";
export const Route = createFileRoute("/transfers")({ component: Transfers });
