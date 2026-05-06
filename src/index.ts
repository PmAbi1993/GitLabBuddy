#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./config.js";
import { createGitLabClient } from "./gitlab/client.js";
import { registerTools } from "./tools/index.js";
import type { GitLabApi } from "./tools/types.js";

export async function main(): Promise<void> {
  const config = loadConfig();
  const gitlab = createGitLabClient(config) as unknown as GitLabApi;
  const server = new McpServer({
    name: "gitlab-buddy",
    version: "0.1.0"
  });

  registerTools(server, { config, gitlab });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exit(1);
  });
}
