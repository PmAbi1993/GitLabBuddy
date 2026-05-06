import { Gitlab } from "@gitbeaker/rest";
import type { AppConfig } from "../config.js";

export type GitLabClient = InstanceType<typeof Gitlab>;

export function createGitLabClient(config: AppConfig): GitLabClient {
  return new Gitlab({
    host: config.gitlabHost,
    token: config.gitlabToken
  });
}
