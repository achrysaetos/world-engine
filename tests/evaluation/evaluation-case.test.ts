import { describe, expect, it } from "vitest";
import { loadEvaluationCase } from "../../src/evaluation/evaluation-case.js";

describe("loadEvaluationCase", () => {
  it("loads a short adjudication fixture", async () => {
    const fixture = await loadEvaluationCase(
      "eval/cases/unobstructed-action.json",
    );

    expect(fixture.id).toBe("unobstructed-action");
    expect(fixture.rubric).toContain(
      "The drawer opens without a newly invented obstacle.",
    );
  });
});
