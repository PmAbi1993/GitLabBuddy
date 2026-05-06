import type { z } from "zod";
import type { AppConfig } from "../config.js";

export interface ToolRegistrar {
  tool<Input extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: Input,
    handler: (input: z.objectOutputType<Input, z.ZodTypeAny>) => Promise<unknown> | unknown
  ): void;
}

export interface GitLabProject {
  id: number;
  name?: string;
  name_with_namespace?: string;
  path_with_namespace?: string;
  web_url?: string;
  default_branch?: string;
  visibility?: string;
  permissions?: {
    project_access?: { access_level?: number };
    group_access?: { access_level?: number };
  };
}

export interface GitLabMergeRequest {
  id?: number;
  iid: number;
  project_id?: number;
  title: string;
  description?: string;
  state?: string;
  draft?: boolean;
  work_in_progress?: boolean;
  source_branch?: string;
  target_branch?: string;
  web_url?: string;
  merge_status?: string;
  detailed_merge_status?: string;
  author?: GitLabUser;
  assignees?: GitLabUser[];
  reviewers?: GitLabUser[];
  labels?: string[];
  milestone?: unknown;
  diff_refs?: {
    base_sha?: string;
    start_sha?: string;
    head_sha?: string;
  };
  created_at?: string;
  updated_at?: string;
}

export interface GitLabUser {
  id?: number;
  username?: string;
  name?: string;
  web_url?: string;
}

export interface GitLabApi {
  Projects: {
    all(options?: Record<string, unknown>): Promise<GitLabProject[]>;
  };
  MergeRequests: {
    all(options?: Record<string, unknown>): Promise<GitLabMergeRequest[]>;
    show(projectId: string | number, mergeRequestIid: number, options?: Record<string, unknown>): Promise<GitLabMergeRequest>;
  };
  MergeRequestApprovals?: {
    show?: (projectId: string | number, mergeRequestIid: number) => Promise<unknown>;
  };
  Pipelines?: {
    all(projectId: string | number, options?: Record<string, unknown>): Promise<unknown[]>;
  };
}

export interface ToolContext {
  config: AppConfig;
  gitlab: GitLabApi;
}
