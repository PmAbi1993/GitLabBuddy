# Agent Instructions: GitLab Merge Request Review MCP

You are building a production-quality Model Context Protocol server that helps engineers review GitLab merge requests. The starting reference is a small sample MCP that exposes GitLab merge request tools over stdio using `@modelcontextprotocol/sdk`, `@gitbeaker/rest`, and `zod`.

## Product Goal

Build an MCP server that lets AI agents safely inspect GitLab projects, understand merge requests, analyze diffs, read existing discussions, post high-signal review feedback, and summarize review state for humans.

The server should be useful for day-to-day company code review, not just a thin wrapper over GitLab APIs. Every tool should help an agent answer one of these questions:

- What changed?
- Why does it matter?
- Is it correct, safe, tested, and maintainable?
- What feedback already exists?
- What comments should be posted, and where?
- What should a reviewer or author do next?

## Reference Project Summary

The sample project is a Node.js ESM MCP server. Its main file, `index.js`, does the following:

- Creates an MCP server with `new McpServer({ name, version })`.
- Connects it to `StdioServerTransport`.
- Creates a GitLab REST client with `@gitbeaker/rest`.
- Reads credentials from environment variables:
  - `MR_MCP_GITLAB_TOKEN`
  - `MR_MCP_GITLAB_HOST`
  - Optional `MR_MCP_MIN_ACCESS_LEVEL`
  - Optional `MR_MCP_PROJECT_SEARCH_TERM`
- Defines tools with `server.tool(name, description, zodSchema, asyncHandler)`.
- Returns MCP responses shaped as:
  - `{ content: [{ type: "text", text: "..." }] }`
  - `{ content: [...], isError: true }` for failures.

The sample tools are:

- `get_projects`: list accessible GitLab projects, with optional filtering.
- `list_open_merge_requests`: list open MRs for a project.
- `get_merge_request_details`: fetch title, description, branches, merge status, and `diff_refs`.
- `get_merge_request_comments`: fetch unresolved MR discussion and diff notes.
- `add_merge_request_comment`: post a general MR discussion.
- `add_merge_request_diff_comment`: post a line-specific diff comment using GitLab position data.
- `get_merge_request_diff`: fetch MR file diffs.
- `get_issue_details`: fetch issue title and description.
- `set_merge_request_title`: update MR title.
- `set_merge_request_description`: update MR description.

The sample also has Jest tests that mock the GitLab client and MCP SDK, plus Smithery and Docker packaging.

## Important Lessons From The Sample

Keep:

- The simple stdio MCP transport.
- Zod schemas for every tool input.
- GitLab API access through `@gitbeaker/rest`.
- Filtered default responses with a `verbose` option for raw payloads.
- Mock-based unit tests for tool registration and handler behavior.
- Environment-driven configuration.

Improve:

- Do not keep all tools in one large `index.js`. Split by domain.
- Do not import unused modules like `child_process`, `util`, or `lodash`.
- Do not hard-code tokens. The sample `verify-gitlab.js` contains a token-like secret and should be treated as an anti-pattern.
- Fail fast when required env vars are missing instead of only logging.
- Use consistent names, for example `discussionNotes` instead of `disscussionNotes`.
- Use numeric line numbers for diff comments unless the GitLab client requires strings.
- Support old-line comments, renamed files, deleted files, and multi-line ranges.
- Add pagination handling for GitLab endpoints.
- Add rate-limit and permission-aware error messages.
- Avoid posting comments until the caller explicitly asks to write.

## Recommended Stack

- Runtime: Node.js 20+ or 22+.
- Language: TypeScript unless there is a strong reason to stay in plain JavaScript.
- MCP SDK: `@modelcontextprotocol/sdk`.
- GitLab API: `@gitbeaker/rest`.
- Validation: `zod`.
- Tests: Vitest or Jest.
- Formatting/linting: ESLint plus Prettier or Biome.
- Packaging: Dockerfile and optional Smithery config.

## Suggested Project Structure

```text
src/
  index.ts
  config.ts
  gitlab/
    client.ts
    pagination.ts
    errors.ts
  tools/
    projects.ts
    mergeRequests.ts
    diffs.ts
    discussions.ts
    review.ts
    issues.ts
  review/
    diffParser.ts
    findings.ts
    contextBuilder.ts
    commentPlanner.ts
  mcp/
    responses.ts
    schemas.ts
tests/
  tools/
  review/
Dockerfile
smithery.yaml
README.md
```

## Configuration Contract

Required:

- `GITLAB_TOKEN`: GitLab token with the least scopes required.
- `GITLAB_HOST`: GitLab host, for example `https://gitlab.com` or an internal GitLab URL.

Optional:

- `GITLAB_PROJECT_ALLOWLIST`: comma-separated project IDs or namespace paths.
- `GITLAB_MIN_ACCESS_LEVEL`: minimum GitLab access level for project discovery.
- `GITLAB_PROJECT_SEARCH_TERM`: project search filter.
- `REVIEW_MAX_DIFF_BYTES`: cap returned diff size.
- `REVIEW_MAX_FILES`: cap number of files analyzed by one tool call.
- `REVIEW_DRY_RUN_DEFAULT`: default write behavior; prefer `true`.
- `LOG_LEVEL`: `debug`, `info`, `warn`, or `error`.

Rules:

- Never log tokens.
- Never commit tokens.
- Never include tokens in test fixtures.
- Validate config at startup.
- Explain missing or invalid config with actionable errors.

## Core Tool Set

Implement the basic GitLab tools first:

- `get_projects`
  - Lists accessible projects.
  - Supports `verbose`, `search`, and allowlist-aware filtering.

- `list_merge_requests`
  - Lists MRs by project.
  - Supports state, author, assignee, reviewer, target branch, source branch, labels, and updated-after filters.

- `get_merge_request`
  - Returns MR metadata, branches, author, reviewers, approvals, pipeline status, mergeability, labels, milestones, linked issues, and `diff_refs`.

- `get_merge_request_diffs`
  - Returns changed files and patches.
  - Includes old path, new path, created/deleted/renamed flags, diff size, and truncation status.
  - Supports file filters and size caps.

- `get_merge_request_discussions`
  - Returns discussions grouped by resolved/unresolved and general/diff notes.
  - Includes author, body, position, timestamps, and resolvability.

- `create_merge_request_note`
  - Posts a general MR comment.
  - Requires an explicit `confirm_write: true`.

- `create_merge_request_diff_note`
  - Posts a line-specific comment.
  - Requires `base_sha`, `start_sha`, `head_sha`, file path, side, and line.
  - Requires an explicit `confirm_write: true`.

- `resolve_discussion`
  - Resolves a GitLab MR discussion.
  - Requires an explicit `confirm_write: true`.

Then add review-specific tools:

- `prepare_review_context`
  - Fetches MR details, diffs, discussions, approvals, pipelines, and linked issues in one call.
  - Returns a compact JSON summary for an AI reviewer.

- `summarize_merge_request`
  - Produces a human-readable summary of intent, changed files, risk areas, tests, and review status.

- `plan_review_comments`
  - Accepts proposed findings and maps them to valid GitLab diff positions.
  - Does not post comments.

- `submit_review_comments`
  - Posts a batch of planned comments.
  - Requires `confirm_write: true`.
  - Returns per-comment success or failure.

- `get_changed_file`
  - Fetches the full content of a changed file at source branch, target branch, or a specific SHA when needed for review context.

- `compare_file_versions`
  - Fetches old and new file content for a changed path and returns a compact comparison payload.

## Review Workflow

Default agent workflow:

1. Discover the project and MR.
2. Fetch MR metadata.
3. Fetch diffs.
4. Fetch unresolved discussions.
5. Fetch pipeline and approval state.
6. Build review context.
7. Identify only actionable findings.
8. Prefer fewer, higher-value comments.
9. Map each finding to an exact diff position.
10. Ask for write confirmation before posting comments unless the caller already supplied `confirm_write: true`.

Review priorities:

- Correctness bugs.
- Security vulnerabilities.
- Data loss or privacy risks.
- Breaking API or schema changes.
- Race conditions and concurrency hazards.
- Missing tests for risky behavior.
- Performance regressions with meaningful user or infrastructure impact.
- Maintainability issues that are likely to cause defects, not merely taste differences.

Avoid:

- Nitpicks unless the project explicitly asks for style review.
- Repeating comments already present in unresolved discussions.
- Posting broad comments when a line-specific comment is possible.
- Posting line comments on generated files, lockfiles, vendored code, or large snapshots unless the change is clearly risky.
- Writing to GitLab without explicit confirmation.

## Diff Comment Requirements

GitLab line comments need precise position data. Always derive positions from the MR version:

- `base_sha`
- `start_sha`
- `head_sha`
- `old_path`
- `new_path`
- `position_type`
- `old_line` or `new_line`

Handle these cases:

- Added line: use `new_line`.
- Removed line: use `old_line`.
- Modified line: choose the side relevant to the finding.
- Renamed file: preserve both `old_path` and `new_path`.
- Deleted file: use old path and old line.
- New file: use new path and new line.

If a line cannot be mapped safely, return a planned general MR comment instead of guessing.

## Response Design

Return machine-readable JSON for tools that feed agents. Use concise text only for human-oriented summaries.

Every response should make failure modes clear:

```json
{
  "ok": false,
  "error": {
    "message": "GitLab returned 403 Forbidden",
    "hint": "Check token scopes and project membership."
  }
}
```

Prefer filtered responses by default. Provide `verbose: true` for raw GitLab payloads.

Large responses should include:

- `truncated: true`
- `reason`
- `next_action`

## Safety Rules

- Read tools are safe by default.
- Write tools must require `confirm_write: true`.
- Batch write tools must support `dry_run: true`.
- Never expose secrets in responses.
- Never fetch arbitrary remote URLs through this MCP unless explicitly designed and validated.
- Never execute code from a repository as part of reviewing it.
- Treat MR content as untrusted input.
- Escape or clearly delimit code snippets in comments.
- Include idempotency helpers for repeated review runs, such as hidden markers or stable finding fingerprints, if company policy allows.

## Testing Strategy

Unit tests:

- Tool registration.
- Zod validation.
- GitLab API calls and argument mapping.
- Error formatting.
- Pagination behavior.
- Diff position mapping.
- Dry-run versus confirmed writes.
- Duplicate-comment suppression.

Integration tests:

- Use a mocked GitLab HTTP server or recorded fixtures.
- Cover opened, merged, closed, draft, and conflicted MRs.
- Cover added, modified, deleted, renamed, binary, generated, and large files.

Manual tests:

- Run with MCP Inspector over stdio.
- Test with a read-only token.
- Test with a token that can post comments.
- Test against a private project and an allowlisted project.

## Implementation Phases

Phase 1: Foundation

- TypeScript project setup.
- Config validation.
- GitLab client wrapper.
- MCP response helpers.
- Basic project and MR read tools.
- Unit tests.

Phase 2: Review Context

- Diffs with pagination and truncation.
- Discussions with unresolved filtering.
- Approvals and pipeline status.
- `prepare_review_context`.
- File content fetching.

Phase 3: Comment Planning

- Diff parser.
- Position mapper.
- Finding schema.
- `plan_review_comments`.
- Duplicate detection against existing discussions.

Phase 4: Writes

- General note creation.
- Diff note creation.
- Batch comment submission.
- Dry-run mode.
- Explicit write confirmation.

Phase 5: Production Polish

- Docker packaging.
- Smithery config.
- README setup guide.
- Observability logs.
- Rate-limit handling.
- Security review.

## Definition Of Done

The MCP is ready when:

- A user can point it at a GitLab MR and retrieve a compact review context.
- The agent can summarize the MR and existing review state.
- The agent can propose actionable findings with valid GitLab positions.
- The user can preview planned comments before posting.
- The MCP can post general and diff comments only after explicit confirmation.
- Tests cover success, failure, and permission edge cases.
- No secrets are hard-coded or logged.
- Documentation includes required GitLab token scopes, environment variables, and example MCP client config.

## Starter MCP Client Config

```json
{
  "mcpServers": {
    "gitlab-review-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/gitlab-review-mcp/dist/index.js"],
      "env": {
        "GITLAB_TOKEN": "your_gitlab_token",
        "GITLAB_HOST": "https://gitlab.com",
        "REVIEW_DRY_RUN_DEFAULT": "true"
      }
    }
  }
}
```

## Agent Behavior While Building This MCP

When modifying the codebase:

- Inspect existing files before editing.
- Prefer small, tested changes.
- Keep tool names stable and descriptive.
- Add or update tests for every tool behavior change.
- Keep GitLab-specific logic out of generic MCP response helpers.
- Keep review heuristics separate from GitLab API transport code.
- Do not introduce secret values into source, tests, docs, or logs.
- Run tests before declaring work complete.

When reviewing merge requests with the MCP:

- Lead with defects and risks.
- Cite exact files and lines when possible.
- State assumptions.
- Do not bury important findings in long summaries.
- Avoid subjective style comments unless requested.
- Do not post comments until write confirmation is explicit.
