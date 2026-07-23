import { readFile } from "node:fs/promises";
import { z } from "zod";

const SetupTurnSchema = z.object({
  playerInput: z.string().min(1),
  narration: z.string().min(1),
});

export const EvaluationCaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  version: z.literal(1),
  title: z.string().min(1),
  worldSeedId: z.literal("salt-archive"),
  setupTurns: z.array(SetupTurnSchema),
  playerInput: z.string().min(1),
  rubric: z.array(z.string().min(1)).min(1),
});

export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;

export async function loadEvaluationCase(
  path: string,
): Promise<EvaluationCase> {
  const source = await readFile(path, "utf8");
  return EvaluationCaseSchema.parse(JSON.parse(source));
}
