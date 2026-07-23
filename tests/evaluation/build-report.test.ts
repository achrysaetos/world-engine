import { describe, expect, it } from "vitest";
import { buildEvaluationReport } from "../../src/evaluation/build-report.js";
import type { HumanRating } from "../../src/evaluation/human-rating.js";

const rating: HumanRating = {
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

describe("buildEvaluationReport", () => {
  it("reports sample count, all metric averages, and notes", () => {
    const report = buildEvaluationReport([
      rating,
      {
        ...rating,
        id: "rating-2",
        targetId: "run-2",
        scores: { ...rating.scores, coherence: 2, fairness: 2 },
        notes: "Second observation.",
      },
    ]);

    expect(report).toContain("# Baseline Evaluation Report");
    expect(report).toContain("Ratings: 2");
    expect(report).toContain("| Coherence | 3.00 |");
    expect(report).toContain("| Fairness | 3.00 |");
    expect(report).toContain("| Implicit worldbuilding | 4.00 |");
    expect(report).toContain("**run-1:** Useful baseline.");
    expect(report).toContain("**run-2:** Second observation.");
  });

  it("rejects empty input", () => {
    expect(() => buildEvaluationReport([])).toThrow(
      "At least one rating is required",
    );
  });
});
