# Adaptive Referee and Implicit Worldbuilding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task on `master`, with superpowers:test-driven-development for every behavior change and an independent review before each task commit.

**Goal:** Turn unrestricted player prose into one structured, fiction-first referee decision whose implications, state mutations, outcome, and narration are validated and committed atomically to the world kernel.

**Architecture:** Keep the transcript-only baseline unchanged. Add a provider-neutral structured-output option to `ModelClient`, a small `src/referee/` package, and one schema-v2 `turn_artifacts` row per model-resolved turn. An ordinary turn compiles the authored seed plus the full compact branch state, requests one strict structured response, converts it to the existing `AcceptedTurnDraft`, validates implication dispositions and narration binding, performs at most one repair call, and passes state plus artifacts to the ledger in one transaction. Reconstruction remains model-free and artifact-agnostic.

**Tech Stack:** TypeScript, Zod 4 JSON Schema generation, OpenAI Responses API structured outputs, `gpt-5.6-luna`, Node.js built-in `node:sqlite`, Vitest

## Global Constraints

- Work directly on `master`; do not create a worktree or feature branch.
- Write a failing behavioral test before each implementation change.
- Stage only files belonging to the completed task and commit after its tests pass and review findings are resolved.
- The ordinary path makes one model call. It may make exactly one additional repair call after invalid JSON, invalid structure, invalid kernel references, invalid implication mapping, or inconsistent narration binding.
- The accepted structured outcome and mutations are authoritative. A narration-only repair must not alter them.
- Never return or display narration before the ledger transaction commits.
- Failed adjudication commits no turn, state, outcome, artifact, or partial narration.
- Do not persist private chain-of-thought. Store the accepted structured response, concise evidence-based reasons, structured validation results, and provider metadata only.
- Use the full compact reconstructed state in Milestone 3. Do not add retrieval ranking, embeddings, FTS, role-scoped knowledge views, trigger evaluation, pressure advancement, journal, Why UI, Shape World, or multi-adviser escalation.
- Do not pre-generate a world encyclopedia or add a seed-bootstrap turn. The first accepted turn creates exactly one branch-scoped entity with `role: "player_character"`; inherited turns preserve that identity across forks, while a branch forked before its creation establishes its own player lineage.
- Keep normal player input entirely natural-language. The developer CLI ends on EOF or interrupt and exposes no player-entered slash command.
- Default the playable kernel CLI to `gpt-5.6-luna` when `WORLD_ENGINE_MODEL` is unset, while preserving explicit environment overrides and the existing baseline behavior.

---

## Public contracts shared by the tasks

Add a provider-neutral response format:

```ts
type JsonSchemaResponseFormat = {
  type: "json_schema";
  name: string;
  description?: string;
  schema: Record<string, unknown>;
  strict: true;
};

type ModelRequest = {
  instructions: string;
  messages: ModelMessage[];
  responseFormat?: JsonSchemaResponseFormat;
};
```

The OpenAI adapter maps it to the installed Responses API shape:

```ts
client.responses.create({
  model,
  instructions,
  input: messages,
  text: {
    format: {
      type: "json_schema",
      name,
      description,
      schema,
      strict: true,
    },
  },
});
```

The model-owned response excludes `worldId`, `branchId`, `expectedHeadTurnId`, and `playerInput`. Those values always come from the service:

```ts
type ImplicationDispositionKind =
  | "ephemeral_color"
  | "provisional_world_claim"
  | "confirmed_world_claim"
  | "character_belief"
  | "disputed_claim"
  | "stub_entity"
  | "rejected_assertion";

type RefereeTurnProposal = {
  interpretation: {
    attemptedAction: string;
    explicitAssertions: string[];
    impliedLocalFacts: string[];
    characterMemoryClaims: string[];
    referencedEntityIds: string[];
    playerCharacterEntity: DraftReference;
    materialAmbiguity: string | null;
    requestedScope: "self" | "scene" | "local";
  };
  implications: Array<{
    text: string;
    disposition: ImplicationDispositionKind;
    reason: string;
    claimKey: string | null;
    entityKey: string | null;
    evidenceClaims: DraftReference[];
  }>;
  mutations: {
    entities: ModelEntityDraft[];
    claims: ModelClaimDraft[];
    obligations: ModelObligationDraft[];
    events: ModelEventDraft[];
    eventLinks: EventLinkDraft[];
    claimTransitions: ClaimTransitionDraft[];
    obligationTransitions: ObligationTransitionDraft[];
  };
  outcome: OutcomeDraft;
  narrationBinding: {
    resolution: OutcomeResolution;
    resultingEventKeys: string[];
  };
  narration: string;
};
```

`ModelEntityDraft`, `ModelClaimDraft`, `ModelObligationDraft`, and `ModelEventDraft` mirror the existing kernel draft contracts, except every optional field is represented as a required nullable field so the strict JSON Schema has no optional object properties. To stay inside the provider's strict-schema subset, a model claim object is limited to a JSON scalar or a flat array of JSON scalars in this milestone; the claim's required `text` remains authoritative for richer propositions. `normalizeRefereeProposal()` removes absent-value `null` fields when it constructs an `AcceptedTurnDraft`.

`EntityRecord` and `EntityDraft` gain one optional narrow role:

```ts
type EntityRole = "player_character";
```

At most one visible lineage may hold that role. Re-materializing the lineage preserves it automatically. This is a branch-effective identity marker, not a generic role system.

Each implication mapping is enforced:

| Disposition | Required persisted target |
| --- | --- |
| `ephemeral_color` | no claim or entity |
| `provisional_world_claim` | world claim with `status: "provisional"` |
| `confirmed_world_claim` | world claim with `status: "confirmed"` |
| `character_belief` | belief claim with a holder |
| `disputed_claim` | claim with `status: "disputed"` |
| `stub_entity` | entity with `status: "stub"` |
| `rejected_assertion` | no newly persisted claim or entity |

The artifact record is audit data, not replay state:

```ts
type TurnArtifactDraft = {
  narration: string;
  implicationDispositions: ImplicationDispositionDraft[];
  contextSelection: {
    strategy: "full_compact_state_m3";
    included: Array<{
      kind:
        | "seed"
        | "turn"
        | "entity"
        | "claim"
        | "obligation"
        | "event"
        | "event_link"
        | "outcome"
        | "narration";
      id: string;
      reason: string;
    }>;
    omitted: [];
    estimatedInputTokens: number;
  };
  validationResults: Array<{
    tier: "hard_structural" | "semantic_review" | "quality_diagnostic";
    code: string;
    status: "passed" | "repaired" | "warning";
    message: string;
  }>;
  modelAttempts: ModelMetadata[];
  promptVersion: 1;
  repairCount: 0 | 1;
  acceptedResponse: JsonValue;
};
```

`SqliteWorldLedger.commitAcceptedTurn(draft, artifacts?)` remains usable by model-free M2 tests. The M3 service always supplies artifacts. The ledger resolves any draft claim/entity references in implication dispositions to permanent IDs before inserting the artifact row.

---

### Task 1: Add provider-neutral strict structured output

**Files:**

- Modify: `src/model/model-client.ts`
- Modify: `src/model/openai-model-client.ts`
- Modify: `tests/model/openai-model-client.test.ts`
- Modify: `tests/model/scripted-model-client.test.ts`

**Step 1: Write failing adapter tests**

- Extend the OpenAI gateway mock assertion with a JSON Schema format and assert it is sent as `text.format`.
- Assert a request without `responseFormat` preserves the current request body exactly.
- Assert `ScriptedModelClient` accepts a structured request and still returns queued JSON text unchanged.
- Assert a non-completed Responses result is rejected even if it contains partial `output_text`.

**Step 2: Run the focused tests and confirm RED**

```bash
npx vitest run tests/model/openai-model-client.test.ts tests/model/scripted-model-client.test.ts
```

Expected: the structured request does not typecheck or map to `text.format`.

**Step 3: Implement the minimum model contract**

- Add `JsonSchemaResponseFormat` and optional `responseFormat` to `ModelRequest`.
- Expand `ResponsesGateway.create` with optional `text.format`.
- Map only defined response formats. Do not add Chat Completions `response_format`, parsing, retries, or provider-specific fields to `ModelClient`.
- Require the non-streaming Responses result to have `status: "completed"`, then keep the existing non-empty `output_text` check and metadata mapping.

**Step 4: Verify**

```bash
npx vitest run tests/model/openai-model-client.test.ts tests/model/scripted-model-client.test.ts
npm run typecheck
```

**Step 5: Review and commit**

```bash
git add src/model/model-client.ts src/model/openai-model-client.ts tests/model/openai-model-client.test.ts tests/model/scripted-model-client.test.ts
git commit -m "Support strict model response schemas"
```

---

### Task 2: Persist model-resolved turn artifacts atomically

**Files:**

- Modify: `src/kernel/types.ts`
- Modify: `src/kernel/schemas.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Modify: `tests/kernel/schemas.test.ts`
- Modify: `tests/kernel/sqlite-world-ledger-schema.test.ts`
- Modify: `tests/kernel/commit-accepted-turn.test.ts`

**Step 1: Write failing schema and migration tests**

Cover:

1. valid and invalid `TurnArtifactDraft` records;
2. strict rejection of unknown artifact fields;
3. entity records/drafts accepting only the optional `player_character` role;
4. new databases bootstrapping at schema version 2 with `turn_artifacts` and the nullable entity role column;
5. writable schema version 1 databases migrating to version 2 without changing existing rows;
6. read-only opening requiring version 2;
7. versions newer than 2 failing clearly;
8. artifact JSON columns having `json_valid` checks.

The v1 migration fixture only needs the existing parent tables and a persisted turn required to prove rows survive. Do not copy the whole production schema into the test.

**Step 2: Run the focused tests and confirm RED**

```bash
npx vitest run tests/kernel/schemas.test.ts tests/kernel/sqlite-world-ledger-schema.test.ts
```

Expected: schema version remains 1 and artifact contracts do not exist.

**Step 3: Add artifact contracts**

Add:

- optional `role: "player_character"` to entity drafts/records and accepted operations;
- `ImplicationDispositionDraft` with draft claim/entity references;
- `ImplicationDispositionRecord` with permanent `claimId`/`entityId`;
- `TurnArtifactDraft` and `TurnArtifactRecord`;
- Zod schemas for all JSON payloads and the persisted `ModelMetadata` shape.

Keep narration nonblank. Require exactly `promptVersion: 1`, `repairCount: 0 | 1`, `omitted: []`, and strict objects. Use `z.json()` for `acceptedResponse`, never `unknown`.

**Step 4: Implement schema version 2**

For the v1 migration, run:

```sql
ALTER TABLE entities
  ADD COLUMN role TEXT
  CHECK (role IS NULL OR role = 'player_character');
```

The fresh v2 `entities` definition includes the same nullable checked column. Both bootstrap and migration create:

```sql
CREATE TABLE turn_artifacts (
  turn_id TEXT PRIMARY KEY NOT NULL REFERENCES turns(id),
  narration TEXT NOT NULL,
  implication_dispositions_json TEXT NOT NULL
    CHECK (json_valid(implication_dispositions_json)),
  context_selection_json TEXT NOT NULL
    CHECK (json_valid(context_selection_json)),
  validation_results_json TEXT NOT NULL
    CHECK (json_valid(validation_results_json)),
  model_attempts_json TEXT NOT NULL
    CHECK (json_valid(model_attempts_json)),
  prompt_version INTEGER NOT NULL,
  repair_count INTEGER NOT NULL CHECK (repair_count IN (0, 1)),
  accepted_response_json TEXT NOT NULL
    CHECK (json_valid(accepted_response_json))
) STRICT;
```

- Bootstrap new databases with the complete schema and `PRAGMA user_version = 2`.
- Migrate writable v1 databases in one transaction by adding the entity role, creating `turn_artifacts`, and setting version 2.
- Reject versions above 2.
- Require exactly version 2 for read-only opening.
- Preserve M2 rows without fabricating artifacts.

**Step 5: Write failing atomic commit tests**

Assert:

1. `commitAcceptedTurn(draft, artifacts)` resolves disposition local keys to permanent IDs and returns/persists the `TurnArtifactRecord`;
2. `getTurnArtifact(turnId)` decodes and validates every JSON column;
3. a legacy/model-free turn may omit artifacts;
4. an injected `"artifacts"` write-stage failure rolls back the turn, state, outcome, links, and artifact;
5. a dangling disposition reference fails before the transaction and generates no permanent IDs.
6. a first visible player role is accepted, a second visible player lineage is rejected, and a later row for the same lineage preserves the role.

**Step 6: Implement artifact commit and read**

- Add `"artifacts"` to `beforeWriteStage`.
- Before calling `resolveAcceptedTurn`, validate artifact draft keys against the unallocated draft keys and artifact existing IDs against the target branch's effective visibility. This preserves the no-ID-allocation failure guarantee.
- Resolve disposition references after `resolveAcceptedTurn` using `CommittedTurn.keyMaps` and existing-visible IDs.
- Insert the artifact after links and before `COMMIT`.
- Return `artifact?: TurnArtifactRecord` on `CommittedTurn`.
- Add `getTurnArtifact(turnId): TurnArtifactRecord | undefined`.
- Preserve `role: "player_character"` automatically when a draft re-materializes that lineage, and reject a different player lineage while one is visible.
- Do not include artifacts in `acceptedOperations` or `ReconstructedState`.

**Step 7: Verify**

```bash
npx vitest run tests/kernel/schemas.test.ts tests/kernel/sqlite-world-ledger-schema.test.ts tests/kernel/commit-accepted-turn.test.ts
npm run typecheck
```

**Step 8: Review and commit**

```bash
git add src/kernel/types.ts src/kernel/schemas.ts src/kernel/sqlite-world-ledger.ts tests/kernel/schemas.test.ts tests/kernel/sqlite-world-ledger-schema.test.ts tests/kernel/commit-accepted-turn.test.ts
git commit -m "Add schema v2 referee persistence"
```

---

### Task 3: Define the referee response and implication compiler

**Files:**

- Create: `src/referee/types.ts`
- Create: `src/referee/schemas.ts`
- Create: `src/referee/compile-referee-proposal.ts`
- Create: `tests/referee/schemas.test.ts`
- Create: `tests/referee/compile-referee-proposal.test.ts`

**Step 1: Write failing response-schema tests**

Cover:

1. a minimal valid successful proposal;
2. every implication disposition;
3. nullable model fields normalizing to omitted kernel fields;
4. strict rejection of unknown properties;
5. blank narration, attempt, implication, or reason;
6. duplicate implication target keys;
7. a `narrationBinding.resolution` mismatch;
8. a `narrationBinding.resultingEventKeys` mismatch;
9. a failed or costly outcome without cited obstructing claims;
10. each disposition targeting the wrong claim/entity kind or targeting a record when none is allowed;
11. an interpretation that references an entity ID absent from branch context.
12. the first turn pointing `playerCharacterEntity` at its one draft player role and later turns pointing it at the one visible existing player entity.

**Step 2: Run and confirm RED**

```bash
npx vitest run tests/referee/schemas.test.ts tests/referee/compile-referee-proposal.test.ts
```

Expected: `src/referee/` does not exist.

**Step 3: Add the strict model response schema**

- Define the model-facing nullable variants in `src/referee/schemas.ts`.
- Generate and export the response format with `zodTextFormat(refereeTurnProposalSchema, "referee_turn")` from the installed OpenAI SDK, then pass its enumerable JSON-schema fields through the provider-neutral `ModelRequest`.
- Recursively assert in tests that the generated schema contains no `oneOf`, every object has `additionalProperties: false`, and every object's `required` set exactly matches its property keys. `anyOf` is permitted for discriminated unions.
- Keep server-owned scope/head/input fields out of the schema.

**Step 4: Add compilation and semantic validation**

Implement:

```ts
compileRefereeProposal({
  proposal,
  worldId,
  branchId,
  expectedHeadTurnId,
  playerInput,
  visibleRecords: {
    entities,
    claims,
    obligations,
    events,
  },
}):
  | {
      status: "accepted";
      draft: AcceptedTurnDraft;
      implicationDispositions: ImplicationDispositionDraft[];
      validationResults: ValidationResult[];
      lockedPayload: JsonValue;
    }
  | {
      status: "narration_invalid";
      draft: AcceptedTurnDraft;
      implicationDispositions: ImplicationDispositionDraft[];
      validationResults: ValidationResult[];
      lockedPayload: JsonValue;
      issues: ValidationIssue[];
    }
  | {
      status: "invalid";
      issues: ValidationIssue[];
    };
```

The compiler:

- strips model-side `null` fields;
- builds the existing `AcceptedTurnDraft`;
- parses it through `acceptedTurnDraftSchema`;
- applies the disposition table above;
- requires `fails` and `succeeds_with_cost` to cite at least one obstructing claim;
- rejects any unrecognized existing entity, claim, obligation, or event reference before commit;
- rejects a branch-local entity lineage reference that is not visible;
- requires `playerCharacterEntity` to identify the sole visible player role, or the sole draft player role when none is yet visible;
- rejects a new confirmed world claim when it has the same structured subject and `relationKey` as a visible confirmed claim but a different structured object;
- rejects more than 64 combined new records, transitions, and causal links as pathological output, while emitting only a nonblocking quality warning above the normal soft budget of 12;
- after all non-narration checks pass, compares narration binding with the exact outcome resolution and resulting-event key set;
- returns `narration_invalid` only when those binding checks are the sole blocking issues;
- builds `lockedPayload` by canonicalizing every proposal field except `narration` and `narrationBinding`;
- emits stable issue codes and concise messages suitable for a repair prompt.

This is structural/contract validation, not a symbolic story reasoner. Do not attempt to prove prose psychology, hidden-information leakage, or literary quality.

Tests for `narration_invalid` must prove the result still exposes the already-validated draft and locked payload. Repair comparison tests change each protected top-level area—interpretation, implications, mutations, and outcome—and assert every change is rejected.

**Step 5: Verify**

```bash
npx vitest run tests/referee/schemas.test.ts tests/referee/compile-referee-proposal.test.ts
npm run typecheck
```

**Step 6: Review and commit**

```bash
git add src/referee/types.ts src/referee/schemas.ts src/referee/compile-referee-proposal.ts tests/referee/schemas.test.ts tests/referee/compile-referee-proposal.test.ts
git commit -m "Compile structured referee proposals"
```

---

### Task 4: Compile the Milestone 3 evidence packet and referee prompt

**Files:**

- Create: `src/referee/compile-referee-context.ts`
- Create: `src/referee/build-referee-request.ts`
- Create: `tests/referee/compile-referee-context.test.ts`
- Create: `tests/referee/build-referee-request.test.ts`

**Step 1: Write failing context tests**

Assert:

1. the packet contains the complete authored nucleus and immutable rules;
2. it contains all currently reconstructed entities, claims, obligations, recent events, typed links, and outcomes;
3. hidden claims are available to the referee but explicitly marked hidden;
4. inherited branch records appear once;
5. empty state compiles successfully;
6. `contextSelection.included` lists every seed/state record with a reason;
7. `omitted` is exactly empty for the M3 full-state strategy;
8. the token estimate is deterministic.

Estimate prompt tokens as `Math.ceil(JSON.stringify(packet).length / 4)`. Treat this as a diagnostic estimate, not provider billing.

**Step 2: Write failing request tests**

Assert the instructions:

- state that intent is not outcome and implications are proposals;
- encode the fiction-first covenant;
- forbid obstacles, costs, and complications without cited claims;
- require memories to begin as beliefs unless corroborated;
- require confirmed-canon contradictions to be rejected rather than overwritten;
- require future-constraining details to persist and incidental color to remain ephemeral;
- identify and reuse the sole stable player-character entity when one exists, otherwise require exactly one draft player entity on the first accepted turn;
- require existing IDs and local draft keys exactly as provided;
- bind narration to the authoritative outcome;
- request the exported `refereeTurnResponseFormat` through `responseFormat`.

The user message contains the evidence packet and current player input, not a transcript-only narration prompt.

**Step 3: Run and confirm RED**

```bash
npx vitest run tests/referee/compile-referee-context.test.ts tests/referee/build-referee-request.test.ts
```

**Step 4: Implement the context and request builders**

- Serialize compact records without renaming their IDs.
- Have the service read artifacts for the last eight effective turns, then call `compileRefereeContext({ seed, state, recentArtifacts })`; model-free legacy turns simply contribute no narration.
- Give each causal link a stable synthetic evidence ID of `fromEventId:type:toEventId`.
- Include all first-class state records for M3. Do not add ranking or truncate authoritative state.
- Label the seed and each state category so model citations are unambiguous.
- Send exactly one user message and the strict response schema.

**Step 5: Verify**

```bash
npx vitest run tests/referee/compile-referee-context.test.ts tests/referee/build-referee-request.test.ts
npm run typecheck
```

**Step 6: Review and commit**

```bash
git add src/referee/compile-referee-context.ts src/referee/build-referee-request.ts tests/referee/compile-referee-context.test.ts tests/referee/build-referee-request.test.ts
git commit -m "Compile referee evidence and instructions"
```

---

### Task 5: Expose safe local branch commit context

**Files:**

- Modify: `src/kernel/types.ts`
- Modify: `src/kernel/schemas.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Create: `tests/kernel/branch-commit-context.test.ts`

**Step 1: Write the failing branch-head tests**

Cover:

1. a new root branch returns `{ headTurnId: null, nextOrdinal: 1 }`;
2. after a local turn it returns that turn and ordinal 2;
3. a child fork that inherits parent history still returns a null local head and ordinal 1;
4. a child after its first local turn returns the child turn, not the inherited parent turn;
5. wrong-world and missing-branch lookups fail.

**Step 2: Run and confirm RED**

```bash
npx vitest run tests/kernel/branch-commit-context.test.ts
```

**Step 3: Implement the narrow API**

Add:

```ts
getBranchCommitContext(input: {
  worldId: string;
  branchId: string;
}): {
  headTurnId: string | null;
  nextOrdinal: number;
};
```

Validate branch ownership and read only branch-local turns. Do not infer the commit head from `reconstruct()`, because inherited turns do not occupy child-local ordinals.

**Step 4: Verify**

```bash
npx vitest run tests/kernel/branch-commit-context.test.ts tests/kernel/branching.test.ts
npm run typecheck
```

**Step 5: Review and commit**

```bash
git add src/kernel/types.ts src/kernel/schemas.ts src/kernel/sqlite-world-ledger.ts tests/kernel/branch-commit-context.test.ts
git commit -m "Expose branch-local commit context"
```

---

### Task 6: Resolve and repair one ordinary referee turn

**Files:**

- Create: `src/referee/referee-turn-service.ts`
- Create: `tests/referee/referee-turn-service.test.ts`

**Step 1: Write failing service tests**

Use `ScriptedModelClient`, a temporary SQLite database, a fixed clock, and deterministic IDs. Cover:

1. **One-call happy path:** one valid first proposal establishes the sole player-character role, commits once, returns narration after commit, and stores state, outcome, dispositions, evidence selection, validation results, accepted response, and model metadata.
2. **Unobstructed action:** an unlocked action succeeds with no invented obstructing claim or cost.
3. **Provisional implication:** ordinary input creates a provisional world claim and its matching disposition.
4. **Believed memory:** ordinary input reuses the visible player-character entity and persists a holder-scoped belief, not confirmed world truth.
5. **Disputed implication:** a claim and disposition both persist as disputed.
6. **Confirmed implication:** a compatible local fact persists as confirmed without an arbitrary cost.
7. **Rejected implication:** an assertion contradicting an immutable rule creates no false claim and records `rejected_assertion`.
8. **Malformed first response:** exact parse/schema issues are supplied to one full repair call; a valid second response commits with `repairCount: 1`.
9. **Narration mismatch:** the first structurally valid outcome/mutations are locked; the second full-schema response may change only narration and narration binding. Any other change rejects the repair and commits nothing.
10. **Bounded failure:** two invalid responses make exactly two calls and commit nothing.
11. **Stale head:** a head change before commit surfaces a retryable error and never returns narration.
12. **Child branch:** an inherited child turn uses its null local commit head, reuses the inherited player lineage, and commits successfully; a child forked before the first player turn establishes its own role without seeing the abandoned lineage.

For the five implication dispositions required by the milestone—provisional, belief, disputed, confirmed, rejected—assert both the artifact disposition and the actual claim/entity mutation. Do not infer behavior by searching prose.

**Step 2: Run and confirm RED**

```bash
npx vitest run tests/referee/referee-turn-service.test.ts
```

**Step 3: Implement the service**

Expose:

```ts
class RefereeTurnService {
  constructor(model: ModelClient, ledger: SqliteWorldLedger);

  play(input: {
    seed: WorldSeed;
    worldId: string;
    branchId: string;
    playerInput: string;
  }): Promise<{
    committed: CommittedTurn;
    narration: string;
    implications: ImplicationDispositionRecord[];
  }>;
}
```

Algorithm:

1. trim and reject blank input;
2. verify the world seed ID/version matches the ledger world;
3. reconstruct authoritative effective state;
4. read branch-local commit context;
5. compile context and the first structured request;
6. call the model and JSON-parse/Zod-parse the response;
7. compile the proposal to an accepted turn draft;
8. if invalid, make exactly one repair request containing stable issue codes and messages;
9. if compilation returned `narration_invalid`, retain its validated draft and canonical `lockedPayload`; require the repair to compile successfully and reject it unless its canonical locked payload is byte-identical;
10. build artifacts from the accepted response and all attempt metadata;
11. call `commitAcceptedTurn(draft, artifacts)` once;
12. return narration only from the committed artifact.

Define a typed `RefereeTurnError` with `kind`:

```text
invalid_model_response
repair_failed
stale_branch
authoritative_state_unavailable
```

The error includes safe validation summaries and preserves `playerInput` for caller retry. It never includes an API key or private reasoning.

**Step 4: Verify**

```bash
npx vitest run tests/referee/referee-turn-service.test.ts
npm test
npm run typecheck
```

**Step 5: Review and commit**

```bash
git add src/referee/referee-turn-service.ts tests/referee/referee-turn-service.test.ts
git commit -m "Resolve ordinary turns through the world kernel"
```

---

### Task 7: Add the natural-language kernel developer loop

**Files:**

- Create: `src/cli/play-kernel.ts`
- Create: `tests/cli/play-kernel.test.ts`
- Modify: `package.json`
- Modify: `README.md`

**Step 1: Write failing CLI tests**

Extract and test `runKernelPlay` with injected streams, model, ledger path, and environment. Cover:

1. a new session creates a world/root branch, prints title/opening/world ID/branch ID, accepts prose, and prints committed narration;
2. each invocation deliberately creates a new world/root branch; save/resume remains Milestone 5;
3. blank lines do not call the model;
4. EOF exits cleanly without requiring `:quit`;
5. a failed turn prints a retryable error, commits nothing, and continues reading;
6. no slash-command instructions are printed or parsed;
7. the CLI supplies `gpt-5.6-luna` when `WORLD_ENGINE_MODEL` is absent and honors an explicit override.

**Step 2: Run and confirm RED**

```bash
npx vitest run tests/cli/play-kernel.test.ts
```

**Step 3: Implement the CLI**

Add:

```json
"kernel:play": "tsx src/cli/play-kernel.ts"
```

Export a pure `resolveKernelModelEnv(env)` helper that copies the supplied environment and fills only a missing `WORLD_ENGINE_MODEL` with `gpt-5.6-luna`; pass that result to `OpenAIModelClient.fromEnv`. This keeps the existing model client's explicit-environment contract and baseline behavior unchanged while making the kernel CLI default directly testable.

Defaults:

```text
world seed: src/worlds/salt-archive.json
database: .world-engine/kernel.sqlite
model: gpt-5.6-luna
```

Supported developer arguments:

```text
--world-file PATH
--db PATH
```

Use an async readline iterator so EOF ends the session. Create the database parent directory. On service failure, print the safe error plus the original input and continue. Never print uncommitted narration.

**Step 4: Update the README**

- Change the project status to Milestone 3 playable.
- Document `npm run kernel:play`.
- State that input is unrestricted prose and EOF/Ctrl-D exits the local developer loop.
- Document the SQLite path and that every M3 CLI invocation starts a fresh branch; save/resume arrives in Milestone 5.
- State that `gpt-5.6-luna` is the default for this loop and can be overridden.
- Keep the transcript baseline documented as the comparison control.
- Describe the one-call ordinary path and one bounded repair.

**Step 5: Verify**

```bash
npx vitest run tests/cli/play-kernel.test.ts
npm test
npm run typecheck
npm run build
```

**Step 6: Review and commit**

```bash
git add src/cli/play-kernel.ts tests/cli/play-kernel.test.ts package.json README.md
git commit -m "Add the playable kernel referee loop"
```

---

### Task 8: Whole-range review and live `gpt-5.6-luna` smoke

**Files:**

- Modify only files required by verified review findings.

**Step 1: Review the full Milestone 3 range**

Diff from the commit before Task 1 through `HEAD`. Check:

- the five required implication dispositions persist consistently;
- no path shows narration before commit;
- repair count cannot exceed one;
- narration repair cannot mutate locked outcome/state;
- child branches use local heads;
- v1 migration preserves old rows;
- artifact failure rolls back all writes;
- the baseline remains behaviorally unchanged;
- no M4/M5 subsystem leaked into the diff.

Run an independent spec and code-quality review. Fix Critical and Important findings test-first. Commit each coherent fix separately.

**Step 2: Run the full local gate from a clean tree**

```bash
npm test
npm run typecheck
npm run build
git diff --check
git status --short --branch
```

Expected: all tests pass, typecheck/build succeed, no whitespace errors, and no uncommitted changes.

**Step 3: Run one live non-interactive smoke with the real model**

Source `.env` without printing it, force `WORLD_ENGINE_MODEL=gpt-5.6-luna`, use a fresh temporary database, and feed one ordinary implicit-history input through the same `RefereeTurnService` used by the CLI:

```text
I check the hidden compartment my father showed me when I was a child.
```

Verify:

- the provider metadata reports `gpt-5.6-luna`;
- the turn commits;
- narration is nonblank and bound to the persisted resolution;
- at least one implication disposition is present;
- any memory claim is a belief unless corroborated;
- reconstruction succeeds after closing and reopening the database.

Do not commit the temporary database or smoke output. If the provider rejects the model name, report the exact provider error and do not silently substitute another model.

**Step 4: Final checkpoint**

If the smoke reveals a product defect, add a deterministic scripted regression test, fix it, rerun the complete local gate and smoke, then commit the fix with a specific message. Do not push.

---

## Milestone 3 done criteria

- Ordinary natural-language play can introduce provisional, believed, disputed, confirmed, and rejected implications without a mode switch.
- One normal turn uses one structured `gpt-5.6-luna` call.
- Invalid output or narration binding gets at most one repair attempt.
- A valid structured outcome cannot be changed by narration repair.
- State, outcome, narration, implication dispositions, context selection, validations, and model metadata commit atomically.
- Failed turns expose no narration and leave the ledger unchanged.
- Root and forked branches commit against their correct local heads.
- Existing schema-v1 ledgers migrate safely to version 2.
- Deterministic reconstruction never calls a model and remains independent of artifacts.
- The transcript-only baseline still runs as the evaluation control.
- Full tests, typecheck, build, diff check, independent review, and one live `gpt-5.6-luna` smoke all pass.
