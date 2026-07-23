import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { BaselineService } from "../baseline/baseline-service.js";
import { FileRunStore } from "../baseline/file-run-store.js";
import { OpenAIModelClient } from "../model/openai-model-client.js";
import { loadWorldSeed } from "../worlds/load-world-seed.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const worldPath = stringArg(args, "world") ?? "src/worlds/salt-archive.json";
const seed = await loadWorldSeed(worldPath);
const store = new FileRunStore(".world-engine/runs");
const service = new BaselineService(OpenAIModelClient.fromEnv(), store);
const resumeId = stringArg(args, "resume");
let run = resumeId
  ? await service.resume(resumeId, seed)
  : await service.start(seed);

console.log(`\n${run.worldTitle}\n`);
console.log(run.opening);
for (const turn of run.turns) {
  console.log(`\n> ${turn.playerInput}\n`);
  console.log(turn.narration);
}
console.log(`\nRun: ${run.id}`);
console.log("Enter :quit to stop.\n");

const input = createInterface({ input: stdin, output: stdout });
try {
  while (true) {
    const playerInput = (await input.question("> ")).trim();
    if (playerInput === ":quit") {
      break;
    }
    if (!playerInput) {
      continue;
    }

    run = await service.play(run.id, seed, playerInput);
    console.log(`\n${run.turns.at(-1)?.narration ?? ""}\n`);
  }
} finally {
  input.close();
}
