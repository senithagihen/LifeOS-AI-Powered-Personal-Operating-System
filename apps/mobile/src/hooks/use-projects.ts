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
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export function useProjects(query: Partial<ListProjectsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.projects(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<ProjectDto[]>("/projects", query);
      return res;
    },
  });
}

export function useProject(projectId: string) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.project(projectId),
    enabled: isLoaded && isSignedIn && Boolean(projectId),
    queryFn: async () => {
      const res = await api.get<ProjectDto>(`/projects/${projectId}`);
      return res.data;
    },
  });
}

export function useCreateProject() {
  const { api } = useMobileApiClient();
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
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ projectId, input }: { projectId: string; input: UpdateProjectInput }) => {
      const res = await api.patch<ProjectDto>(`/projects/${projectId}`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["goals"] });
    },
  });
}

export function useArchiveProject() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (projectId: string) => {
      const res = await api.post<ProjectDto>(`/projects/${projectId}/archive`);
      return res.data;
    },
    onSuccess: (_, projectId) => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.project(projectId) });
    },
  });
}

export function useDeleteProject() {
  const { api } = useMobileApiClient();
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
  const { api } = useMobileApiClient();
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
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useUpdateMilestone() {
  const { api } = useMobileApiClient();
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
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.project(vars.projectId) });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
