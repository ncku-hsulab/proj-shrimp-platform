import { createFileRoute } from "@tanstack/react-router";
import { PhraseSettings } from "@/features/editor/PhraseSettings";
export const Route = createFileRoute("/phrases")({ component: PhraseSettings });
