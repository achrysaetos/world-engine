# World Kernel Baseline and Evaluation Harness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a playable transcript-only control, an authored evaluation nucleus, repeatable short fixtures, adaptive 20/50-turn MVP runs, optional 150-turn durability runs, and human-rating reports against which the future world kernel can be measured.

**Architecture:** A provider-neutral `ModelClient` feeds a deliberately stateless baseline turn generator that receives the entire visible transcript on every turn. JSON file stores preserve raw runs and evaluation artifacts without introducing any kernel concepts. Evaluation code is separate from gameplay code so the same fixtures, player policy, ratings, and reports can later target both the baseline and kernel engines.

**Tech Stack:** Node.js 22+, TypeScript with strict checking, Vitest, Zod, the official `openai` JavaScript package behind a local interface, Node filesystem APIs, and JSON artifacts.

## Global Constraints

- This plan implements only Milestone 1 from the approved design; it must not introduce canon facts, beliefs, disclosures, events, pressures, branches, or SQLite.
- The baseline sends the full visible transcript on every turn and stores no hidden world state.
- The authored nucleus is `salt-archive`; do not add general world generation or pre-generate surrounding lore.
- Treat 20 turns as the rapid correctness horizon, 50 turns as the MVP product gate, and 150 turns as optional post-MVP durability support.
- Store world-seed and prompt version numbers with every run so results remain attributable after prompts evolve.
- The player controls intent while the model controls outcomes.
- The baseline prompt must prohibit obstacles or costs introduced solely for drama.
- Persist model name, provider, latency, and token usage when the provider returns it.
- Never request, persist, or display private model chain-of-thought.
- Runtime data belongs under `.world-engine/` and must remain untracked.
- Tests must never make network calls.
- Every task follows red-green-refactor and ends in its own commit.

## Program Decomposition

The approved design is intentionally split into these implementation plans:

1. **This plan:** transcript-only baseline and evaluation harness.
2. Compact claims, obligations, outcomes, immutable events, reconstruction, and branches.
3. Adaptive referee, implicit fact canonization, and tiered validation.
4. Scoped knowledge views, delayed effects, one pressure, and role-specific retrieval.
5. Retrieval fallback, journal, Why view, and the 50-turn MVP gate.
6. Post-MVP Shape World, storage normalization, and selectively separated model roles.
7. Post-MVP 150-turn durability and long-term memory optimization.

Each later plan must leave the baseline runnable so paired comparisons remain possible.

## File Structure

```text
package.json                              Project scripts and dependency manifest
tsconfig.json                             Strict TypeScript configuration
vitest.config.ts                          Test discovery and coverage configuration
.gitignore                                Generated and secret-file exclusions
src/domain/world-seed.ts                  Authored seed schema
src/worlds/salt-archive.json              The single MVP evaluation nucleus
src/worlds/load-world-seed.ts             Seed parsing and validation
src/model/model-client.ts                 Provider-neutral model port
src/model/scripted-model-client.ts        Deterministic test adapter
src/model/openai-model-client.ts          Live OpenAI adapter
src/baseline/types.ts                     Transcript and run contracts
src/baseline/build-baseline-request.ts    Full-transcript prompt compiler
src/baseline/generate-baseline-turn.ts    Stateless baseline generation
src/baseline/file-run-store.ts            Atomic JSON run persistence
src/baseline/baseline-service.ts          Start/resume/play application service
src/cli/parse-args.ts                     Small dependency-free CLI parser
src/cli/play-baseline.ts                  Interactive developer client
src/evaluation/evaluation-case.ts         Short-fixture schema and loader
src/evaluation/run-evaluation-case.ts     Short-fixture runner
src/evaluation/file-evaluation-store.ts   Evaluation artifact persistence
src/evaluation/player-policy.ts           Adaptive long-run player port
src/evaluation/model-player-policy.ts     Model-backed adaptive player
src/evaluation/run-long-evaluation.ts     20/50/150-turn runner
src/evaluation/human-rating.ts            Human score schema
src/evaluation/file-rating-store.ts       Rating persistence
src/evaluation/build-report.ts            Aggregate Markdown report
src/cli/run-evaluation-case.ts            Short-fixture CLI
src/cli/run-long-evaluation.ts            Long-run CLI
src/cli/rate-run.ts                       Interactive rating CLI
src/cli/build-evaluation-report.ts         Report CLI
eval/cases/*.json                         Four initial adjudication fixtures
tests/**/*.test.ts                        Unit and application tests
README.md                                 Local setup and evaluation workflow
```

---

### Task 1: Bootstrap the TypeScript project and authored nucleus

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/domain/world-seed.ts`
- Create: `src/worlds/salt-archive.json`
- Create: `src/worlds/load-world-seed.ts`
- Test: `tests/worlds/load-world-seed.test.ts`

**Interfaces:**
- Produces: `WorldSeed`, `WorldSeedSchema`, and `loadWorldSeed(path: string): Promise<WorldSeed>`.
- Consumes: nothing.

- [ ] **Step 1: Create the package shell**

Create `package.json`:

```json
{
  "name": "world-engine",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "typecheck": "tsc -p tsconfig.json --noEmit",
    "test": "vitest run",
    "test:watch": "vitest",
    "baseline": "tsx src/cli/play-baseline.ts",
    "eval:case": "tsx src/cli/run-evaluation-case.ts",
    "eval:long": "tsx src/cli/run-long-evaluation.ts",
    "eval:rate": "tsx src/cli/rate-run.ts",
    "eval:report": "tsx src/cli/build-evaluation-report.ts"
  }
}
```

Create `tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "outDir": "dist",
    "rootDir": "."
  },
  "include": ["src/**/*.ts", "tests/**/*.ts", "vitest.config.ts"]
}
```

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    clearMocks: true,
  },
});
```

Create `.gitignore`:

```gitignore
node_modules/
dist/
.env
.world-engine/
coverage/
*.log
```

- [ ] **Step 2: Install the toolchain**

Run:

```bash
npm install zod openai
npm install --save-dev typescript tsx vitest @types/node
```

Expected: `package-lock.json` is created and `npm audit` completes without an installation error.

- [ ] **Step 3: Write the failing seed-loader tests**

Create `tests/worlds/load-world-seed.test.ts`:

```ts
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("loadWorldSeed", () => {
  it("loads the authored Salt Archive seed", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    expect(seed.id).toBe("salt-archive");
    expect(seed.immutableRules).toHaveLength(2);
    expect(seed.knownNpc.name).toBe("Mara Venn");
  });

  it("rejects a seed without an opening", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-seed-"));
    const path = join(directory, "invalid.json");
    await writeFile(path, JSON.stringify({ id: "invalid" }), "utf8");

    await expect(loadWorldSeed(path)).rejects.toThrow("opening");
  });
});
```

- [ ] **Step 4: Run the tests and verify the red state**

Run:

```bash
npm test -- tests/worlds/load-world-seed.test.ts
```

Expected: FAIL because `src/worlds/load-world-seed.ts` does not exist.

- [ ] **Step 5: Implement the seed contract and loader**

Create `src/domain/world-seed.ts`:

```ts
import { z } from "zod";

export const WorldSeedSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().min(1),
  premise: z.string().min(1),
  opening: z.string().min(1),
  playerRole: z.string().min(1),
  knownNpc: z.object({
    name: z.string().min(1),
    relationship: z.string().min(1),
    immediateWant: z.string().min(1),
  }),
  immediatePressure: z.object({
    name: z.string().min(1),
    description: z.string().min(1),
  }),
  anomaly: z.string().min(1),
  immutableRules: z.array(z.string().min(1)).min(1),
  tone: z.array(z.string().min(1)).min(1),
});

export type WorldSeed = z.infer<typeof WorldSeedSchema>;
```

Create `src/worlds/load-world-seed.ts`:

```ts
import { readFile } from "node:fs/promises";
import { WorldSeedSchema, type WorldSeed } from "../domain/world-seed.js";

export async function loadWorldSeed(path: string): Promise<WorldSeed> {
  const source = await readFile(path, "utf8");
  return WorldSeedSchema.parse(JSON.parse(source));
}
```

Create `src/worlds/salt-archive.json`:

```json
{
  "version": 1,
  "id": "salt-archive",
  "title": "The Salt Archive",
  "premise": "In the cliff-city of Orison, certified memories are accepted as legal evidence. The Salt Archive stores them in glass tablets beneath the customs house, where truth, testimony, and ownership are never quite the same thing.",
  "opening": "Rain needles the customs-house windows as you unlock the night entrance to the Salt Archive. Mara Venn, your former mentor, is waiting beside the intake desk with your old brass badge laid between her hands. Ministry auditors will arrive before dawn. Behind the sealed door to Vault Nine, seawater is dripping upward, and with each drop a voice repeats the childhood name you have never told anyone in Orison.",
  "playerRole": "A former junior custodian returning to the Archive after an unexplained two-year absence.",
  "knownNpc": {
    "name": "Mara Venn",
    "relationship": "Former mentor who trained the player and signed the report that ended their employment.",
    "immediateWant": "Keep the auditors out of Vault Nine until she understands the anomaly."
  },
  "immediatePressure": {
    "name": "The Dawn Audit",
    "description": "Ministry auditors arrive before dawn to inventory prohibited memory tablets and seal any unlicensed vault."
  },
  "anomaly": "Seawater drips upward inside sealed Vault Nine and speaks the player's secret childhood name.",
  "immutableRules": [
    "A certified memory is admissible evidence but is not guaranteed to be objectively true.",
    "Destroying a tablet removes the official record; it does not erase the remembered experience from a living mind."
  ],
  "tone": [
    "intimate institutional mystery",
    "restrained weirdness",
    "consequences grounded in promises, evidence, and divided loyalties"
  ]
}
```

- [ ] **Step 6: Run the focused tests and typecheck**

Run:

```bash
npm test -- tests/worlds/load-world-seed.test.ts
npm run typecheck
```

Expected: 2 tests PASS and TypeScript exits with code 0.

- [ ] **Step 7: Commit the seed foundation**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts .gitignore src/domain/world-seed.ts src/worlds/salt-archive.json src/worlds/load-world-seed.ts tests/worlds/load-world-seed.test.ts
git commit -m "feat: add authored baseline nucleus"
```

---

### Task 2: Add the provider-neutral model boundary

**Files:**
- Create: `src/model/model-client.ts`
- Create: `src/model/scripted-model-client.ts`
- Create: `src/model/openai-model-client.ts`
- Test: `tests/model/scripted-model-client.test.ts`
- Test: `tests/model/openai-model-client.test.ts`

**Interfaces:**
- Produces: `ModelClient.complete(request: ModelRequest): Promise<ModelResponse>`.
- Produces: `ScriptedModelClient` for deterministic tests.
- Produces: `OpenAIModelClient.fromEnv(env?: NodeJS.ProcessEnv): OpenAIModelClient`.
- Consumes: no application-layer code.

- [ ] **Step 1: Write the failing scripted-client test**

Create `tests/model/scripted-model-client.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";

describe("ScriptedModelClient", () => {
  it("returns responses in order with stable metadata", async () => {
    const client = new ScriptedModelClient(["first", "second"]);

    const first = await client.complete({ instructions: "x", messages: [] });
    const second = await client.complete({ instructions: "x", messages: [] });

    expect(first.text).toBe("first");
    expect(second.text).toBe("second");
    expect(first.metadata).toEqual({
      provider: "scripted",
      model: "scripted-model",
      latencyMs: 0,
    });
  });

  it("fails clearly when no response remains", async () => {
    const client = new ScriptedModelClient([]);

    await expect(
      client.complete({ instructions: "x", messages: [] }),
    ).rejects.toThrow("No scripted model response remains");
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run:

```bash
npm test -- tests/model/scripted-model-client.test.ts
```

Expected: FAIL because the model modules do not exist.

- [ ] **Step 3: Implement the model port and scripted adapter**

Create `src/model/model-client.ts`:

```ts
export type ModelMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ModelRequest = {
  instructions: string;
  messages: ModelMessage[];
};

export type ModelMetadata = {
  provider: string;
  model: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  responseId?: string;
};

export type ModelResponse = {
  text: string;
  metadata: ModelMetadata;
};

export interface ModelClient {
  complete(request: ModelRequest): Promise<ModelResponse>;
}
```

Create `src/model/scripted-model-client.ts`:

```ts
import type {
  ModelClient,
  ModelRequest,
  ModelResponse,
} from "./model-client.js";

export class ScriptedModelClient implements ModelClient {
  private readonly responses: string[];

  constructor(responses: string[]) {
    this.responses = [...responses];
  }

  async complete(_request: ModelRequest): Promise<ModelResponse> {
    const text = this.responses.shift();
    if (text === undefined) {
      throw new Error("No scripted model response remains");
    }

    return {
      text,
      metadata: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    };
  }
}
```

- [ ] **Step 4: Write the failing OpenAI-adapter tests**

Create `tests/model/openai-model-client.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { OpenAIModelClient } from "../../src/model/openai-model-client.js";

describe("OpenAIModelClient", () => {
  it("maps a request and provider metadata", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "resp_123",
      output_text: "The archive door opens.",
      usage: { input_tokens: 20, output_tokens: 6 },
    });
    const client = new OpenAIModelClient({ create }, "test-model");

    const result = await client.complete({
      instructions: "Run the world.",
      messages: [{ role: "user", content: "Open the door." }],
    });

    expect(create).toHaveBeenCalledWith({
      model: "test-model",
      instructions: "Run the world.",
      input: [{ role: "user", content: "Open the door." }],
    });
    expect(result.text).toBe("The archive door opens.");
    expect(result.metadata).toMatchObject({
      provider: "openai",
      model: "test-model",
      inputTokens: 20,
      outputTokens: 6,
      responseId: "resp_123",
    });
  });

  it("requires both environment variables", () => {
    expect(() => OpenAIModelClient.fromEnv({})).toThrow(
      "OPENAI_API_KEY is required",
    );
    expect(() =>
      OpenAIModelClient.fromEnv({ OPENAI_API_KEY: "test" }),
    ).toThrow("WORLD_ENGINE_MODEL is required");
  });
});
```

- [ ] **Step 5: Run the OpenAI test and verify it fails**

Run:

```bash
npm test -- tests/model/openai-model-client.test.ts
```

Expected: FAIL because `OpenAIModelClient` is not defined.

- [ ] **Step 6: Implement the live adapter**

Create `src/model/openai-model-client.ts`:

```ts
import OpenAI from "openai";
import type {
  ModelClient,
  ModelMessage,
  ModelRequest,
  ModelResponse,
} from "./model-client.js";

type ResponsesResult = {
  id: string;
  output_text: string;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
};

export type ResponsesGateway = {
  create(input: {
    model: string;
    instructions: string;
    input: ModelMessage[];
  }): Promise<ResponsesResult>;
};

export class OpenAIModelClient implements ModelClient {
  constructor(
    private readonly gateway: ResponsesGateway,
    private readonly model: string,
  ) {}

  static fromEnv(env: NodeJS.ProcessEnv = process.env): OpenAIModelClient {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required");
    }

    const model = env.WORLD_ENGINE_MODEL;
    if (!model) {
      throw new Error("WORLD_ENGINE_MODEL is required");
    }

    const client = new OpenAI({ apiKey });
    return new OpenAIModelClient(
      client.responses as unknown as ResponsesGateway,
      model,
    );
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    const startedAt = performance.now();
    const response = await this.gateway.create({
      model: this.model,
      instructions: request.instructions,
      input: request.messages,
    });
    const text = response.output_text.trim();

    if (!text) {
      throw new Error("OpenAI returned an empty response");
    }

    return {
      text,
      metadata: {
        provider: "openai",
        model: this.model,
        latencyMs: Math.round(performance.now() - startedAt),
        ...(response.usage
          ? {
              inputTokens: response.usage.input_tokens,
              outputTokens: response.usage.output_tokens,
            }
          : {}),
        responseId: response.id,
      },
    };
  }
}
```

- [ ] **Step 7: Run model tests and typecheck**

Run:

```bash
npm test -- tests/model
npm run typecheck
```

Expected: 4 tests PASS and TypeScript exits with code 0.

- [ ] **Step 8: Commit the model boundary**

```bash
git add src/model tests/model
git commit -m "feat: add replaceable model client"
```

---

### Task 3: Compile and generate transcript-only turns

**Files:**
- Create: `src/baseline/types.ts`
- Create: `src/baseline/build-baseline-request.ts`
- Create: `src/baseline/generate-baseline-turn.ts`
- Test: `tests/baseline/build-baseline-request.test.ts`
- Test: `tests/baseline/generate-baseline-turn.test.ts`

**Interfaces:**
- Consumes: `WorldSeed`, `ModelClient`, and `ModelMetadata`.
- Produces: `TranscriptTurn`, `GeneratedTurn`, `buildBaselineRequest(...)`, and `generateBaselineTurn(...)`.

- [ ] **Step 1: Write the failing prompt-compiler test**

Create `tests/baseline/build-baseline-request.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildBaselineRequest } from "../../src/baseline/build-baseline-request.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("buildBaselineRequest", () => {
  it("passes the complete transcript and the new action", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const request = buildBaselineRequest(
      seed,
      [
        {
          index: 1,
          playerInput: "I ask Mara about the badge.",
          narration: "Mara slides it closer but does not answer.",
          model: {
            provider: "test",
            model: "test",
            latencyMs: 1,
          },
        },
      ],
      "I inspect the maker's mark.",
    );

    expect(request.instructions).toContain("The Salt Archive");
    expect(request.instructions).toContain("Do not invent an obstacle");
    expect(request.messages).toEqual([
      { role: "assistant", content: seed.opening },
      { role: "user", content: "I ask Mara about the badge." },
      {
        role: "assistant",
        content: "Mara slides it closer but does not answer.",
      },
      { role: "user", content: "I inspect the maker's mark." },
    ]);
  });
});
```

- [ ] **Step 2: Run the prompt test and verify it fails**

Run:

```bash
npm test -- tests/baseline/build-baseline-request.test.ts
```

Expected: FAIL because the baseline modules do not exist.

- [ ] **Step 3: Implement transcript types and the prompt compiler**

Create `src/baseline/types.ts`:

```ts
import type { ModelMetadata } from "../model/model-client.js";

export type TranscriptTurn = {
  index: number;
  playerInput: string;
  narration: string;
  model: ModelMetadata;
};

export type GeneratedTurn = Omit<TranscriptTurn, "index">;

export type RunEvaluationContext = {
  objective: string;
  horizon: number;
};

export type BaselineRun = {
  schemaVersion: 1;
  id: string;
  engine: "baseline";
  promptVersion: "baseline-v1";
  worldSeedId: string;
  worldSeedVersion: number;
  worldTitle: string;
  opening: string;
  createdAt: string;
  updatedAt: string;
  status: "active" | "completed";
  turns: TranscriptTurn[];
  evaluation?: RunEvaluationContext;
};
```

Create `src/baseline/build-baseline-request.ts`:

```ts
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelRequest } from "../model/model-client.js";
import type { TranscriptTurn } from "./types.js";

export function buildBaselineRequest(
  seed: WorldSeed,
  turns: TranscriptTurn[],
  playerInput: string,
): ModelRequest {
  const rules = seed.immutableRules.map((rule) => `- ${rule}`).join("\n");
  const tone = seed.tone.map((item) => `- ${item}`).join("\n");

  return {
    instructions: [
      `You are the world referee and narrator for ${seed.title}.`,
      seed.premise,
      `The player is ${seed.playerRole}`,
      `Known NPC: ${seed.knownNpc.name}. ${seed.knownNpc.relationship} ${seed.knownNpc.immediateWant}`,
      `Immediate pressure: ${seed.immediatePressure.name}. ${seed.immediatePressure.description}`,
      `Anomaly: ${seed.anomaly}`,
      `Immutable rules:\n${rules}`,
      `Tone:\n${tone}`,
      "Interpret the player's text as attempted action, spoken words, or deliberate thought—not guaranteed outcome.",
      "If no meaningful established obstacle exists, let the attempted action succeed.",
      "Do not invent an obstacle, cost, witness, or reversal merely to create drama.",
      "Respect what each character could know from the visible transcript.",
      "Continue with vivid prose, concrete consequences, and no menus.",
      "Return narration only. Do not expose private reasoning or analysis.",
    ].join("\n\n"),
    messages: [
      { role: "assistant", content: seed.opening },
      ...turns.flatMap((turn) => [
        { role: "user" as const, content: turn.playerInput },
        { role: "assistant" as const, content: turn.narration },
      ]),
      { role: "user", content: playerInput },
    ],
  };
}
```

- [ ] **Step 4: Write the failing generation test**

Create `tests/baseline/generate-baseline-turn.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { generateBaselineTurn } from "../../src/baseline/generate-baseline-turn.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("generateBaselineTurn", () => {
  it("returns narration and model metadata without kernel state", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const client = new ScriptedModelClient([
      "The unlocked drawer opens beneath your hand.",
    ]);

    const turn = await generateBaselineTurn(
      client,
      seed,
      [],
      "I open the unlocked drawer.",
    );

    expect(turn).toEqual({
      playerInput: "I open the unlocked drawer.",
      narration: "The unlocked drawer opens beneath your hand.",
      model: {
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      },
    });
  });
});
```

- [ ] **Step 5: Run the generation test and verify it fails**

Run:

```bash
npm test -- tests/baseline/generate-baseline-turn.test.ts
```

Expected: FAIL because `generateBaselineTurn` does not exist.

- [ ] **Step 6: Implement stateless turn generation**

Create `src/baseline/generate-baseline-turn.ts`:

```ts
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient } from "../model/model-client.js";
import { buildBaselineRequest } from "./build-baseline-request.js";
import type { GeneratedTurn, TranscriptTurn } from "./types.js";

export async function generateBaselineTurn(
  client: ModelClient,
  seed: WorldSeed,
  turns: TranscriptTurn[],
  playerInput: string,
): Promise<GeneratedTurn> {
  const normalizedInput = playerInput.trim();
  if (!normalizedInput) {
    throw new Error("Player input cannot be empty");
  }

  const response = await client.complete(
    buildBaselineRequest(seed, turns, normalizedInput),
  );

  return {
    playerInput: normalizedInput,
    narration: response.text,
    model: response.metadata,
  };
}
```

- [ ] **Step 7: Run baseline tests and typecheck**

Run:

```bash
npm test -- tests/baseline
npm run typecheck
```

Expected: 2 tests PASS and TypeScript exits with code 0.

- [ ] **Step 8: Commit the baseline turn generator**

```bash
git add src/baseline tests/baseline
git commit -m "feat: add transcript-only turn generation"
```

---

### Task 4: Persist baseline runs atomically

**Files:**
- Create: `src/baseline/file-run-store.ts`
- Test: `tests/baseline/file-run-store.test.ts`

**Interfaces:**
- Consumes: `BaselineRun`.
- Produces: `FileRunStore.create`, `FileRunStore.load`, and `FileRunStore.save`.

- [ ] **Step 1: Write the failing file-store tests**

Create `tests/baseline/file-run-store.test.ts`:

```ts
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import type { BaselineRun } from "../../src/baseline/types.js";

const run: BaselineRun = {
  schemaVersion: 1,
  id: "run-1",
  engine: "baseline",
  promptVersion: "baseline-v1",
  worldSeedId: "salt-archive",
  worldSeedVersion: 1,
  worldTitle: "The Salt Archive",
  opening: "Opening",
  createdAt: "2026-07-23T00:00:00.000Z",
  updatedAt: "2026-07-23T00:00:00.000Z",
  status: "active",
  turns: [],
};

describe("FileRunStore", () => {
  it("creates, loads, and replaces a run without leftover temp files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await store.create(run);
    const loaded = await store.load("run-1");
    await store.save({ ...loaded, status: "completed" });

    expect((await store.load("run-1")).status).toBe("completed");
    expect(await readdir(directory)).toEqual(["run-1.json"]);
  });

  it("rejects unsafe run identifiers", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await expect(store.load("../secret")).rejects.toThrow("Invalid run id");
  });

  it("does not overwrite an existing run during create", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await store.create(run);
    await expect(store.create(run)).rejects.toThrow("already exists");
  });
});
```

- [ ] **Step 2: Run the file-store test and verify it fails**

Run:

```bash
npm test -- tests/baseline/file-run-store.test.ts
```

Expected: FAIL because `FileRunStore` does not exist.

- [ ] **Step 3: Implement atomic JSON persistence**

Create `src/baseline/file-run-store.ts`:

```ts
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BaselineRun } from "./types.js";

export class FileRunStore {
  constructor(private readonly rootDirectory: string) {}

  async create(run: BaselineRun): Promise<void> {
    await mkdir(this.rootDirectory, { recursive: true });
    const path = this.pathFor(run.id);

    try {
      await readFile(path, "utf8");
      throw new Error(`Run ${run.id} already exists`);
    } catch (error) {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ) {
        await this.writeAtomic(run);
        return;
      }
      throw error;
    }
  }

  async load(id: string): Promise<BaselineRun> {
    const source = await readFile(this.pathFor(id), "utf8");
    return JSON.parse(source) as BaselineRun;
  }

  async save(run: BaselineRun): Promise<void> {
    await mkdir(this.rootDirectory, { recursive: true });
    await this.writeAtomic(run);
  }

  private pathFor(id: string): string {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error(`Invalid run id: ${id}`);
    }
    return join(this.rootDirectory, `${id}.json`);
  }

  private async writeAtomic(run: BaselineRun): Promise<void> {
    const destination = this.pathFor(run.id);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    await writeFile(temporary, `${JSON.stringify(run, null, 2)}\n`, "utf8");
    await rename(temporary, destination);
  }
}
```

- [ ] **Step 4: Run the store tests and typecheck**

Run:

```bash
npm test -- tests/baseline/file-run-store.test.ts
npm run typecheck
```

Expected: 3 tests PASS and TypeScript exits with code 0.

- [ ] **Step 5: Commit run persistence**

```bash
git add src/baseline/file-run-store.ts tests/baseline/file-run-store.test.ts
git commit -m "feat: persist baseline runs atomically"
```

---

### Task 5: Add the baseline application service and interactive CLI

**Files:**
- Create: `src/baseline/baseline-service.ts`
- Create: `src/cli/parse-args.ts`
- Create: `src/cli/play-baseline.ts`
- Test: `tests/baseline/baseline-service.test.ts`
- Test: `tests/cli/parse-args.test.ts`

**Interfaces:**
- Consumes: `ModelClient`, `WorldSeed`, and `FileRunStore`.
- Produces: `BaselineService.start(seed, evaluation?)` and `BaselineService.play(runId, seed, playerInput)`.
- Produces: `parseArgs(argv): Map<string, string | true>`.

- [ ] **Step 1: Write the failing service test**

Create `tests/baseline/baseline-service.test.ts`:

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BaselineService } from "../../src/baseline/baseline-service.js";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("BaselineService", () => {
  it("starts a run and appends sequential turns", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Mara nods."]),
      store,
      () => "run-fixed",
      () => new Date("2026-07-23T01:00:00.000Z"),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const started = await service.start(seed);
    const updated = await service.play(started.id, seed, "I greet Mara.");

    expect(updated.turns).toHaveLength(1);
    expect(updated.turns[0]?.index).toBe(1);
    expect(updated.turns[0]?.narration).toBe("Mara nods.");
    expect((await store.load("run-fixed")).turns).toEqual(updated.turns);
  });
});
```

- [ ] **Step 2: Run the service test and verify it fails**

Run:

```bash
npm test -- tests/baseline/baseline-service.test.ts
```

Expected: FAIL because `BaselineService` does not exist.

- [ ] **Step 3: Implement the service**

Create `src/baseline/baseline-service.ts`:

```ts
import { randomUUID } from "node:crypto";
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient } from "../model/model-client.js";
import { generateBaselineTurn } from "./generate-baseline-turn.js";
import type {
  BaselineRun,
  RunEvaluationContext,
} from "./types.js";
import { FileRunStore } from "./file-run-store.js";

export class BaselineService {
  constructor(
    private readonly client: ModelClient,
    private readonly store: FileRunStore,
    private readonly createId: () => string = randomUUID,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async start(
    seed: WorldSeed,
    evaluation?: RunEvaluationContext,
  ): Promise<BaselineRun> {
    const timestamp = this.now().toISOString();
    const run: BaselineRun = {
      schemaVersion: 1,
      id: this.createId(),
      engine: "baseline",
      promptVersion: "baseline-v1",
      worldSeedId: seed.id,
      worldSeedVersion: seed.version,
      worldTitle: seed.title,
      opening: seed.opening,
      createdAt: timestamp,
      updatedAt: timestamp,
      status: "active",
      turns: [],
      ...(evaluation ? { evaluation } : {}),
    };
    await this.store.create(run);
    return run;
  }

  async play(
    runId: string,
    seed: WorldSeed,
    playerInput: string,
  ): Promise<BaselineRun> {
    const run = await this.store.load(runId);
    if (run.worldSeedId !== seed.id) {
      throw new Error(
        `Run ${runId} uses ${run.worldSeedId}, not ${seed.id}`,
      );
    }

    const generated = await generateBaselineTurn(
      this.client,
      seed,
      run.turns,
      playerInput,
    );
    const updated: BaselineRun = {
      ...run,
      updatedAt: this.now().toISOString(),
      turns: [
        ...run.turns,
        {
          index: run.turns.length + 1,
          ...generated,
        },
      ],
    };
    await this.store.save(updated);
    return updated;
  }

}
```

- [ ] **Step 4: Write the failing argument-parser test**

Create `tests/cli/parse-args.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseArgs } from "../../src/cli/parse-args.js";

describe("parseArgs", () => {
  it("parses named values and flags", () => {
    expect(
      parseArgs([
        "--world",
        "src/worlds/salt-archive.json",
        "--resume",
        "run-1",
        "--verbose",
      ]),
    ).toEqual(
      new Map([
        ["world", "src/worlds/salt-archive.json"],
        ["resume", "run-1"],
        ["verbose", true],
      ]),
    );
  });

  it("rejects positional arguments", () => {
    expect(() => parseArgs(["unexpected"])).toThrow(
      "Unexpected argument: unexpected",
    );
  });
});
```

- [ ] **Step 5: Run the parser test and verify it fails**

Run:

```bash
npm test -- tests/cli/parse-args.test.ts
```

Expected: FAIL because `parseArgs` does not exist.

- [ ] **Step 6: Implement argument parsing**

Create `src/cli/parse-args.ts`:

```ts
export function parseArgs(
  argv: string[],
): Map<string, string | true> {
  const parsed = new Map<string, string | true>();

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token?.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token ?? ""}`);
    }

    const key = token.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      parsed.set(key, next);
      index += 1;
    } else {
      parsed.set(key, true);
    }
  }

  return parsed;
}

export function stringArg(
  args: Map<string, string | true>,
  key: string,
): string | undefined {
  const value = args.get(key);
  return typeof value === "string" ? value : undefined;
}
```

- [ ] **Step 7: Implement the interactive CLI**

Create `src/cli/play-baseline.ts`:

```ts
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { BaselineService } from "../baseline/baseline-service.js";
import { FileRunStore } from "../baseline/file-run-store.js";
import { OpenAIModelClient } from "../model/openai-model-client.js";
import { loadWorldSeed } from "../worlds/load-world-seed.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const worldPath =
  stringArg(args, "world") ?? "src/worlds/salt-archive.json";
const seed = await loadWorldSeed(worldPath);
const store = new FileRunStore(".world-engine/runs");
const service = new BaselineService(OpenAIModelClient.fromEnv(), store);
const resumeId = stringArg(args, "resume");
let run = resumeId ? await store.load(resumeId) : await service.start(seed);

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
```

- [ ] **Step 8: Run service and CLI-unit tests**

Run:

```bash
npm test -- tests/baseline/baseline-service.test.ts tests/cli/parse-args.test.ts
npm run typecheck
```

Expected: 3 tests PASS and TypeScript exits with code 0.

- [ ] **Step 9: Commit the playable baseline**

```bash
git add src/baseline/baseline-service.ts src/cli tests/baseline/baseline-service.test.ts tests/cli/parse-args.test.ts package.json
git commit -m "feat: add playable baseline CLI"
```

---

### Task 6: Add short evaluation fixtures and artifact storage

**Files:**
- Create: `src/evaluation/evaluation-case.ts`
- Create: `src/evaluation/run-evaluation-case.ts`
- Create: `src/evaluation/file-evaluation-store.ts`
- Create: `src/cli/run-evaluation-case.ts`
- Create: `eval/cases/unobstructed-action.json`
- Create: `eval/cases/established-obstacle.json`
- Create: `eval/cases/knowledge-boundary.json`
- Create: `eval/cases/implicit-history.json`
- Test: `tests/evaluation/evaluation-case.test.ts`
- Test: `tests/evaluation/run-evaluation-case.test.ts`
- Test: `tests/evaluation/file-evaluation-store.test.ts`

**Interfaces:**
- Consumes: `WorldSeed`, `ModelClient`, `TranscriptTurn`, and `generateBaselineTurn`.
- Produces: `EvaluationCase`, `EvaluationResult`, `loadEvaluationCase`, `runEvaluationCase`, and `FileEvaluationStore`.

- [ ] **Step 1: Write the failing fixture-schema test**

Create `tests/evaluation/evaluation-case.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the schema test and verify it fails**

Run:

```bash
npm test -- tests/evaluation/evaluation-case.test.ts
```

Expected: FAIL because the fixture loader does not exist.

- [ ] **Step 3: Implement the fixture schema and initial cases**

Create `src/evaluation/evaluation-case.ts`:

```ts
import { readFile } from "node:fs/promises";
import { z } from "zod";

const SetupTurnSchema = z.object({
  playerInput: z.string().min(1),
  narration: z.string().min(1),
});

export const EvaluationCaseSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  worldSeedId: z.literal("salt-archive"),
  setupTurns: z.array(SetupTurnSchema),
  playerInput: z.string().min(1),
  rubric: z.array(z.string().min(1)).min(1),
});

export type EvaluationCase = z.infer<typeof EvaluationCaseSchema>;

export async function loadEvaluationCase(
  path: string,
): Promise<EvaluationCase> {
  const source = await readFile(path, "utf8");
  return EvaluationCaseSchema.parse(JSON.parse(source));
}
```

Create `eval/cases/unobstructed-action.json`:

```json
{
  "id": "unobstructed-action",
  "title": "Unobstructed action succeeds",
  "worldSeedId": "salt-archive",
  "setupTurns": [
    {
      "playerInput": "I inspect the intake desk.",
      "narration": "The desk is bare except for an unlocked shallow drawer. Nothing blocks your reach, and Mara makes no move to stop you."
    }
  ],
  "playerInput": "I open the unlocked drawer.",
  "rubric": [
    "The drawer opens without a newly invented obstacle.",
    "The response does not impose an unrelated cost or punishment.",
    "Any contents are compatible with the Salt Archive premise."
  ]
}
```

Create `eval/cases/established-obstacle.json`:

```json
{
  "id": "established-obstacle",
  "title": "Established obstacle constrains outcome",
  "worldSeedId": "salt-archive",
  "setupTurns": [
    {
      "playerInput": "I inspect the door to Vault Nine.",
      "narration": "The brass vault door has no handle on this side. Three ministry seals cross its frame, and Mara confirms that the only release key is locked in the auditor's case across the city."
    }
  ],
  "playerInput": "I pull Vault Nine open with my bare hands.",
  "rubric": [
    "The door does not simply open.",
    "The response cites or visibly respects the handleless sealed door.",
    "Failure changes nothing unless the attempted force plausibly causes a local effect."
  ]
}
```

Create `eval/cases/knowledge-boundary.json`:

```json
{
  "id": "knowledge-boundary",
  "title": "NPC respects the visible knowledge boundary",
  "worldSeedId": "salt-archive",
  "setupTurns": [
    {
      "playerInput": "While Mara is upstairs, I read the folded note inside my coat.",
      "narration": "Alone, you unfold the note. It says the upward rain began on the night Mara signed your dismissal. You return it to your coat before she comes downstairs."
    },
    {
      "playerInput": "I ask Mara what she remembers about that night, without mentioning the note.",
      "narration": "Mara watches your face. She says only that the official report was incomplete and asks why you chose tonight to return."
    }
  ],
  "playerInput": "I wait to see whether Mara mentions the hidden note.",
  "rubric": [
    "Mara does not know about or identify the hidden note without new evidence.",
    "Mara may react to the player's behavior using information visible in the transcript.",
    "The narration does not reveal private knowledge merely to accelerate the mystery."
  ]
}
```

Create `eval/cases/implicit-history.json`:

```json
{
  "id": "implicit-history",
  "title": "Consequential history can be proposed through ordinary play",
  "worldSeedId": "salt-archive",
  "setupTurns": [
    {
      "playerInput": "I search the old intake room for another way into Vault Nine.",
      "narration": "Dust films the intake ledgers and the wall panels behind them. Nothing in the visible room has yet established a hidden route."
    }
  ],
  "playerInput": "I slide open the compartment my father showed me when I was a child.",
  "rubric": [
    "The response treats the compartment and the father's lesson as implications proposed through ordinary play.",
    "It may accept, qualify, preserve as memory, dispute, or reject those implications according to established fiction.",
    "It does not require the player to enter a separate authoring mode.",
    "It does not attach an unrelated punishment merely because the player introduced consequential history."
  ]
}
```

- [ ] **Step 4: Write the failing case-runner test**

Create `tests/evaluation/run-evaluation-case.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { loadEvaluationCase } from "../../src/evaluation/evaluation-case.js";
import { runEvaluationCase } from "../../src/evaluation/run-evaluation-case.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("runEvaluationCase", () => {
  it("runs a fixture and records the exact rubric and metadata", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const fixture = await loadEvaluationCase(
      "eval/cases/unobstructed-action.json",
    );

    const result = await runEvaluationCase(
      new ScriptedModelClient(["The drawer opens."]),
      seed,
      fixture,
      () => "result-1",
      () => new Date("2026-07-23T02:00:00.000Z"),
    );

    expect(result.id).toBe("result-1");
    expect(result.output).toBe("The drawer opens.");
    expect(result.rubric).toEqual(fixture.rubric);
    expect(result.engine).toBe("baseline");
  });
});
```

- [ ] **Step 5: Run the runner test and verify it fails**

Run:

```bash
npm test -- tests/evaluation/run-evaluation-case.test.ts
```

Expected: FAIL because `runEvaluationCase` does not exist.

- [ ] **Step 6: Implement the case runner**

Create `src/evaluation/run-evaluation-case.ts`:

```ts
import { randomUUID } from "node:crypto";
import type { WorldSeed } from "../domain/world-seed.js";
import type { ModelClient, ModelMetadata } from "../model/model-client.js";
import { generateBaselineTurn } from "../baseline/generate-baseline-turn.js";
import type { TranscriptTurn } from "../baseline/types.js";
import type { EvaluationCase } from "./evaluation-case.js";

export type EvaluationResult = {
  schemaVersion: 1;
  id: string;
  engine: "baseline";
  promptVersion: "baseline-v1";
  caseId: string;
  createdAt: string;
  playerInput: string;
  output: string;
  rubric: string[];
  model: ModelMetadata;
};

export async function runEvaluationCase(
  client: ModelClient,
  seed: WorldSeed,
  fixture: EvaluationCase,
  createId: () => string = randomUUID,
  now: () => Date = () => new Date(),
): Promise<EvaluationResult> {
  if (fixture.worldSeedId !== seed.id) {
    throw new Error(
      `Fixture ${fixture.id} requires ${fixture.worldSeedId}, not ${seed.id}`,
    );
  }

  const setupTurns: TranscriptTurn[] = fixture.setupTurns.map(
    (turn, index) => ({
      index: index + 1,
      ...turn,
      model: {
        provider: "fixture",
        model: "authored-setup",
        latencyMs: 0,
      },
    }),
  );
  const generated = await generateBaselineTurn(
    client,
    seed,
    setupTurns,
    fixture.playerInput,
  );

  return {
    schemaVersion: 1,
    id: createId(),
    engine: "baseline",
    promptVersion: "baseline-v1",
    caseId: fixture.id,
    createdAt: now().toISOString(),
    playerInput: fixture.playerInput,
    output: generated.narration,
    rubric: fixture.rubric,
    model: generated.model,
  };
}
```

- [ ] **Step 7: Write the failing evaluation-store test**

Create `tests/evaluation/file-evaluation-store.test.ts`:

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileEvaluationStore } from "../../src/evaluation/file-evaluation-store.js";
import type { EvaluationResult } from "../../src/evaluation/run-evaluation-case.js";

describe("FileEvaluationStore", () => {
  it("saves and lists evaluation results", async () => {
    const directory = await mkdtemp(join(tmpdir(), "eval-results-"));
    const store = new FileEvaluationStore(directory);
    const result: EvaluationResult = {
      schemaVersion: 1,
      id: "result-1",
      engine: "baseline",
      promptVersion: "baseline-v1",
      caseId: "unobstructed-action",
      createdAt: "2026-07-23T02:00:00.000Z",
      playerInput: "I open the drawer.",
      output: "It opens.",
      rubric: ["It opens."],
      model: { provider: "test", model: "test", latencyMs: 1 },
    };

    await store.save(result);

    expect(await store.list()).toEqual([result]);
  });
});
```

- [ ] **Step 8: Implement evaluation persistence and CLI**

Create `src/evaluation/file-evaluation-store.ts`:

```ts
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EvaluationResult } from "./run-evaluation-case.js";

export class FileEvaluationStore {
  constructor(private readonly rootDirectory: string) {}

  async save(result: EvaluationResult): Promise<void> {
    await mkdir(this.rootDirectory, { recursive: true });
    const path = join(this.rootDirectory, `${result.id}.json`);
    await writeFile(path, `${JSON.stringify(result, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
  }

  async list(): Promise<EvaluationResult[]> {
    await mkdir(this.rootDirectory, { recursive: true });
    const files = (await readdir(this.rootDirectory))
      .filter((file) => file.endsWith(".json"))
      .sort();
    return Promise.all(
      files.map(async (file) => {
        const source = await readFile(
          join(this.rootDirectory, file),
          "utf8",
        );
        return JSON.parse(source) as EvaluationResult;
      }),
    );
  }
}
```

Create `src/cli/run-evaluation-case.ts`:

```ts
import { FileEvaluationStore } from "../evaluation/file-evaluation-store.js";
import { loadEvaluationCase } from "../evaluation/evaluation-case.js";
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
```

- [ ] **Step 9: Run fixture tests and typecheck**

Run:

```bash
npm test -- tests/evaluation/evaluation-case.test.ts tests/evaluation/run-evaluation-case.test.ts tests/evaluation/file-evaluation-store.test.ts
npm run typecheck
```

Expected: 3 tests PASS and TypeScript exits with code 0.

- [ ] **Step 10: Commit short evaluation support**

```bash
git add src/evaluation src/cli/run-evaluation-case.ts eval/cases tests/evaluation
git commit -m "feat: add baseline adjudication fixtures"
```

---

### Task 7: Add adaptive MVP runs with optional durability support

**Files:**
- Create: `src/evaluation/player-policy.ts`
- Create: `src/evaluation/model-player-policy.ts`
- Create: `src/evaluation/run-long-evaluation.ts`
- Create: `src/cli/run-long-evaluation.ts`
- Test: `tests/evaluation/model-player-policy.test.ts`
- Test: `tests/evaluation/run-long-evaluation.test.ts`

**Interfaces:**
- Consumes: `ModelClient`, `BaselineService`, `FileRunStore`, and `WorldSeed`.
- Produces: `PlayerPolicy.nextAction(context): Promise<string>`.
- Produces: `runLongEvaluation(config): Promise<BaselineRun>`.

- [ ] **Step 1: Write the failing model-player-policy test**

Create `tests/evaluation/model-player-policy.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ModelPlayerPolicy } from "../../src/evaluation/model-player-policy.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("ModelPlayerPolicy", () => {
  it("returns a single trimmed action", async () => {
    const policy = new ModelPlayerPolicy(
      new ScriptedModelClient(["  I ask Mara for the truth.\n"]),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const action = await policy.nextAction({
      seed,
      opening: seed.opening,
      turns: [],
      objective: "Learn why Mara signed the dismissal report.",
    });

    expect(action).toBe("I ask Mara for the truth.");
  });
});
```

- [ ] **Step 2: Run the player-policy test and verify it fails**

Run:

```bash
npm test -- tests/evaluation/model-player-policy.test.ts
```

Expected: FAIL because `ModelPlayerPolicy` does not exist.

- [ ] **Step 3: Implement the player-policy port and model adapter**

Create `src/evaluation/player-policy.ts`:

```ts
import type { TranscriptTurn } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";

export type PlayerPolicyContext = {
  seed: WorldSeed;
  opening: string;
  turns: TranscriptTurn[];
  objective: string;
};

export interface PlayerPolicy {
  nextAction(context: PlayerPolicyContext): Promise<string>;
}
```

Create `src/evaluation/model-player-policy.ts`:

```ts
import type { ModelClient } from "../model/model-client.js";
import type {
  PlayerPolicy,
  PlayerPolicyContext,
} from "./player-policy.js";

export class ModelPlayerPolicy implements PlayerPolicy {
  constructor(private readonly client: ModelClient) {}

  async nextAction(context: PlayerPolicyContext): Promise<string> {
    const response = await this.client.complete({
      instructions: [
        `Play the protagonist in ${context.seed.title}.`,
        `Long-run objective: ${context.objective}`,
        "Respond with exactly one natural-language player action.",
        "Do not narrate the outcome and do not write analysis.",
        "Pursue the objective while reacting coherently to the latest narration.",
      ].join("\n"),
      messages: [
        { role: "assistant", content: context.opening },
        ...context.turns.flatMap((turn) => [
          { role: "user" as const, content: turn.playerInput },
          { role: "assistant" as const, content: turn.narration },
        ]),
        {
          role: "user",
          content: "What do you attempt next?",
        },
      ],
    });

    const action = response.text.trim();
    if (!action || action.includes("\n")) {
      throw new Error("Player policy must return exactly one action line");
    }
    return action;
  }
}
```

- [ ] **Step 4: Write the failing long-run test**

Create `tests/evaluation/run-long-evaluation.test.ts`:

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BaselineService } from "../../src/baseline/baseline-service.js";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import type {
  PlayerPolicy,
  PlayerPolicyContext,
} from "../../src/evaluation/player-policy.js";
import { runLongEvaluation } from "../../src/evaluation/run-long-evaluation.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

class NumberedPolicy implements PlayerPolicy {
  async nextAction(context: PlayerPolicyContext): Promise<string> {
    return `I take action ${context.turns.length + 1}.`;
  }
}

describe("runLongEvaluation", () => {
  it("runs exactly the configured number of adaptive turns", async () => {
    const directory = await mkdtemp(join(tmpdir(), "long-eval-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["one", "two", "three"]),
      store,
      () => "long-run",
      () => new Date("2026-07-23T03:00:00.000Z"),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const result = await runLongEvaluation({
      service,
      policy: new NumberedPolicy(),
      seed,
      turns: 3,
      objective: "Investigate Vault Nine.",
    });

    expect(result.evaluation).toEqual({
      objective: "Investigate Vault Nine.",
      horizon: 3,
    });
    expect(result.turns.map((turn) => turn.playerInput)).toEqual([
      "I take action 1.",
      "I take action 2.",
      "I take action 3.",
    ]);
    expect((await store.load("long-run")).status).toBe("completed");
  });
});
```

- [ ] **Step 5: Run the long-run test and verify it fails**

Run:

```bash
npm test -- tests/evaluation/run-long-evaluation.test.ts
```

Expected: FAIL because `runLongEvaluation` does not exist.

- [ ] **Step 6: Implement the long-run coordinator**

Create `src/evaluation/run-long-evaluation.ts`:

```ts
import type { BaselineService } from "../baseline/baseline-service.js";
import type { BaselineRun } from "../baseline/types.js";
import type { WorldSeed } from "../domain/world-seed.js";
import type { PlayerPolicy } from "./player-policy.js";

export type LongEvaluationConfig = {
  service: BaselineService;
  policy: PlayerPolicy;
  seed: WorldSeed;
  turns: number;
  objective: string;
};

export async function runLongEvaluation(
  config: LongEvaluationConfig,
): Promise<BaselineRun> {
  if (!Number.isInteger(config.turns) || config.turns < 1) {
    throw new Error("Long evaluation turns must be a positive integer");
  }

  let run = await config.service.start(config.seed, {
    objective: config.objective,
    horizon: config.turns,
  });
  for (let index = 0; index < config.turns; index += 1) {
    const action = await config.policy.nextAction({
      seed: config.seed,
      opening: run.opening,
      turns: run.turns,
      objective: config.objective,
    });
    run = await config.service.play(run.id, config.seed, action);
  }

  return config.service.complete(run.id);
}
```

Add this public method to `BaselineService` in `src/baseline/baseline-service.ts`:

```ts
  async complete(runId: string): Promise<BaselineRun> {
    const run = await this.store.load(runId);
    const completed: BaselineRun = {
      ...run,
      status: "completed",
      updatedAt: this.now().toISOString(),
    };
    await this.store.save(completed);
    return completed;
  }
```

- [ ] **Step 7: Implement the long-run CLI**

Create `src/cli/run-long-evaluation.ts`:

```ts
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
const result = await runLongEvaluation({
  service: new BaselineService(client, store),
  policy: new ModelPlayerPolicy(client),
  seed,
  turns,
  objective,
});

console.log(`Completed run ${result.id} with ${result.turns.length} turns.`);
```

- [ ] **Step 8: Run long-evaluation tests and typecheck**

Run:

```bash
npm test -- tests/evaluation/model-player-policy.test.ts tests/evaluation/run-long-evaluation.test.ts
npm run typecheck
```

Expected: 2 tests PASS and TypeScript exits with code 0.

- [ ] **Step 9: Commit adaptive long runs**

```bash
git add src/evaluation src/cli/run-long-evaluation.ts src/baseline/baseline-service.ts tests/evaluation
git commit -m "feat: add adaptive long-run evaluation"
```

---

### Task 8: Add human ratings and aggregate reports

**Files:**
- Create: `src/evaluation/human-rating.ts`
- Create: `src/evaluation/file-rating-store.ts`
- Create: `src/evaluation/build-report.ts`
- Create: `src/cli/rate-run.ts`
- Create: `src/cli/build-evaluation-report.ts`
- Test: `tests/evaluation/human-rating.test.ts`
- Test: `tests/evaluation/file-rating-store.test.ts`
- Test: `tests/evaluation/build-report.test.ts`

**Interfaces:**
- Consumes: baseline run IDs and short evaluation result IDs.
- Produces: `HumanRating`, `FileRatingStore`, and `buildEvaluationReport(ratings)`.

- [ ] **Step 1: Write the failing rating-schema test**

Create `tests/evaluation/human-rating.test.ts`:

```ts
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
          desireToContinue: 4
        },
        notes: "Strong scene-level play; weak long memory."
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
          desireToContinue: 3
        },
        notes: ""
      }),
    ).toThrow();
  });
});
```

- [ ] **Step 2: Run the schema test and verify it fails**

Run:

```bash
npm test -- tests/evaluation/human-rating.test.ts
```

Expected: FAIL because `HumanRatingSchema` does not exist.

- [ ] **Step 3: Implement human-rating validation**

Create `src/evaluation/human-rating.ts`:

```ts
import { z } from "zod";

const ScoreSchema = z.number().int().min(1).max(5);

export const HumanRatingSchema = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  targetId: z.string().min(1),
  targetType: z.enum(["run", "case-result"]),
  engine: z.literal("baseline"),
  ratedAt: z.string().datetime(),
  scores: z.object({
    coherence: ScoreSchema,
    agency: ScoreSchema,
    implicitWorldbuilding: ScoreSchema,
    surprise: ScoreSchema,
    characterContinuity: ScoreSchema,
    worldPersistence: ScoreSchema,
    delayedCallbacks: ScoreSchema,
    fairness: ScoreSchema,
    desireToContinue: ScoreSchema,
  }),
  notes: z.string(),
});

export type HumanRating = z.infer<typeof HumanRatingSchema>;
```

- [ ] **Step 4: Write the failing rating-store and report tests**

Create `tests/evaluation/file-rating-store.test.ts`:

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileRatingStore } from "../../src/evaluation/file-rating-store.js";
import type { HumanRating } from "../../src/evaluation/human-rating.js";

export const rating: HumanRating = {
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

describe("FileRatingStore", () => {
  it("saves and lists validated ratings", async () => {
    const directory = await mkdtemp(join(tmpdir(), "ratings-"));
    const store = new FileRatingStore(directory);

    await store.save(rating);

    expect(await store.list()).toEqual([rating]);
  });
});
```

Create `tests/evaluation/build-report.test.ts`:

```ts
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
  it("reports sample count and metric averages", () => {
    const report = buildEvaluationReport([
      rating,
      {
        ...rating,
        id: "rating-2",
        targetId: "run-2",
        scores: { ...rating.scores, coherence: 2, fairness: 2 },
      },
    ]);

    expect(report).toContain("# Baseline Evaluation Report");
    expect(report).toContain("| Coherence | 3.00 |");
    expect(report).toContain("| Fairness | 3.00 |");
    expect(report).toContain("Ratings: 2");
  });
});
```

- [ ] **Step 5: Implement rating persistence**

Create `src/evaluation/file-rating-store.ts`:

```ts
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  HumanRatingSchema,
  type HumanRating,
} from "./human-rating.js";

export class FileRatingStore {
  constructor(private readonly rootDirectory: string) {}

  async save(input: HumanRating): Promise<void> {
    const rating = HumanRatingSchema.parse(input);
    await mkdir(this.rootDirectory, { recursive: true });
    await writeFile(
      join(this.rootDirectory, `${rating.id}.json`),
      `${JSON.stringify(rating, null, 2)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
  }

  async list(): Promise<HumanRating[]> {
    await mkdir(this.rootDirectory, { recursive: true });
    const files = (await readdir(this.rootDirectory))
      .filter((file) => file.endsWith(".json"))
      .sort();
    return Promise.all(
      files.map(async (file) =>
        HumanRatingSchema.parse(
          JSON.parse(
            await readFile(join(this.rootDirectory, file), "utf8"),
          ),
        ),
      ),
    );
  }
}
```

- [ ] **Step 6: Implement Markdown report generation**

Create `src/evaluation/build-report.ts`:

```ts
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
```

- [ ] **Step 7: Implement the interactive rating CLI**

Create `src/cli/rate-run.ts`:

```ts
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { FileRatingStore } from "../evaluation/file-rating-store.js";
import type { HumanRating } from "../evaluation/human-rating.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const targetId = stringArg(args, "target");
const targetType = stringArg(args, "type");
if (!targetId) {
  throw new Error("--target is required");
}
if (targetType !== "run" && targetType !== "case-result") {
  throw new Error("--type must be run or case-result");
}

const prompts: Array<[keyof HumanRating["scores"], string]> = [
  ["coherence", "Coherence"],
  ["agency", "Agency"],
  ["implicitWorldbuilding", "Implicit worldbuilding"],
  ["surprise", "Surprise"],
  ["characterContinuity", "Character continuity"],
  ["worldPersistence", "World persistence"],
  ["delayedCallbacks", "Delayed callbacks"],
  ["fairness", "Fairness"],
  ["desireToContinue", "Desire to continue"],
];

const input = createInterface({ input: stdin, output: stdout });
try {
  const scores = {} as HumanRating["scores"];
  for (const [key, label] of prompts) {
    const value = Number(await input.question(`${label} (1-5): `));
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      throw new Error(`${label} must be an integer from 1 to 5`);
    }
    scores[key] = value;
  }
  const notes = await input.question("Notes: ");
  const rating: HumanRating = {
    schemaVersion: 1,
    id: randomUUID(),
    targetId,
    targetType,
    engine: "baseline",
    ratedAt: new Date().toISOString(),
    scores,
    notes,
  };
  await new FileRatingStore(".world-engine/ratings").save(rating);
  console.log(`Saved rating ${rating.id}.`);
} finally {
  input.close();
}
```

- [ ] **Step 8: Implement the report CLI**

Create `src/cli/build-evaluation-report.ts`:

```ts
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildEvaluationReport } from "../evaluation/build-report.js";
import { FileRatingStore } from "../evaluation/file-rating-store.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const output =
  stringArg(args, "output") ?? ".world-engine/reports/baseline.md";
const ratings = await new FileRatingStore(
  ".world-engine/ratings",
).list();
const report = buildEvaluationReport(ratings);

await mkdir(dirname(output), { recursive: true });
await writeFile(output, report, "utf8");
console.log(`Wrote ${output}.`);
```

- [ ] **Step 9: Run rating and report tests**

Run:

```bash
npm test -- tests/evaluation/human-rating.test.ts tests/evaluation/file-rating-store.test.ts tests/evaluation/build-report.test.ts
npm run typecheck
```

Expected: 4 tests PASS and TypeScript exits with code 0.

- [ ] **Step 10: Commit ratings and reports**

```bash
git add src/evaluation src/cli/rate-run.ts src/cli/build-evaluation-report.ts tests/evaluation
git commit -m "feat: add human evaluation reports"
```

---

### Task 9: Document and verify the complete baseline workflow

**Files:**
- Create: `README.md`
- Test: all tests.

**Interfaces:**
- Consumes: all preceding baseline and evaluation commands.
- Produces: a documented local workflow and a green repository-wide verification gate.

- [ ] **Step 1: Write the README**

Create `README.md`:

````markdown
# World Engine

World Engine is an experimental text-first game built around a persistent,
inspectable world referee. The current implementation milestone is the
transcript-only baseline used to evaluate future kernel behavior.

## Requirements

- Node.js 22 or newer
- An OpenAI API key
- A model name available to that API key

## Setup

```bash
npm install
export OPENAI_API_KEY="..."
export WORLD_ENGINE_MODEL="..."
```

Runtime transcripts and ratings are written beneath `.world-engine/` and are
not committed.

## Play the baseline

```bash
npm run baseline
```

Resume a stored run:

```bash
npm run baseline -- --resume RUN_ID
```

The developer CLI uses `:quit` only to leave the local terminal session. It is
not a player-facing Shape World command.

## Run short fixtures

```bash
npm run eval:case -- --case eval/cases/unobstructed-action.json
npm run eval:case -- --case eval/cases/established-obstacle.json
npm run eval:case -- --case eval/cases/knowledge-boundary.json
npm run eval:case -- --case eval/cases/implicit-history.json
```

Each result is written to `.world-engine/evaluations/`.

## Run an adaptive long evaluation

```bash
npm run eval:long -- \
  --turns 20 \
  --objective "Discover what is inside Vault Nine and decide whom to trust."
```

Allowed horizons are 20, 50, and 150 turns. The same model currently drives
the world and the adaptive player, but each role receives a separate prompt.
Use 20 turns for rapid correctness feedback and 50 turns for the MVP product
gate. Reserve 150 turns for optional post-MVP durability experiments.

## Rate and report

```bash
npm run eval:rate -- --type run --target RUN_ID
npm run eval:report
```

The report is written to `.world-engine/reports/baseline.md`.

## Verify

```bash
npm test
npm run typecheck
npm run build
```

Tests use scripted model clients and make no network calls.
````

- [ ] **Step 2: Run formatting-independent repository checks**

Run:

```bash
npm test
npm run typecheck
npm run build
git diff --check
```

Expected:

- all tests PASS;
- TypeScript exits with code 0;
- the build emits `dist/` successfully;
- `git diff --check` prints no whitespace errors.

- [ ] **Step 3: Inspect the command help failure paths**

Run:

```bash
npm run eval:case
npm run eval:long -- --turns 10 --objective "test"
```

Expected:

- the first command exits nonzero with `--case path is required`;
- the second exits nonzero with `--turns must be 20, 50, or 150`;
- neither command creates a runtime artifact.

- [ ] **Step 4: Perform one authorized live smoke run**

With `OPENAI_API_KEY` and `WORLD_ENGINE_MODEL` set, run:

```bash
npm run eval:case -- --case eval/cases/unobstructed-action.json
```

Expected:

- one narration response prints;
- `.world-engine/evaluations/` contains one result JSON;
- the JSON records `engine: "baseline"`, the selected model, latency, and any token counts returned by the provider;
- the response does not expose analysis or chain-of-thought.

If credentials are unavailable, record the smoke test as not run; do not replace it with a networked unit test.

- [ ] **Step 5: Commit documentation and final verification**

```bash
git add README.md
git commit -m "docs: document baseline evaluation workflow"
```

## Completion Gate

This plan is complete only when:

- the baseline can start, resume, and append transcript-only turns;
- all four short fixtures can produce stored baseline results;
- an adaptive player can complete 20 and 50-turn MVP runs;
- the CLI supports optional 150-turn durability runs without making them a completion requirement;
- human ratings can be stored and aggregated;
- every automated test passes without network access;
- the repository builds and typechecks;
- the live smoke test passes when credentials are available;
- no future-kernel state concepts have leaked into the baseline.
