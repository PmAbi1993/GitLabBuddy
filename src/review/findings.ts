import { createHash } from "node:crypto";
import { z } from "zod";
import { redactSecrets } from "./redaction.js";

export const findingSeveritySchema = z.enum(["critical", "high", "medium", "low"]);
export const findingSideSchema = z.enum(["old", "new"]);

export const reviewFindingSchema = z.object({
  id: z.string().min(1).optional(),
  severity: findingSeveritySchema.default("medium"),
  title: z.string().min(1),
  body: z.string().min(1),
  file_path: z.string().min(1).optional(),
  line: z.number().int().positive().optional(),
  side: findingSideSchema.optional().default("new")
});

export const reviewFindingsSchema = z.array(reviewFindingSchema).min(1);

export type ReviewFinding = z.infer<typeof reviewFindingSchema>;
export type FindingSeverity = z.infer<typeof findingSeveritySchema>;
export type FindingSide = z.infer<typeof findingSideSchema>;

export interface NormalizedFinding extends ReviewFinding {
  severity: FindingSeverity;
  body: string;
  side: FindingSide;
  fingerprint: string;
}

export function normalizeFinding(finding: ReviewFinding): NormalizedFinding {
  const severity = finding.severity ?? "medium";
  const side = finding.side ?? "new";
  const body = redactSecrets(finding.body);
  const title = redactSecrets(finding.title);
  const fingerprint = createFindingFingerprint({
    ...finding,
    severity,
    side,
    body,
    title
  });

  return {
    ...finding,
    severity,
    side,
    body,
    title,
    fingerprint
  };
}

export function createFindingFingerprint(finding: ReviewFinding): string {
  const stablePayload = [
    finding.file_path ?? "general",
    finding.line ?? "no-line",
    finding.side ?? "new",
    finding.title.trim().toLowerCase(),
    finding.body.trim().toLowerCase()
  ].join("|");

  return createHash("sha256").update(stablePayload).digest("hex").slice(0, 16);
}
