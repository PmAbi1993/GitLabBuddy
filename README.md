# GitLab Buddy

GitLab Buddy is a Model Context Protocol server for safe, review-oriented GitLab merge request workflows. The first scaffold focuses on a production-shaped foundation: TypeScript, config validation, GitLab REST access, split tool modules, and tested read tools.

## Current Scope

Implemented in this initial scaffold:

- `get_projects`
- `list_merge_requests`
- `get_merge_request`
- Environment-driven configuration with fail-fast validation
- Consistent JSON MCP responses
- GitLab-aware error hints
- Unit tests for config, response helpers, registration, and read-tool API mapping

Planned next:

- Diff retrieval and truncation handling
- Discussion grouping
- Review context preparation
- Comment planning
- Confirmed write tools

## Requirements

- Node.js 20 or newer
- A GitLab token with the least scopes required for your intended usage

For Phase 1 read-only usage, use a token that can read the target project and merge request metadata. Future comment-posting tools will require API access and explicit write confirmation.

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
- Write tools are intentionally not part of this first scaffold.
- Future write tools must require `confirm_write: true` and support dry-run behavior where applicable.
