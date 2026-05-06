export const REDACTED_SECRET = "[REDACTED_SECRET]";

export function redactSecrets(value: string): string {
  return value
    .replace(/\bglpat-[A-Za-z0-9_.-]{20,}\b/g, REDACTED_SECRET)
    .replace(
      /\b(?:ghp|github_pat|glrt|gloas|glcbt|glimt|glagent)-[A-Za-z0-9_.-]{20,}\b/g,
      REDACTED_SECRET
    )
    .replace(
      /\b([A-Z0-9_]*(?:API[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|PRIVATE[_-]?TOKEN|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*)(\s*[:=]\s*)(["']?)[^"'\s,}]+(\3)/gi,
      (_match, key: string, separator: string, quote: string) =>
        `${key}${separator}${quote}${REDACTED_SECRET}${quote}`
    )
    .replace(
      /\b(Bearer|Token)\s+[A-Za-z0-9_.=-]{20,}\b/gi,
      (_match, prefix: string) => `${prefix} ${REDACTED_SECRET}`
    );
}
