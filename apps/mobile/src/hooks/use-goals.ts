import type {
  CreateGoalCheckInInput,
  CreateGoalInput,
  GoalCheckInDto,
  GoalDto,
  ListGoalsQuery,
  UpdateGoalInput,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export function useGoals(query: Partial<ListGoalsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.goals(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<GoalDto[]>("/goals", query);
      return res;
    },
  });
}

export function useGoal(goalId: string) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.goal(goalId),
    enabled: isLoaded && isSignedIn && Boolean(goalId),
    queryFn: async () => {
      const res = await api.get<GoalDto>(`/goals/${goalId}`);
      return res.data;
    },
  });
}

export function useCreateGoal() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateGoalInput) => {
      const res = await api.post<GoalDto>("/goals", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useUpdateGoal() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ goalId, input }: { goalId: string; input: UpdateGoalInput }) => {
      const res = await api.patch<GoalDto>(`/goals/${goalId}`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.goal(vars.goalId) });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useDeleteGoal() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (goalId: string) => {
      await api.delete(`/goals/${goalId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useLogGoalCheckIn() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ goalId, input }: { goalId: string; input: CreateGoalCheckInInput }) => {
      const res = await api.post<GoalCheckInDto>(`/goals/${goalId}/check-ins`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.goal(vars.goalId) });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
