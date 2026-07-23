import { loadEvaluationCase } from "../evaluation/evaluation-case.js";
import { FileEvaluationStore } from "../evaluation/file-evaluation-store.js";
import { runEvaluationCase } from "../evaluation/run-evaluation-case.js";
import { OpenAIModelClient } from "../model/openai-model-client.js";
import { loadWorldSeed } from "../worlds/load-world-seed.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const casePath = stringArg(args, "case");
if (!casePath) {
  throw new Error("--case path is required");
}

const seed = await loadWorldSeed(
  stringArg(args, "world") ?? "src/worlds/salt-archive.json",
);
const fixture = await loadEvaluationCase(casePath);
const result = await runEvaluationCase(
  OpenAIModelClient.fromEnv(),
  seed,
  fixture,
);
await new FileEvaluationStore(".world-engine/evaluations").save(result);

console.log(JSON.stringify(result, null, 2));
