import { BaselineService } from "../baseline/baseline-service.js";
import { FileRunStore } from "../baseline/file-run-store.js";
import { ModelPlayerPolicy } from "../evaluation/model-player-policy.js";
import { runLongEvaluation } from "../evaluation/run-long-evaluation.js";
import { OpenAIModelClient } from "../model/openai-model-client.js";
import { loadWorldSeed } from "../worlds/load-world-seed.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const turns = Number(stringArg(args, "turns"));
const objective = stringArg(args, "objective");
if (![20, 50, 150].includes(turns)) {
  throw new Error("--turns must be 20, 50, or 150");
}
if (!objective) {
  throw new Error("--objective is required");
}

const seed = await loadWorldSeed(
  stringArg(args, "world") ?? "src/worlds/salt-archive.json",
);
const client = OpenAIModelClient.fromEnv();
const store = new FileRunStore(".world-engine/runs");
const resumeRunId = stringArg(args, "resume");
const result = await runLongEvaluation({
  service: new BaselineService(client, store),
  policy: new ModelPlayerPolicy(client),
  seed,
  turns,
  objective,
  ...(resumeRunId ? { resumeRunId } : {}),
});

console.log(`Completed run ${result.id} with ${result.turns.length} turns.`);
