import { describe, expect, it } from "vitest";
import { fail, ok } from "../../src/mcp/responses.js";

describe("MCP response helpers", () => {
  it("wraps successful JSON payloads as MCP text", () => {
    const response = ok({ value: 1 });

    expect(response.isError).toBeUndefined();
    expect(JSON.parse(response.content[0]?.text ?? "")).toEqual({
      ok: true,
      data: { value: 1 }
    });
  });

  it("marks failures as MCP errors", () => {
    const response = fail({ message: "Nope", hint: "Try again." });

    expect(response.isError).toBe(true);
    expect(JSON.parse(response.content[0]?.text ?? "")).toEqual({
      ok: false,
      error: { message: "Nope", hint: "Try again." }
    });
  });
});
