import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { FileRatingStore } from "../evaluation/file-rating-store.js";
import type { HumanRating } from "../evaluation/human-rating.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const targetId = stringArg(args, "target");
const targetType = stringArg(args, "type");
if (!targetId) {
  throw new Error("--target is required");
}
if (targetType !== "run" && targetType !== "case-result") {
  throw new Error("--type must be run or case-result");
}

const prompts: Array<[keyof HumanRating["scores"], string]> = [
  ["coherence", "Coherence"],
  ["agency", "Agency"],
  ["implicitWorldbuilding", "Implicit worldbuilding"],
  ["surprise", "Surprise"],
  ["characterContinuity", "Character continuity"],
  ["worldPersistence", "World persistence"],
  ["delayedCallbacks", "Delayed callbacks"],
  ["fairness", "Fairness"],
  ["desireToContinue", "Desire to continue"],
];

const input = createInterface({ input: stdin, output: stdout });
try {
  const scores = {} as HumanRating["scores"];
  for (const [key, label] of prompts) {
    const value = Number(await input.question(`${label} (1-5): `));
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new Error(`${label} must be an integer from 1 to 5`);
    }
    scores[key] = value;
  }
  const notes = await input.question("Notes: ");
  const rating: HumanRating = {
    schemaVersion: 1,
    id: randomUUID(),
    targetId,
    targetType,
    engine: "baseline",
    ratedAt: new Date().toISOString(),
    scores,
    notes,
  };
  await new FileRatingStore(".world-engine/ratings").save(rating);
  console.log(`Saved rating ${rating.id}.`);
} finally {
  input.close();
}
