import { assembleTokenAwareContext, type AssembledContextResult } from "@lifeos/ai";
import type { AiContextFilters } from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { NoteRagService } from "../rag/note-rag.service.js";
import type { ContextRetrieverRepositoryPort } from "./context-retriever.repository.js";

export interface BuildUserContextParams {
  actor: AuthenticatedUserContext;
  query: string;
  filters?: Partial<AiContextFilters>;
  conversationSummary?: string | null;
  summarizedHistoryTurns?: number;
}

export class ContextRetrieverService {
  constructor(
    private readonly contextRepo: ContextRetrieverRepositoryPort,
    private readonly noteRagService: NoteRagService,
  ) {}

  async buildContextForUser(params: BuildUserContextParams): Promise<AssembledContextResult> {
    const { actor, query, filters } = params;

    const [domainSnapshot, knowledgeChunks] = await Promise.all([
      this.contextRepo.fetchDomainCandidates(actor.userId, actor.timezone, {
        includeCompletedTasks: filters?.includeCompletedTasks,
      }),
      this.noteRagService
        .retrieveRelevantChunks(actor.userId, query, {
          topK: 6,
          minScore: 0.1,
          folder: filters?.noteFolder,
          tagSlugs: filters?.noteTags,
          includeArchived: filters?.includeArchivedNotes,
        })
        .catch(() => []),
    ]);

    return assembleTokenAwareContext(
      {
        profile: domainSnapshot.profile,
        tasks: domainSnapshot.tasks,
        goals: domainSnapshot.goals,
        habits: domainSnapshot.habits,
        calendarEvents: domainSnapshot.calendarEvents,
        knowledgeChunks,
        conversationSummary: params.conversationSummary,
        summarizedHistoryTurns: params.summarizedHistoryTurns,
      },
      query,
      {
        maxContextTokens: filters?.maxContextTokens,
        includeCompletedTasks: filters?.includeCompletedTasks,
      },
    );
  }
}
