import { createFileRoute } from "@tanstack/react-router";
import { Batches } from "@/features/trace/Batches";
export const Route = createFileRoute("/batches")({ component: Batches });
