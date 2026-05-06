import type { ToolContext, ToolRegistrar } from "./types.js";
import { registerMergeRequestTools } from "./mergeRequests.js";
import { registerProjectTools } from "./projects.js";

export function registerTools(server: ToolRegistrar, context: ToolContext): void {
  registerProjectTools(server, context);
  registerMergeRequestTools(server, context);
}
