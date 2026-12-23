import type {
  LifeOsAgentName,
  LifeOsToolName,
  SpecialistConflict,
  SpecialistInput,
  SpecialistOutput,
  SpecialistProposedAction,
} from "@lifeos/shared";
import type { z } from "zod";

export interface AgentLimits {
  readonly maxToolCalls: number;
  readonly maxItemsReturned: number;
  readonly defaultTimeoutMs: number;
  readonly maxTokenBudget: number;
}

export interface AgentPermissionPolicy {
  readonly readOnly: boolean;
  readonly allowedReadTools: readonly LifeOsToolName[];
  readonly allowedProposeWriteTools: readonly LifeOsToolName[];
  readonly canSynthesizeFinalResponse: boolean;
}

export interface AgentDefinition {
  readonly name: LifeOsAgentName;
  readonly roleTitle: string;
  readonly scope: string;
  readonly instructions: string;
  readonly permissions: AgentPermissionPolicy;
  readonly limits: AgentLimits;
  readonly inputSchema: z.ZodType<SpecialistInput>;
  readonly outputSchema: z.ZodType<SpecialistOutput>;
}

export interface CalendarSlotWindow {
  startAt: string;
  endAt: string;
  durationMinutes: number;
}

export interface ExistingCalendarSpan {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

export interface ConflictResolutionResult {
  resolvedActions: SpecialistProposedAction[];
  conflicts: SpecialistConflict[];
  warnings: string[];
}
