import { createFileRoute } from "@tanstack/react-router";
import { Records } from "@/features/ledger/Records";
export const Route = createFileRoute("/records")({ component: Records });
