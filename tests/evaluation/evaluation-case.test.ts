import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import {
  EvaluationCaseSchema,
  loadEvaluationCase,
} from "../../src/evaluation/evaluation-case.js";

describe("loadEvaluationCase", () => {
  it("loads a short adjudication fixture", async () => {
    const fixture = await loadEvaluationCase(
      "eval/cases/unobstructed-action.json",
    );

    expect(fixture.id).toBe("unobstructed-action");
    expect(fixture.version).toBe(1);
    expect(fixture.rubric).toContain(
      "The drawer opens without a newly invented obstacle.",
    );
  });

  it("requires an authored fixture version", async () => {
    const fixture = JSON.parse(
      await readFile("eval/cases/unobstructed-action.json", "utf8"),
    ) as Record<string, unknown>;
    delete fixture.version;

    expect(() => EvaluationCaseSchema.parse(fixture)).toThrow();
  });
});
