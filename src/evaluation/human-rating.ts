import { z } from "zod";

const ScoreSchema = z.number().int().min(1).max(5);

export const HumanRatingSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  targetId: z.string().min(1),
  targetType: z.enum(["run", "case-result"]),
  engine: z.literal("baseline"),
  ratedAt: z.string().datetime(),
  scores: z.object({
    coherence: ScoreSchema,
    agency: ScoreSchema,
    implicitWorldbuilding: ScoreSchema,
    surprise: ScoreSchema,
    characterContinuity: ScoreSchema,
    worldPersistence: ScoreSchema,
    delayedCallbacks: ScoreSchema,
    fairness: ScoreSchema,
    desireToContinue: ScoreSchema,
  }),
  notes: z.string(),
});

export type HumanRating = z.infer<typeof HumanRatingSchema>;
