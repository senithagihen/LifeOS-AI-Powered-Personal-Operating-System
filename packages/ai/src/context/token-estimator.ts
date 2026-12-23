export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEstimate = Math.ceil(trimmed.length / 3.8);
  const wordCount = trimmed.split(/\s+/).length;
  return Math.max(charEstimate, Math.ceil(wordCount * 1.25));
}

export function truncateToTokenBudget(text: string, maxTokens: number): string {
  if (maxTokens <= 0) return "";
  if (estimateTokens(text) <= maxTokens) return text;
  const approxMaxChars = Math.max(16, Math.floor(maxTokens * 3.5));
  if (text.length <= approxMaxChars) return text;
  return `${text.slice(0, approxMaxChars - 3).trimEnd()}...`;
}
