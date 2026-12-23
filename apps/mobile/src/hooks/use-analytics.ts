import type { AnalyticsSummaryDto, AnalyticsSummaryQuery } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export function useAnalyticsSummary(query: Partial<AnalyticsSummaryQuery> = { range: "7d" }) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.analytics(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<AnalyticsSummaryDto>("/analytics/summary", query);
      return res.data;
    },
  });
}
