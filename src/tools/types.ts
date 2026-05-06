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

export interface GitLabMergeRequestDiff {
  old_path: string;
  new_path: string;
  diff?: string;
  new_file?: boolean;
  renamed_file?: boolean;
  deleted_file?: boolean;
  generated_file?: boolean;
  too_large?: boolean;
  collapsed?: boolean;
  binary?: boolean;
  a_mode?: string;
  b_mode?: string;
}

export interface GitLabDiscussion {
  id: string;
  individual_note?: boolean;
  notes: GitLabDiscussionNote[];
}

export interface GitLabDiscussionNote {
  id: number;
  type?: string | null;
  body: string;
  author?: GitLabUser;
  created_at?: string;
  updated_at?: string;
  resolvable?: boolean;
  resolved?: boolean;
  system?: boolean;
  position?: GitLabDiscussionPosition | null;
}

export interface GitLabDiscussionPosition {
  base_sha?: string | undefined;
  start_sha?: string | undefined;
  head_sha?: string | undefined;
  old_path?: string | undefined;
  new_path?: string | undefined;
  position_type?: string | undefined;
  old_line?: number | null | undefined;
  new_line?: number | null | undefined;
  line_range?: unknown;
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
    allDiffs?(
      projectId: string | number,
      mergeRequestIid: number,
      options?: Record<string, unknown>
    ): Promise<GitLabMergeRequestDiff[]>;
    allPipelines?(
      projectId: string | number,
      mergeRequestIid: number,
      options?: Record<string, unknown>
    ): Promise<unknown[]>;
  };
  MergeRequestDiscussions?: {
    all?(
      projectId: string | number,
      mergeRequestIid: number,
      options?: Record<string, unknown>
    ): Promise<GitLabDiscussion[]>;
    create?(
      projectId: string | number,
      mergeRequestIid: number,
      body: string,
      options?: { position?: GitLabDiscussionPosition } & Record<string, unknown>
    ): Promise<GitLabDiscussion>;
  };
  MergeRequestNotes?: {
    create?(
      projectId: string | number,
      mergeRequestIid: number,
      body: string,
      options?: Record<string, unknown>
    ): Promise<unknown>;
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
