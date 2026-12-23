import type { CreateTaskInput, ListTasksQuery, TaskDto, UpdateTaskInput } from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiSuccessEnvelope } from "@/services/api-client";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export function useTasks(query: Partial<ListTasksQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.tasks(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<TaskDto[]>("/tasks", query);
      return res;
    },
  });
}

export function useTask(taskId: string) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.task(taskId),
    enabled: isLoaded && isSignedIn && Boolean(taskId),
    queryFn: async () => {
      const res = await api.get<TaskDto>(`/tasks/${taskId}`);
      return res.data;
    },
  });
}

export function useCreateTask() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateTaskInput) => {
      const res = await api.post<TaskDto>("/tasks", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useUpdateTask() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskId, input }: { taskId: string; input: UpdateTaskInput }) => {
      const res = await api.patch<TaskDto>(`/tasks/${taskId}`, input);
      return res.data;
    },
    onMutate: async ({ taskId, input }) => {
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      const previousLists = queryClient.getQueriesData<ApiSuccessEnvelope<TaskDto[]>>({
        queryKey: ["tasks"],
      });

      queryClient.setQueriesData<ApiSuccessEnvelope<TaskDto[]>>({ queryKey: ["tasks"] }, (old) => {
        if (!old || !Array.isArray(old.data)) return old;
        return {
          ...old,
          data: old.data.map((t) =>
            t.id === taskId ? { ...t, ...input, updatedAt: new Date().toISOString() } : t,
          ),
        };
      });

      return { previousLists };
    },
    onError: (_err, _vars, context) => {
      for (const [key, data] of context?.previousLists ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: (_data, _err, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.task(vars.taskId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useDeleteTask() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (taskId: string) => {
      await api.delete(`/tasks/${taskId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
