"use client";

import type { AnalyticsSummaryDto, AnalyticsSummaryQuery } from "@lifeos/shared";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useApiClient } from "./use-api-client";

export function useAnalyticsSummary(query: Partial<AnalyticsSummaryQuery> = { range: "7d" }) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.analytics(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<AnalyticsSummaryDto>("/analytics/summary", query);
      return res.data;
    },
  });
}
