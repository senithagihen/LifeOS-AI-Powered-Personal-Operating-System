"use client";

import { useAuth } from "@clerk/nextjs";
import { useMemo } from "react";
import { ApiClient } from "@/lib/api-client";

export function useApiClient(): {
  api: ApiClient;
  isLoaded: boolean;
  isSignedIn: boolean;
} {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const api = useMemo(() => new ApiClient(() => getToken()), [getToken]);

  return {
    api,
    isLoaded: Boolean(isLoaded),
    isSignedIn: Boolean(isSignedIn),
  };
}
