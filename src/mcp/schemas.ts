import { z } from "zod";

export const projectIdSchema = z.union([z.string().min(1), z.number().int().positive()]);

export const verboseSchema = z.object({
  verbose: z.boolean().optional().default(false)
});

export const confirmWriteSchema = z.object({
  confirm_write: z.literal(true)
});

export type ProjectId = z.infer<typeof projectIdSchema>;
