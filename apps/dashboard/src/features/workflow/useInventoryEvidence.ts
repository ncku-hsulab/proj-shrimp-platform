import { useQuery } from "@tanstack/react-query";
import { useApp } from "@/app/context";

export function useInventoryEvidence(code: string) {
  const { site, api } = useApp();
  return useQuery({
    queryKey: ["inventoryEvidence", site, code],
    enabled: !!code,
    staleTime: 60000,
    queryFn: async ({ signal }) => {
      const kinds = site === "hualien" ? ["月報池況", "推估尾數", "收成標記"] : ["蝦苗鏡檢"];
      const pages = await Promise.all(
        kinds.map((kind) => api.archive(site, { pond: code, kind }, signal)),
      );
      return pages.flatMap((page) => page.items ?? []).sort((a, b) => b.day.localeCompare(a.day));
    },
  });
}
