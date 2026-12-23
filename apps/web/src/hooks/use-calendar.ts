"use client";

import type {
  CalendarEventDto,
  CreateCalendarEventInput,
  FindFreeSlotsQuery,
  FreeSlotDto,
  ListCalendarEventsQuery,
  UpdateCalendarEventInput,
} from "@lifeos/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useApiClient } from "./use-api-client";

export function useCalendarEvents(query: Partial<ListCalendarEventsQuery> = {}) {
  const { api, isLoaded, isSignedIn } = useApiClient();

  return useQuery({
    queryKey: queryKeys.calendarEvents(query),
    enabled: isLoaded && isSignedIn,
    queryFn: async () => {
      const res = await api.get<CalendarEventDto[]>("/calendar-events", query);
      return res;
    },
  });
}

export function useFreeSlots(query: Partial<FindFreeSlotsQuery> & { enabled?: boolean }) {
  const { api, isLoaded, isSignedIn } = useApiClient();
  const { enabled = true, ...params } = query;

  return useQuery({
    queryKey: queryKeys.freeSlots(params),
    enabled: isLoaded && isSignedIn && enabled && Boolean(params.startAt && params.endAt),
    queryFn: async () => {
      const res = await api.get<FreeSlotDto[]>("/calendar-events/free-slots", params);
      return res.data;
    },
  });
}

export function useCreateCalendarEvent() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateCalendarEventInput) => {
      const res = await api.post<CalendarEventDto>("/calendar-events", input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useUpdateCalendarEvent() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      eventId,
      input,
    }: {
      eventId: string;
      input: UpdateCalendarEventInput;
    }) => {
      const res = await api.patch<CalendarEventDto>(`/calendar-events/${eventId}`, input);
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useDeleteCalendarEvent() {
  const { api } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (eventId: string) => {
      await api.delete(`/calendar-events/${eventId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["calendar"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
