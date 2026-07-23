import type { HumanRating } from "./human-rating.js";

const labels: Record<keyof HumanRating["scores"], string> = {
  coherence: "Coherence",
  agency: "Agency",
  implicitWorldbuilding: "Implicit worldbuilding",
  surprise: "Surprise",
  characterContinuity: "Character continuity",
  worldPersistence: "World persistence",
  delayedCallbacks: "Delayed callbacks",
  fairness: "Fairness",
  desireToContinue: "Desire to continue",
};

export function buildEvaluationReport(ratings: HumanRating[]): string {
  if (ratings.length === 0) {
    throw new Error("At least one rating is required");
  }

  const rows = Object.entries(labels).map(([key, label]) => {
    const metric = key as keyof HumanRating["scores"];
    const average =
      ratings.reduce((sum, rating) => sum + rating.scores[metric], 0) /
      ratings.length;
    return `| ${label} | ${average.toFixed(2)} |`;
  });

  return [
    "# Baseline Evaluation Report",
    "",
    `Ratings: ${ratings.length}`,
    "",
    "| Metric | Mean (1–5) |",
    "|---|---:|",
    ...rows,
    "",
    "## Notes",
    "",
    ...ratings.map(
      (rating) =>
        `- **${rating.targetId}:** ${rating.notes || "No notes provided."}`,
    ),
    "",
  ].join("\n");
}
