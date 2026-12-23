"use client";

import type {
  CompleteOnboardingInput,
  UpdateUserProfileInput,
  UserProfileDto,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useApiClient } from "./use-api-client";

export function useUserProfile() {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.userProfile,
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<UserProfileDto>("/users/me");
      return res.data;
    },
  });
}

export function useUpdateUserProfile() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: UpdateUserProfileInput) => {
      const res = await api.patch<UserProfileDto>("/users/me", input);
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.userProfile, updated);
    },
  });
}

export function useCompleteOnboarding() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CompleteOnboardingInput) => {
      const res = await api.post<UserProfileDto>("/users/me/onboarding", input);
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.userProfile, updated);
    },
  });
}

export function useExportUserData() {
  const { api } = useApiClient();

  return useMutation({
    mutationFn: async () => {
      const res = await api.get<Record<string, unknown>>("/users/me/export");
      return res.data;
    },
  });
}

export function useDeleteUserAccount() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (confirmText: "DELETE") => {
      await api.delete("/users/me", { confirmText });
    },
    onSuccess: () => {
      queryClient.clear();
    },
  });
}
