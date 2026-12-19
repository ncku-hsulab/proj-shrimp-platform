import { ApiError } from "@/api/client";

// A failed background read may retain a snapshot for this exact query.
// Never keep rendering it after an access denial or an invalid selection.
export function reportData<T>({ data, error }: { data: T | undefined; error: Error | null }) {
  if (!error || (error instanceof ApiError && (error.status === 0 || error.status >= 500)))
    return data;
  return undefined;
}
