import { describe, expect, it } from "vitest";
import { HumanRatingSchema } from "../../src/evaluation/human-rating.js";

describe("HumanRatingSchema", () => {
  it("accepts complete one-to-five ratings", () => {
    expect(
      HumanRatingSchema.parse({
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
        notes: "Strong scene-level play; weak long memory.",
      }),
    ).toBeTruthy();
  });

  it("rejects scores outside one to five", () => {
    expect(() =>
      HumanRatingSchema.parse({
        schemaVersion: 1,
        id: "rating-1",
        targetId: "run-1",
        targetType: "run",
        engine: "baseline",
        ratedAt: "2026-07-23T04:00:00.000Z",
        scores: {
          coherence: 6,
          agency: 3,
          implicitWorldbuilding: 3,
          surprise: 3,
          characterContinuity: 3,
          worldPersistence: 3,
          delayedCallbacks: 3,
          fairness: 3,
          desireToContinue: 3,
        },
        notes: "",
      }),
    ).toThrow();
  });
});
