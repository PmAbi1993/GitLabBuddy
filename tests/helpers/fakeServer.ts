import type { z } from "zod";
import { z as zod } from "zod";
import type { ToolRegistrar } from "../../src/tools/types.js";

export interface RegisteredTool {
  name: string;
  description: string;
  inputSchema: z.ZodRawShape;
  handler: (input: Record<string, unknown>) => Promise<unknown> | unknown;
}

export class FakeServer implements ToolRegistrar {
  readonly tools: RegisteredTool[] = [];

  tool<Input extends z.ZodRawShape>(
    name: string,
    description: string,
    inputSchema: Input,
    handler: (input: z.objectOutputType<Input, z.ZodTypeAny>) => Promise<unknown> | unknown
  ): void {
    this.tools.push({
      name,
      description,
      inputSchema,
      handler: handler as RegisteredTool["handler"]
    });
  }

  getTool(name: string): RegisteredTool {
    const tool = this.tools.find((candidate) => candidate.name === name);
    if (!tool) {
      throw new Error(`Tool not registered: ${name}`);
    }

    return {
      ...tool,
      handler: (input: Record<string, unknown>) => {
        const parsed = zod.object(tool.inputSchema).parse(input);
        return tool.handler(parsed);
      }
    };
  }
}
