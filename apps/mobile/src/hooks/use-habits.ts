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
import type { ApiSuccessEnvelope } from "@/services/api-client";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

type UpsertHabitLogBody = z.infer<typeof UpsertHabitLogSchema>;

export function useHabits(query: Partial<ListHabitsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.habits(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<HabitDto[]>("/habits", query);
      return res;
    },
  });
}

export function useHabitLogs(habitId: string, query: Partial<ListHabitLogsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.habitLogs(habitId, query),
    enabled: isLoaded && isSignedIn && Boolean(habitId),
    queryFn: async () => {
      const res = await api.get<HabitLogDto[]>(`/habits/${habitId}/logs`, query);
      return res.data;
    },
  });
}

export function useCreateHabit() {
  const { api } = useMobileApiClient();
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
  const { api } = useMobileApiClient();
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
  const { api } = useMobileApiClient();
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
  const { api } = useMobileApiClient();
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
    onMutate: async ({ habitId, input }) => {
      await queryClient.cancelQueries({ queryKey: ["habits"] });
      const previous = queryClient.getQueriesData<ApiSuccessEnvelope<HabitDto[]>>({
        queryKey: ["habits"],
      });

      queryClient.setQueriesData<ApiSuccessEnvelope<HabitDto[]>>(
        { queryKey: ["habits"] },
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          return {
            ...old,
            data: old.data.map((habit) => {
              if (habit.id !== habitId) return habit;
              const nextCount = input.completedCount;
              const nextDone =
                input.isCompleted !== undefined
                  ? input.isCompleted
                  : nextCount >= habit.targetCountPerPeriod;
              return {
                ...habit,
                stats: {
                  ...habit.stats,
                  todayCount: nextCount,
                  completedToday: nextDone,
                },
              };
            }),
          };
        },
      );

      return { previous };
    },
    onError: (_err, _vars, context) => {
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: (_, __, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["habits"] });
      void queryClient.invalidateQueries({ queryKey: ["habits", vars.habitId, "logs"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
