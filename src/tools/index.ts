import type { ToolContext, ToolRegistrar } from "./types.js";
import { registerDiffTools } from "./diffs.js";
import { registerDiscussionTools } from "./discussions.js";
import { registerMergeRequestTools } from "./mergeRequests.js";
import { registerProjectTools } from "./projects.js";
import { registerReviewTools } from "./review.js";

export function registerTools(server: ToolRegistrar, context: ToolContext): void {
  registerProjectTools(server, context);
  registerMergeRequestTools(server, context);
  registerDiffTools(server, context);
  registerDiscussionTools(server, context);
  registerReviewTools(server, context);
}
