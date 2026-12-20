import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";
export function usePhrases(enabled = true) {
  const { site, api } = useApp();
  return useQuery({
    queryKey: ["phrases", site],
    queryFn: ({ signal }) => api.phrases(site, signal),
    staleTime: 30000,
    enabled,
  });
}
