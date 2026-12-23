import { createHash } from "node:crypto";
import { estimateTokens } from "../context/token-estimator.js";

export interface DocumentChunkInput {
  noteId: string;
  title: string;
  contentMarkdown: string;
  folder?: string | null;
  tagSlugs?: string[];
  isArchived?: boolean;
  targetTokens?: number;
  overlapTokens?: number;
}

export interface DocumentChunkRecord {
  noteId: string;
  chunkIndex: number;
  headingPath: string | null;
  content: string;
  tokenCount: number;
  contentHash: string;
  folder: string | null;
  tagSlugs: string[];
  isArchived: boolean;
}

export function extractPlainTextFromMarkdown(markdown: string): string {
  // Strip YAML frontmatter if present
  const withoutFrontmatter = markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
  // Strip HTML tags safely while keeping inner text
  const withoutHtml = withoutFrontmatter.replace(/<[^>]+>/g, " ");
  // Normalize excessive blank lines
  return withoutHtml.replace(/\n{3,}/g, "\n\n").trim();
}

export function computeSha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

interface MarkdownSection {
  headingPath: string | null;
  body: string;
}

function splitMarkdownSections(title: string, cleanText: string): MarkdownSection[] {
  const lines = cleanText.split(/\r?\n/);
  const headingStack: string[] = [title.trim()];
  const sections: MarkdownSection[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join("\n").trim();
    if (body.length > 0) {
      sections.push({
        headingPath: headingStack.join(" > ").slice(0, 255),
        body,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const match = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (match) {
      flush();
      const level = match[1]?.length ?? 1;
      const headingText = (match[2] ?? "").trim();
      headingStack.splice(level);
      headingStack[level] = headingText;
      buffer.push(line);
    } else {
      buffer.push(line);
    }
  }
  flush();

  if (sections.length === 0) {
    sections.push({
      headingPath: title.trim().slice(0, 255) || null,
      body: title.trim(),
    });
  }

  return sections;
}

function splitSectionByTokenWindow(
  text: string,
  targetTokens: number,
  overlapTokens: number,
): string[] {
  if (estimateTokens(text) <= targetTokens) {
    return [text];
  }

  const paragraphs = text.split(/\n{2,}/).filter((p) => p.trim().length > 0);
  const chunks: string[] = [];
  let currentParts: string[] = [];
  let currentTokens = 0;

  for (const para of paragraphs) {
    const paraTokens = estimateTokens(para);
    if (paraTokens > targetTokens) {
      if (currentParts.length > 0) {
        chunks.push(currentParts.join("\n\n"));
        currentParts = [];
        currentTokens = 0;
      }
      // Split oversized paragraph by words
      const words = para.split(/\s+/);
      const step = Math.max(20, Math.floor((targetTokens - overlapTokens) / 1.3));
      const win = Math.max(40, Math.floor(targetTokens / 1.3));
      for (let i = 0; i < words.length; i += step) {
        const slice = words
          .slice(i, i + win)
          .join(" ")
          .trim();
        if (slice) chunks.push(slice);
        if (i + win >= words.length) break;
      }
      continue;
    }

    if (currentTokens + paraTokens > targetTokens && currentParts.length > 0) {
      chunks.push(currentParts.join("\n\n"));
      const tail = currentParts[currentParts.length - 1];
      if (tail && estimateTokens(tail) <= overlapTokens) {
        currentParts = [tail, para];
        currentTokens = estimateTokens(tail) + paraTokens;
      } else {
        currentParts = [para];
        currentTokens = paraTokens;
      }
    } else {
      currentParts.push(para);
      currentTokens += paraTokens;
    }
  }

  if (currentParts.length > 0) {
    chunks.push(currentParts.join("\n\n"));
  }

  return chunks;
}

export function chunkMarkdownDocument(input: DocumentChunkInput): DocumentChunkRecord[] {
  const targetTokens = input.targetTokens ?? 260;
  const overlapTokens = input.overlapTokens ?? 45;
  const cleanBody = extractPlainTextFromMarkdown(input.contentMarkdown);
  const sections = splitMarkdownSections(input.title, cleanBody);
  const tagSlugs = [...new Set((input.tagSlugs ?? []).map((t) => t.toLowerCase()))];

  const records: DocumentChunkRecord[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const windows = splitSectionByTokenWindow(section.body, targetTokens, overlapTokens);
    for (const chunkBody of windows) {
      const enriched = `Title: ${input.title}\n${section.headingPath ? `Section: ${section.headingPath}\n` : ""}${chunkBody}`;
      records.push({
        noteId: input.noteId,
        chunkIndex,
        headingPath: section.headingPath,
        content: enriched,
        tokenCount: estimateTokens(enriched),
        contentHash: computeSha256(enriched),
        folder: input.folder ?? null,
        tagSlugs,
        isArchived: Boolean(input.isArchived),
      });
      chunkIndex += 1;
    }
  }

  return records;
}

export function tokenizeSearchTerms(text: string): string[] {
  return [...new Set(text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [])];
}

export function computeLexicalOverlap(queryTerms: string[], targetText: string): number {
  if (queryTerms.length === 0) return 0;
  const lowered = targetText.toLowerCase();
  let hits = 0;
  for (const term of queryTerms) {
    if (lowered.includes(term)) hits += 1;
  }
  return hits / queryTerms.length;
}

export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecB.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i] ?? 0;
    const b = vecB[i] ?? 0;
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}
