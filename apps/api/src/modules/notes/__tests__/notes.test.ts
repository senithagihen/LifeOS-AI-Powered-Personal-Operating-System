import type {
  CreateNoteInput,
  CreateNoteLinkInput,
  CreateNoteTagInput,
  ListNotesQuery,
  NoteDto,
  NoteLinkDto,
  NoteTagDto,
  UpdateNoteInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import { slugifyTag, type NoteListResult, type NoteRepositoryPort } from "../notes.repository.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "User A",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_user_b",
  email: "b@lifeos.dev",
  displayName: "User B",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createInMemoryNoteRepo(): NoteRepositoryPort {
  const notes = new Map<string, NoteDto>();
  const tags = new Map<string, NoteTagDto & { userId: string }>();
  const ownedProjects = new Map<string, string>([
    ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", USER_A.userId],
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", USER_B.userId],
  ]);
  let seq = 1;

  const makeTags = (userId: string, names: string[]): NoteTagDto[] =>
    names.map((name) => {
      const slug = slugifyTag(name);
      const key = `${userId}:${slug}`;
      const existing = tags.get(key);
      if (existing) return existing;
      const created = {
        id: `71000000-0000-4000-8000-00000000000${seq++}`,
        userId,
        name,
        slug,
        colorHex: null,
      };
      tags.set(key, created);
      return created;
    });

  return {
    async create(userId, input: CreateNoteInput) {
      const id = `70000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const note: NoteDto = {
        id,
        userId,
        title: input.title,
        contentMarkdown: input.contentMarkdown,
        folder: input.folder ?? null,
        isPinned: input.isPinned,
        isArchived: false,
        deletedAt: null,
        tags: makeTags(userId, input.tags),
        links: [],
        createdAt: now,
        updatedAt: now,
      };
      notes.set(id, note);
      return note;
    },
    async list(userId, query: ListNotesQuery): Promise<NoteListResult> {
      const items = [...notes.values()].filter(
        (n) =>
          n.userId === userId &&
          (query.includeDeleted || n.deletedAt === null) &&
          (!query.search ||
            n.title.toLowerCase().includes(query.search.toLowerCase()) ||
            n.contentMarkdown.toLowerCase().includes(query.search.toLowerCase())),
      );
      return { items, total: items.length };
    },
    async findByIdForUser(noteId, userId, includeDeleted = false) {
      const n = notes.get(noteId);
      if (!n || n.userId !== userId || (!includeDeleted && n.deletedAt !== null)) return null;
      return n;
    },
    async update(noteId, userId, input: UpdateNoteInput) {
      const existing = notes.get(noteId)!;
      const updated: NoteDto = {
        ...existing,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.contentMarkdown !== undefined ? { contentMarkdown: input.contentMarkdown } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        ...(input.tags !== undefined ? { tags: makeTags(userId, input.tags) } : {}),
        updatedAt: new Date().toISOString(),
      };
      notes.set(noteId, updated);
      return updated;
    },
    async softDelete(noteId) {
      notes.get(noteId)!.deletedAt = new Date().toISOString();
    },
    async restore(noteId) {
      const n = notes.get(noteId)!;
      n.deletedAt = null;
      return n;
    },
    async hardDelete(noteId) {
      notes.delete(noteId);
    },
    async listTags(userId) {
      return [...tags.values()].filter((t) => t.userId === userId);
    },
    async createTag(userId, input: CreateNoteTagInput) {
      return makeTags(userId, [input.name])[0]!;
    },
    async verifyTargetOwnership(userId, targetType, targetId) {
      return targetType === "PROJECT" && ownedProjects.get(targetId) === userId;
    },
    async createLink(_userId, noteId, input: CreateNoteLinkInput): Promise<NoteLinkDto> {
      const link: NoteLinkDto = {
        id: `72000000-0000-4000-8000-00000000000${seq++}`,
        noteId,
        targetType: input.targetType,
        targetId: input.targetId,
        createdAt: new Date().toISOString(),
      };
      notes.get(noteId)!.links.push(link);
      return link;
    },
    async findLinkByIdForUser(noteId, linkId, userId) {
      const n = notes.get(noteId);
      return Boolean(n && n.userId === userId && n.links.some((l) => l.id === linkId));
    },
    async deleteLink(linkId) {
      for (const n of notes.values()) {
        n.links = n.links.filter((l) => l.id !== linkId);
      }
    },
  };
}

describe("Notes & Knowledge Management Module", () => {
  it("supports Markdown notes, normalized tags, entity link ownership checks, search, soft-delete, and restore", async () => {
    const noteRepo = createInMemoryNoteRepo();
    let activeUser = USER_A;

    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async (clerkId) => (clerkId === USER_A.clerkUserId ? USER_A : USER_B),
      upsertFromClerkIdentity: async () => activeUser,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      noteRepository: noteRepo,
      resolveClerkAuth: async () => ({ clerkUserId: activeUser.clerkUserId, sessionId: "s" }),
    });

    const createRes = await request(app)
      .post("/api/v1/notes")
      .send({
        title: "Quarterly Review Notes",
        contentMarkdown: "## Wins\nShipped modular API",
        tags: ["Engineering", "Quarterly Review"],
        isPinned: true,
      });
    expect(createRes.status).toBe(201);
    const noteId = createRes.body.data.id as string;
    expect(createRes.body.data.tags).toHaveLength(2);

    // Cross-tenant link rejected
    const badLink = await request(app).post(`/api/v1/notes/${noteId}/links`).send({
      targetType: "PROJECT",
      targetId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(badLink.status).toBe(404);

    // Owned link succeeds
    const goodLink = await request(app).post(`/api/v1/notes/${noteId}/links`).send({
      targetType: "PROJECT",
      targetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(goodLink.status).toBe(201);

    // Soft-delete hides from normal GET/search, restore brings it back
    const delRes = await request(app).delete(`/api/v1/notes/${noteId}`);
    expect(delRes.status).toBe(204);

    const searchHidden = await request(app).get("/api/v1/notes?search=Quarterly");
    expect(searchHidden.body.data).toHaveLength(0);

    const restoreRes = await request(app).post(`/api/v1/notes/${noteId}/restore`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.deletedAt).toBeNull();

    activeUser = USER_B;
    const idorGet = await request(app).get(`/api/v1/notes/${noteId}`);
    expect(idorGet.status).toBe(404);
  });
});
