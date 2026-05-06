import { fail, type McpTextResponse, type ToolError } from "../mcp/responses.js";

interface GitLabLikeError {
  message?: string;
  cause?: unknown;
  response?: {
    status?: number;
    statusText?: string;
  };
}

export function toToolError(error: unknown): ToolError {
  const gitlabError = error as GitLabLikeError;
  const status = gitlabError.response?.status;
  const statusText = gitlabError.response?.statusText;
  const message = status
    ? `GitLab returned ${status}${statusText ? ` ${statusText}` : ""}.`
    : gitlabError.message || "Unexpected GitLab error.";

  return {
    message,
    hint: hintForStatus(status),
    code: status ? `GITLAB_${status}` : "GITLAB_ERROR"
  };
}

export function gitlabFailure(error: unknown): McpTextResponse {
  return fail(toToolError(error));
}

function hintForStatus(status: number | undefined): string {
  switch (status) {
    case 401:
      return "Check that GITLAB_TOKEN is valid and has not expired.";
    case 403:
      return "Check token scopes and project membership.";
    case 404:
      return "Check the project path/id and merge request IID.";
    case 429:
      return "GitLab rate limited the request. Retry later or reduce request volume.";
    default:
      return "Check GitLab connectivity, permissions, and request parameters.";
  }
}
