import { useAuth } from "@clerk/clerk-expo";
import { useMemo } from "react";
import { MobileApiClient } from "@/services/api-client";

export function useMobileApiClient(): {
  api: MobileApiClient;
  isLoaded: boolean;
  isSignedIn: boolean;
} {
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const api = useMemo(() => new MobileApiClient(() => getToken()), [getToken]);

  return {
    api,
    isLoaded: Boolean(isLoaded),
    isSignedIn: Boolean(isSignedIn),
  };
}
