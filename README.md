# GitLab Buddy

GitLab Buddy is a Model Context Protocol server for safe, review-oriented GitLab merge request workflows. The current scaffold focuses on a production-shaped foundation: TypeScript, config validation, GitLab REST access, split tool modules, and tested read-only review context tools.

## Current Scope

Implemented in this initial scaffold:

- `get_projects`
- `list_merge_requests`
- `get_merge_request`
- `get_merge_request_diffs`
- `get_merge_request_discussions`
- `prepare_review_context`
- `plan_review_comments`
- `create_merge_request_note`
- `create_merge_request_diff_note`
- `resolve_discussion`
- `submit_review_comments`
- Environment-driven configuration with fail-fast validation
- Consistent JSON MCP responses
- GitLab-aware error hints
- Unit tests for config, response helpers, registration, read-tool API mapping, diff truncation, discussion grouping, and review-context composition

Planned next:

- Changed-file content and file comparison tools
- Human-readable MR summary tool
- Full review submission smoke tests against a non-disposable MR

## Requirements

- Node.js 20 or newer
- A GitLab token with the least scopes required for your intended usage

For read-only usage, use a token that can read the target project, merge request metadata, diffs, discussions, approvals, and pipelines. Write tools require API access plus explicit write confirmation.

## Tool Notes

`get_merge_request_diffs` respects the configured `REVIEW_MAX_FILES` and `REVIEW_MAX_DIFF_BYTES` caps. When a response is truncated, the payload includes `truncated`, `reason`, and `next_action` fields.

`get_merge_request_discussions` groups notes into unresolved, resolved, general, and diff-position discussions so reviewers can avoid repeating existing feedback.

`prepare_review_context` composes MR metadata, approvals, latest pipeline state, diffs, and discussions into a compact JSON payload intended for AI review.

`plan_review_comments` accepts proposed findings and maps them to valid GitLab diff positions when possible. It does not post comments. If a finding cannot be mapped safely, it plans a general MR comment instead. Similar unresolved discussions are marked as duplicates.

`create_merge_request_note`, `create_merge_request_diff_note`, `resolve_discussion`, and `submit_review_comments` are write-capable tools. They require `confirm_write: true`; `dry_run` defaults to `REVIEW_DRY_RUN_DEFAULT`. Batch submission skips duplicate planned comments by default and reports per-comment results.

## Configuration

Required:

- `GITLAB_TOKEN`
- `GITLAB_HOST`

Optional:

- `GITLAB_PROJECT_ALLOWLIST`: comma-separated project IDs or namespace paths
- `GITLAB_MIN_ACCESS_LEVEL`: minimum GitLab access level for project discovery
- `GITLAB_PROJECT_SEARCH_TERM`: default project search filter
- `REVIEW_MAX_DIFF_BYTES`: default `250000`
- `REVIEW_MAX_FILES`: default `100`
- `REVIEW_DRY_RUN_DEFAULT`: default `true`
- `LOG_LEVEL`: `debug`, `info`, `warn`, or `error`

Copy `.env.example` for local reference, but do not commit real tokens.

## Development

```sh
npm install
npm run build
npm test
```

Run the server over stdio:

```sh
GITLAB_TOKEN=your_gitlab_token \
GITLAB_HOST=https://gitlab.com \
npm run dev
```

## MCP Client Example

```json
{
  "mcpServers": {
    "gitlab-buddy": {
      "command": "node",
      "args": ["/absolute/path/to/GitLabBuddy/dist/index.js"],
      "env": {
        "GITLAB_TOKEN": "your_gitlab_token",
        "GITLAB_HOST": "https://gitlab.com",
        "REVIEW_DRY_RUN_DEFAULT": "true"
      }
    }
  }
}
```

## Safety

- Tokens are read only from environment variables.
- Tokens are never logged or returned in tool responses.
- Read tools are safe by default.
- Write tools require `confirm_write: true`.
- Write tools support dry-run behavior where applicable.
