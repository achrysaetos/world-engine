import { Readable } from "node:stream";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveKernelModelEnv,
  runKernelPlay,
} from "../../src/cli/play-kernel.js";
import type {
  ModelClient,
  ModelRequest,
  ModelResponse,
} from "../../src/model/model-client.js";
import type { RefereeTurnProposal } from "../../src/referee/types.js";

const worldFile = "src/worlds/salt-archive.json";

const firstTurnProposal = (playerInput: string): RefereeTurnProposal => ({
  interpretation: {
    attemptedAction: playerInput,
    explicitAssertions: [],
    impliedLocalFacts: [],
    characterMemoryClaims: [],
    referencedEntityIds: [],
    playerCharacterEntity: { source: "draft", key: "player" },
    materialAmbiguity: null,
    requestedScope: "self",
  },
  implications: [],
  mutations: {
    entities: [{
      key: "player",
      lineage: { source: "new" },
      type: "character",
      role: "player_character",
      canonicalName: "The returning custodian",
      aliases: [],
      status: "materialized",
      description: "A former junior custodian of the Salt Archive.",
      introducedByEventKey: "arrival",
      validUntilEventKey: null,
    }],
    claims: [],
    obligations: [],
    events: [{
      key: "arrival",
      summary: "The returning custodian enters the archive.",
      participantEntities: [{ source: "draft", key: "player" }],
      locationEntity: null,
    }],
    eventLinks: [],
    claimTransitions: [],
    obligationTransitions: [],
  },
  outcome: {
    attemptedAction: playerInput,
    resolution: "succeeds",
    enablingClaims: [],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "arrival" }],
    justification: "No established obstacle prevents the action.",
  },
  narrationBinding: {
    resolution: "succeeds",
    resultingEventKeys: ["arrival"],
  },
  narration: "You step into the rain-dark archive.",
});

class QueueModel implements ModelClient {
  readonly requests: ModelRequest[] = [];

  constructor(private readonly responses: Array<string | Error>) {}

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    const response = this.responses.shift();
    if (response instanceof Error) throw response;
    if (response === undefined) throw new Error("No scripted response remains");
    return {
      text: response,
      metadata: { provider: "scripted", model: "test", latencyMs: 0 },
    };
  }
}

const databasePath = () => join(
  mkdtempSync(join(tmpdir(), "play-kernel-cli-")),
  "nested",
  "kernel.sqlite",
);

const captureOutput = () => {
  let output = "";
  return {
    output: { write: (chunk: string) => (output += chunk, true) },
    text: () => output,
  };
};

const run = async (
  lines: string[],
  model: ModelClient,
  ledgerPath = databasePath(),
) => {
  const capture = captureOutput();
  await runKernelPlay({
    input: Readable.from(lines),
    output: capture.output,
    model,
    ledgerPath,
    worldFile,
    env: { OPENAI_API_KEY: "test" },
  });
  return { ...capture, ledgerPath };
};

const tableCount = (path: string, table: string): number => {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    const row = database.prepare(`SELECT COUNT(*) AS count FROM ${table}`)
      .get() as { count: number };
    return row.count;
  } finally {
    database.close();
  }
};

describe("runKernelPlay", () => {
  it("creates a world and root branch, then prints committed narration", async () => {
    const playerInput = "I enter the archive.";
    const result = await run(
      [`${playerInput}\n`],
      new QueueModel([JSON.stringify(firstTurnProposal(playerInput))]),
    );

    expect(result.text()).toContain("The Salt Archive");
    expect(result.text()).toContain("Rain needles the customs-house windows");
    expect(result.text()).toMatch(/World: .+/);
    expect(result.text()).toMatch(/Branch: .+/);
    expect(result.text()).toContain("You step into the rain-dark archive.");
    expect(tableCount(result.ledgerPath, "worlds")).toBe(1);
    expect(tableCount(result.ledgerPath, "branches")).toBe(1);
    expect(tableCount(result.ledgerPath, "turns")).toBe(1);
  });

  it("starts a fresh world and root branch for every invocation", async () => {
    const path = databasePath();
    await run([], new QueueModel([]), path);
    await run([], new QueueModel([]), path);

    expect(tableCount(path, "worlds")).toBe(2);
    expect(tableCount(path, "branches")).toBe(2);
  });

  it("ignores blank lines without calling the model", async () => {
    const model = new QueueModel([]);

    await run(["\n", "   \n", "\t\n"], model);

    expect(model.requests).toHaveLength(0);
  });

  it("exits cleanly at EOF without requiring a command", async () => {
    const result = await run([], new QueueModel([]));

    expect(result.text()).toContain("The Salt Archive");
    expect(result.text()).not.toContain(":quit");
  });

  it("reports a failed turn safely, commits nothing, and continues", async () => {
    const playerInput = "I test \u001b[31mthe lock.";
    const model = new QueueModel([
      new Error("temporary model failure"),
      JSON.stringify(firstTurnProposal("I enter the archive.")),
    ]);
    const result = await run([`${playerInput}\n`, "I enter the archive.\n"], model);

    expect(result.text()).toContain(
      "The referee model did not return a usable response.",
    );
    expect(result.text()).toContain(JSON.stringify(playerInput));
    expect(result.text()).toContain("You step into the rain-dark archive.");
    expect(tableCount(result.ledgerPath, "turns")).toBe(1);
    expect(model.requests).toHaveLength(2);
  });

  it("treats slash-prefixed input as prose and prints no command instructions", async () => {
    const playerInput = "/look at the vault";
    const model = new QueueModel([JSON.stringify(firstTurnProposal(playerInput))]);
    const result = await run([`${playerInput}\n`], model);

    expect(model.requests).toHaveLength(1);
    expect(result.text()).not.toMatch(/command|:quit|slash/i);
  });
});

describe("resolveKernelModelEnv", () => {
  it("defaults only the kernel loop model and preserves an explicit model", () => {
    const missing: NodeJS.ProcessEnv = { OPENAI_API_KEY: "test" };

    expect(resolveKernelModelEnv(missing)).toEqual({
      OPENAI_API_KEY: "test",
      WORLD_ENGINE_MODEL: "gpt-5.6-luna",
    });
    expect(missing.WORLD_ENGINE_MODEL).toBeUndefined();
    expect(resolveKernelModelEnv({
      OPENAI_API_KEY: "test",
      WORLD_ENGINE_MODEL: "chosen-model",
    }).WORLD_ENGINE_MODEL).toBe("chosen-model");
  });
});
