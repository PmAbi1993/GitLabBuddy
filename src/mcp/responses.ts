export interface ToolError {
  message: string;
  hint?: string;
  code?: string;
}

export type ToolResult<T> = { ok: true; data: T } | { ok: false; error: ToolError };

export interface McpTextResponse {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean | undefined;
}

export function jsonResponse<T>(payload: ToolResult<T>): McpTextResponse {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError: payload.ok ? undefined : true
  };
}

export function ok<T>(data: T): McpTextResponse {
  return jsonResponse({ ok: true, data });
}

export function fail(error: ToolError): McpTextResponse {
  return jsonResponse({ ok: false, error });
}

export function textResponse(text: string): McpTextResponse {
  return {
    content: [{ type: "text", text }]
  };
}
