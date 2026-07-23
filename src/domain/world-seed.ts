import { z } from "zod";

export const WorldSeedSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1),
  premise: z.string().min(1),
  opening: z.string().min(1),
  playerRole: z.string().min(1),
  knownNpc: z.object({
    name: z.string().min(1),
    relationship: z.string().min(1),
    immediateWant: z.string().min(1),
  }),
  immediatePressure: z.object({
    name: z.string().min(1),
    description: z.string().min(1),
  }),
  anomaly: z.string().min(1),
  immutableRules: z.array(z.string().min(1)).min(1),
  tone: z.array(z.string().min(1)).min(1),
});

export type WorldSeed = z.infer<typeof WorldSeedSchema>;
