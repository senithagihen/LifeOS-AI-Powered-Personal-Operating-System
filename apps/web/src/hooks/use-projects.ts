"use client";

import type {
  CreateProjectInput,
  CreateProjectMilestoneInput,
  ListProjectsQuery,
  ProjectDto,
  ProjectMilestoneDto,
  UpdateProjectInput,
  UpdateProjectMilestoneInput,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useApiClient } from "./use-api-client";

export function useProjects(query: Partial<ListProjectsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.projects(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<ProjectDto[]>("/projects", query);
      return res;
    },
  });
}

export function useProject(projectId: string) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.project(projectId),
    enabled: isLoaded && isSignedIn && Boolean(projectId),
    queryFn: async () => {
      const res = await api.get<ProjectDto>(`/projects/${projectId}`);
      return res.data;
    },
  });
}

export function useCreateProject() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateProjectInput) => {
      const res = await api.post<ProjectDto>("/projects", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

export function useUpdateProject() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ projectId, input }: { projectId: string; input: UpdateProjectInput }) => {
      const res = await api.patch<ProjectDto>(`/projects/${projectId}`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

export function useArchiveProject() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (projectId: string) => {
      const res = await api.post<ProjectDto>(`/projects/${projectId}/archive`);
      return res.data;
    },
    onSuccess: (_, projectId) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
    },
  });
}

export function useDeleteProject() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectId,
      taskDisposition,
    }: {
      projectId: string;
      taskDisposition: "MOVE_TO_INBOX" | "DELETE_TASKS";
    }) => {
      await api.delete(`/projects/${projectId}`, undefined, { taskDisposition });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

export function useCreateMilestone() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectId,
      input,
    }: {
      projectId: string;
      input: CreateProjectMilestoneInput;
    }) => {
      const res = await api.post<ProjectMilestoneDto>(`/projects/${projectId}/milestones`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateMilestone() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      projectId,
      milestoneId,
      input,
    }: {
      projectId: string;
      milestoneId: string;
      input: UpdateProjectMilestoneInput;
    }) => {
      const res = await api.patch<ProjectMilestoneDto>(
        `/projects/${projectId}/milestones/${milestoneId}`,
        input,
      );
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useDeleteMilestone() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ projectId, milestoneId }: { projectId: string; milestoneId: string }) => {
      await api.delete(`/projects/${projectId}/milestones/${milestoneId}`);
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
