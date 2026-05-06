import { z } from "zod";

const booleanFromEnv = z
  .string()
  .optional()
  .transform((value, context) => {
    if (value === undefined || value.trim() === "") {
      return undefined;
    }

    const normalized = value.toLowerCase();
    if (["true", "1", "yes"].includes(normalized)) {
      return true;
    }
    if (["false", "0", "no"].includes(normalized)) {
      return false;
    }

    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Expected a boolean-like value, received "${value}".`
    });
    return z.NEVER;
  });

const optionalPositiveInteger = z
  .string()
  .optional()
  .transform((value, context) => {
    if (value === undefined || value.trim() === "") {
      return undefined;
    }

    const parsed = Number.parseInt(value, 10);
    if (!Number.isInteger(parsed) || parsed < 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Expected a positive integer, received "${value}".`
      });
      return z.NEVER;
    }

    return parsed;
  });

const envSchema = z.object({
  GITLAB_TOKEN: z.string().min(1, "GITLAB_TOKEN is required."),
  GITLAB_HOST: z.string().url("GITLAB_HOST must be a valid URL."),
  GITLAB_PROJECT_ALLOWLIST: z.string().optional(),
  GITLAB_MIN_ACCESS_LEVEL: optionalPositiveInteger,
  GITLAB_PROJECT_SEARCH_TERM: z.string().optional(),
  REVIEW_MAX_DIFF_BYTES: optionalPositiveInteger.default("250000"),
  REVIEW_MAX_FILES: optionalPositiveInteger.default("100"),
  REVIEW_DRY_RUN_DEFAULT: booleanFromEnv.default("true"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info")
});

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface AppConfig {
  gitlabToken: string;
  gitlabHost: string;
  projectAllowlist: string[];
  minAccessLevel?: number | undefined;
  projectSearchTerm?: string | undefined;
  reviewMaxDiffBytes: number;
  reviewMaxFiles: number;
  reviewDryRunDefault: boolean;
  logLevel: LogLevel;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new ConfigError(`Invalid GitLab Buddy configuration. ${issues.join(" ")}`);
  }

  const values = parsed.data;
  const projectAllowlist =
    values.GITLAB_PROJECT_ALLOWLIST?.split(",")
      .map((entry) => entry.trim())
      .filter(Boolean) ?? [];

  return {
    gitlabToken: values.GITLAB_TOKEN,
    gitlabHost: values.GITLAB_HOST,
    projectAllowlist,
    minAccessLevel: values.GITLAB_MIN_ACCESS_LEVEL,
    projectSearchTerm: emptyToUndefined(values.GITLAB_PROJECT_SEARCH_TERM),
    reviewMaxDiffBytes: values.REVIEW_MAX_DIFF_BYTES,
    reviewMaxFiles: values.REVIEW_MAX_FILES,
    reviewDryRunDefault: values.REVIEW_DRY_RUN_DEFAULT,
    logLevel: values.LOG_LEVEL
  };
}

function emptyToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
