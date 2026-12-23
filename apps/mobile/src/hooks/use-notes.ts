import type {
  CreateNoteInput,
  CreateNoteLinkInput,
  ListNotesQuery,
  NoteDto,
  NoteLinkDto,
  NoteTagDto,
  UpdateNoteInput,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mobileQueryKeys } from "@/services/query-keys";
import { useMobileApiClient } from "./use-api-client";

export function useNotes(query: Partial<ListNotesQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.notes(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<NoteDto[]>("/notes", query);
      return res;
    },
  });
}

export function useNote(noteId: string) {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.note(noteId),
    enabled: isLoaded && isSignedIn && Boolean(noteId),
    queryFn: async () => {
      const res = await api.get<NoteDto>(`/notes/${noteId}`);
      return res.data;
    },
  });
}

export function useNoteTags() {
  const { api, isLoaded, isSignedIn } = useMobileApiClient();

  return useQuery({
    queryKey: mobileQueryKeys.noteTags,
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<NoteTagDto[]>("/notes/tags");
      return res.data;
    },
  });
}

export function useCreateNote() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateNoteInput) => {
      const res = await api.post<NoteDto>("/notes", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useUpdateNote() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, input }: { noteId: string; input: UpdateNoteInput }) => {
      const res = await api.patch<NoteDto>(`/notes/${noteId}`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.note(vars.noteId) });
    },
  });
}

export function useDeleteNote() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, permanent = false }: { noteId: string; permanent?: boolean }) => {
      await api.delete(
        `/notes/${noteId}`,
        undefined,
        permanent ? { permanent: "true" } : undefined,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });
}

export function useRestoreNote() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (noteId: string) => {
      const res = await api.post<NoteDto>(`/notes/${noteId}/restore`);
      return res.data;
    },
    onSuccess: (_, noteId) => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.note(noteId) });
    },
  });
}

export function useLinkNoteEntity() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, input }: { noteId: string; input: CreateNoteLinkInput }) => {
      const res = await api.post<NoteLinkDto>(`/notes/${noteId}/links`, input);
      return res.data;
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.note(vars.noteId) });
    },
  });
}

export function useUnlinkNoteEntity() {
  const { api } = useMobileApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ noteId, linkId }: { noteId: string; linkId: string }) => {
      await api.delete(`/notes/${noteId}/links/${linkId}`);
    },
    onSuccess: (_, vars) => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
      void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.note(vars.noteId) });
    },
  });
}
