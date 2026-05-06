import type { GitLabDiscussion, GitLabDiscussionNote } from "../tools/types.js";
import { redactSecrets } from "./redaction.js";

export interface DiscussionGroups {
  unresolved: ShapedDiscussion[];
  resolved: ShapedDiscussion[];
  general: ShapedDiscussion[];
  diff: ShapedDiscussion[];
  counts: {
    discussions: number;
    notes: number;
    unresolved: number;
    resolved: number;
    general: number;
    diff: number;
  };
}

export interface ShapedDiscussion {
  id: string;
  individual_note: boolean;
  resolved: boolean;
  resolvable: boolean;
  kind: "general" | "diff";
  notes: ShapedDiscussionNote[];
}

export interface ShapedDiscussionNote {
  id: number;
  body: string;
  author?: {
    id?: number;
    username?: string;
    name?: string;
    web_url?: string;
  } | undefined;
  created_at?: string | undefined;
  updated_at?: string | undefined;
  resolvable: boolean;
  resolved: boolean;
  system: boolean;
  position?: GitLabDiscussionNote["position"] | undefined;
}

export function groupDiscussions(discussions: GitLabDiscussion[]): DiscussionGroups {
  const shaped = discussions.map(toShapedDiscussion);

  const unresolved = shaped.filter((discussion) => discussion.resolvable && !discussion.resolved);
  const resolved = shaped.filter((discussion) => discussion.resolvable && discussion.resolved);
  const general = shaped.filter((discussion) => discussion.kind === "general");
  const diff = shaped.filter((discussion) => discussion.kind === "diff");
  const noteCount = shaped.reduce((count, discussion) => count + discussion.notes.length, 0);

  return {
    unresolved,
    resolved,
    general,
    diff,
    counts: {
      discussions: shaped.length,
      notes: noteCount,
      unresolved: unresolved.length,
      resolved: resolved.length,
      general: general.length,
      diff: diff.length
    }
  };
}

function toShapedDiscussion(discussion: GitLabDiscussion): ShapedDiscussion {
  const notes = discussion.notes.map(toShapedNote);
  const resolvable = notes.some((note) => note.resolvable);
  const resolved = resolvable && notes.every((note) => !note.resolvable || note.resolved);
  const kind = notes.some((note) => note.position) ? "diff" : "general";

  return {
    id: discussion.id,
    individual_note: discussion.individual_note ?? false,
    resolved,
    resolvable,
    kind,
    notes
  };
}

function toShapedNote(note: GitLabDiscussionNote): ShapedDiscussionNote {
  return {
    id: note.id,
    body: redactSecrets(note.body),
    author: note.author,
    created_at: note.created_at,
    updated_at: note.updated_at,
    resolvable: note.resolvable ?? false,
    resolved: note.resolved ?? false,
    system: note.system ?? false,
    position: note.position ?? undefined
  };
}
