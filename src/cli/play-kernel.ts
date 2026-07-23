import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { SqliteWorldLedger } from "../kernel/sqlite-world-ledger.js";
import type { ModelClient } from "../model/model-client.js";
import { OpenAIModelClient } from "../model/openai-model-client.js";
import {
  RefereeTurnError,
  RefereeTurnService,
} from "../referee/referee-turn-service.js";
import { loadWorldSeed } from "../worlds/load-world-seed.js";

const defaultWorldFile = "src/worlds/salt-archive.json";
const defaultLedgerPath = ".world-engine/kernel.sqlite";
const defaultKernelModel = "gpt-5.6-luna";

type KernelOutput = {
  write(chunk: string): unknown;
};

export type KernelPlayOptions = {
  input: NodeJS.ReadableStream;
  output: KernelOutput;
  ledgerPath: string;
  worldFile: string;
  env: NodeJS.ProcessEnv;
  model?: ModelClient | undefined;
};

export function resolveKernelModelEnv(
  env: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  return {
    ...env,
    WORLD_ENGINE_MODEL: env.WORLD_ENGINE_MODEL ?? defaultKernelModel,
  };
}

const writeSessionStart = (
  output: KernelOutput,
  session: {
    title: string;
    opening: string;
    worldId: string;
    branchId: string;
  },
): void => {
  output.write(`\n${session.title}\n\n`);
  output.write(`${session.opening}\n\n`);
  output.write(`World: ${session.worldId}\n`);
  output.write(`Branch: ${session.branchId}\n\n`);
};

const safeTurnError = (error: unknown): string => error instanceof RefereeTurnError
  ? error.message
  : "The turn could not be resolved.";

export async function runKernelPlay(options: KernelPlayOptions): Promise<void> {
  const seed = await loadWorldSeed(options.worldFile);
  const model = options.model
    ?? OpenAIModelClient.fromEnv(resolveKernelModelEnv(options.env));
  await mkdir(dirname(options.ledgerPath), { recursive: true });

  const ledger = new SqliteWorldLedger(options.ledgerPath);
  const created = ledger.createWorld({
    seedId: seed.id,
    seedVersion: seed.version,
    title: seed.title,
    rootBranchName: "main",
  });
  const service = new RefereeTurnService(model, ledger);
  const input = createInterface({ input: options.input, terminal: false });

  writeSessionStart(options.output, {
    title: seed.title,
    opening: seed.opening,
    worldId: created.world.id,
    branchId: created.rootBranch.id,
  });

  try {
    for await (const playerInput of input) {
      if (!playerInput.trim()) continue;

      try {
        const result = await service.play({
          seed,
          worldId: created.world.id,
          branchId: created.rootBranch.id,
          playerInput,
        });
        options.output.write(`\n${result.narration}\n\n`);
      } catch (error) {
        options.output.write(`\n${safeTurnError(error)}\n`);
        options.output.write(
          `Input was not committed: ${JSON.stringify(playerInput)}\n`,
        );
        options.output.write("Try again.\n\n");
      }
    }
  } finally {
    input.close();
    ledger.close();
  }
}

const parseKernelPlayArguments = (argv: string[]): {
  worldFile: string;
  ledgerPath: string;
} => {
  let worldFile = defaultWorldFile;
  let ledgerPath = defaultLedgerPath;

  for (let index = 0; index < argv.length; index += 2) {
    const argument = argv[index];
    const value = argv[index + 1];
    if ((argument !== "--world-file" && argument !== "--db") || !value) {
      throw new Error(`Expected --world-file PATH or --db PATH, received ${argument ?? ""}`);
    }
    if (argument === "--world-file") worldFile = value;
    if (argument === "--db") ledgerPath = value;
  }

  return { worldFile, ledgerPath };
};

if (
  process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = parseKernelPlayArguments(process.argv.slice(2));
  await runKernelPlay({
    input: stdin,
    output: stdout,
    ledgerPath: args.ledgerPath,
    worldFile: args.worldFile,
    env: process.env,
  });
}
