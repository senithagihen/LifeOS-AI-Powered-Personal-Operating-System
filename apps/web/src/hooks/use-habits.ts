"use client";

import type {
  CreateHabitInput,
  HabitDto,
  HabitLogDto,
  ListHabitLogsQuery,
  ListHabitsQuery,
  UpdateHabitInput,
  UpsertHabitLogSchema,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { queryKeys } from "@/lib/query-keys";
import { useApiClient } from "./use-api-client";

type UpsertHabitLogBody = z.infer<typeof UpsertHabitLogSchema>;

export function useHabits(query: Partial<ListHabitsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.habits(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<HabitDto[]>("/habits", query);
      return res;
    },
  });
}

export function useHabitLogs(habitId: string, query: Partial<ListHabitLogsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.habitLogs(habitId, query),
    enabled: isLoaded && isSignedIn && Boolean(habitId),
    queryFn: async () => {
      const res = await api.get<HabitLogDto[]>(`/habits/${habitId}/logs`, query);
      return res.data;
    },
  });
}

export function useCreateHabit() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateHabitInput) => {
      const res = await api.post<HabitDto>("/habits", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useUpdateHabit() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ habitId, input }: { habitId: string; input: UpdateHabitInput }) => {
      const res = await api.patch<HabitDto>(`/habits/${habitId}`, input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
    },
  });
}

export function useDeleteHabit() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (habitId: string) => {
      await api.delete(`/habits/${habitId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useLogHabitCheckIn() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      habitId,
      localDate,
      input,
    }: {
      habitId: string;
      localDate: string;
      input: UpsertHabitLogBody;
    }) => {
      const res = await api.put<HabitLogDto>(`/habits/${habitId}/logs/${localDate}`, input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
