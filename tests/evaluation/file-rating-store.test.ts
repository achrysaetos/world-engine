import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileRatingStore } from "../../src/evaluation/file-rating-store.js";
import type { HumanRating } from "../../src/evaluation/human-rating.js";

export const rating: HumanRating = {
  schemaVersion: 1,
  id: "rating-1",
  targetId: "run-1",
  targetType: "run",
  engine: "baseline",
  ratedAt: "2026-07-23T04:00:00.000Z",
  scores: {
    coherence: 4,
    agency: 3,
    implicitWorldbuilding: 4,
    surprise: 4,
    characterContinuity: 3,
    worldPersistence: 2,
    delayedCallbacks: 2,
    fairness: 4,
    desireToContinue: 4,
  },
  notes: "Useful baseline.",
};

describe("FileRatingStore", () => {
  it("saves and lists validated ratings", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ratings-"));
    const store = new FileRatingStore(directory);

    await store.save(rating);

    expect(await store.list()).toEqual([rating]);
  });

  it("rejects unsafe rating identifiers", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ratings-"));
    const store = new FileRatingStore(directory);

    await expect(store.save({ ...rating, id: "../rating" })).rejects.toThrow(
      "Invalid rating id",
    );
  });

  it("does not overwrite an existing rating", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ratings-"));
    const store = new FileRatingStore(directory);

    await store.save(rating);

    await expect(store.save(rating)).rejects.toThrow("already exists");
    expect(await store.list()).toEqual([rating]);
  });

  it("rejects stored files that do not match the rating schema", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ratings-"));
    const store = new FileRatingStore(directory);
    await writeFile(
      join(directory, "invalid.json"),
      JSON.stringify({ ...rating, scores: { ...rating.scores, agency: 0 } }),
    );

    await expect(store.list()).rejects.toThrow();
  });
});
