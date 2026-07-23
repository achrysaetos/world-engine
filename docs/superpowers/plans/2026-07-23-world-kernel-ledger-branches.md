# World Kernel Ledger and Branches Implementation Plan

> **For Codex:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task on `master`, with superpowers:test-driven-development for every behavior change and an independent review before each task commit.

**Goal:** Add a model-free SQLite world ledger whose accepted turns commit atomically, reconstruct deterministically, preserve typed causes, and support branch-isolated undo-by-fork.

**Architecture:** Keep the existing transcript-only baseline unchanged. Add an isolated `src/kernel/` package centered on one `SqliteWorldLedger` adapter using built-in `node:sqlite`. Each accepted turn stores immutable first-class records plus an immutable `acceptedOperations` replay payload. Reconstruction walks the effective branch history and reapplies those operations without a model or snapshot. Branches are copy-on-write lineage records; a child replays only the parent prefix at its fork point and never copies or mutates ancestor rows.

**Tech Stack:** TypeScript, Zod 4, Node.js built-in `node:sqlite` `DatabaseSync`, Vitest, `crypto.randomUUID`

**Runtime decision:** `node:sqlite` became available without `--experimental-sqlite` in Node 22.13.0, although it remains marked experimental in the Node 22 line. Raise the project runtime floor to Node `>=22.13.0`, confine all SQLite calls to `SqliteWorldLedger`, and add no ORM or native SQLite dependency.

**Milestone boundary:** This plan implements Milestone 2 only. It does not add model calls, narration, intent or implication compilation, semantic review, knowledge-scoped query views, trigger evaluation, scheduling, retrieval, a player journal, Shape World, or a player-facing Why view.

---

## Domain decisions shared by every task

Use caller-local keys in drafts and allocate permanent UUIDs only after the complete draft passes schema and reference validation. A reference is either an already-persisted visible ID or a key declared in the same draft:

```ts
const recordReferenceSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("existing"), id: z.string().min(1) }),
  z.object({ source: z.literal("draft"), key: z.string().min(1) }),
]);
```

An accepted turn draft contains:

```ts
type AcceptedTurnDraft = {
  worldId: string;
  branchId: string;
  expectedHeadTurnId: string | null;
  playerInput: string;
  events: EventDraft[];
  entities: EntityDraft[];
  claims: ClaimDraft[];
  claimTransitions: ClaimTransitionDraft[];
  obligations: ObligationDraft[];
  obligationTransitions: ObligationTransitionDraft[];
  eventLinks: EventLinkDraft[];
  outcome: OutcomeDraft;
};
```

Rules for draft references:

- Every draft key is unique within its record kind.
- A draft entity declares its lineage as either `{ source: "new" }` or `{ source: "existing", entityId }`. The service allocates a lineage ID for `new`; `existing` must name an entity visible in the target branch's effective history and reuses that entity's lineage ID. Callers never supply raw lineage IDs.
- A draft entity points to the draft event that introduces its branch-local row.
- Event participants, locations, claims, and obligations may reference visible existing entities or entities declared in the same draft.
- A causal link's explained event (`from`) is declared in the current draft. Its cause (`to`) is either a visible earlier event or an event earlier in the same draft array.
- Outcome evidence may reference visible claims or claims in the current draft. Resulting events are declared in the current draft.
- Transitions may target visible existing records or records declared in the current draft.
- Every transition's causal event reference must resolve to a visible earlier event or an event declared in the current draft.
- Existing references must occur in the target branch's effective history; sibling and descendant references are rejected.
- The service supplies `worldId`, `branchId`, `turnId`, permanent IDs, and commit timestamps. Drafts cannot override them.

Persist these replay operations after resolving references:

```ts
type AcceptedOperation =
  | { kind: "put_entity"; entity: EntityRecord }
  | { kind: "put_claim"; claim: ClaimRecord }
  | {
      kind: "transition_claim";
      claimId: string;
      status: ClaimStatus;
      causedByEventId: string;
      validUntilEventId?: string;
    }
  | { kind: "put_obligation"; obligation: ObligationRecord }
  | {
      kind: "transition_obligation";
      obligationId: string;
      status: ObligationStatus;
      causedByEventId: string;
    };
```

Events, event links, and outcomes are immutable first-class records associated with the accepted turn, so they are loaded with the turn during replay rather than duplicated as state operations.
Every transition names the visible event that caused the status change. A transition may cite an earlier visible event or an event in the current draft; a claim's `validUntilEventId`, when present, must equal that causal event.

Branch ordering is deterministic:

- `turns.ordinal` is branch-local and starts at 1.
- Effective history is parent prefix followed by child-local turns.
- A fork point is inclusive: a child inherits through `forkedFromTurnId`.
- A child with no fork turn inherits the parent's world-at-origin before any accepted turn. This is required to undo the first turn.
- `throughTurnId` returns the effective-history prefix ending at that turn.

Reconstructed state contains ordered accepted turns, immutable events/outcomes/links, the latest entity row per `lineageId`, and claims/obligations after replaying transitions. It includes invalidated or resolved records with their effective status so the developer inspector can explain history; later player-facing views will filter them.

---

### Task 1: Define and validate the compact ledger contracts

**Files:**

- Create: `src/kernel/types.ts`
- Create: `src/kernel/schemas.ts`
- Create: `tests/kernel/schemas.test.ts`

**Step 1: Write the failing schema tests**

Cover:

1. a minimal valid `AcceptedTurnDraft`;
2. all six entity kinds and the three compact obligation kinds;
3. world claims versus holder-required belief claims;
4. kind-specific obligation status and payload validation;
5. duplicate local keys;
6. blank IDs, text, and player input;
7. malformed causal link and outcome references;
8. an unknown field rejected by strict object schemas;
9. a claim or obligation transition without a causal event.

Use fixed test values such as `world-1`, `branch-1`, `event-opened`, and `claim-unlocked`; do not generate UUIDs in schema tests.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/schemas.test.ts
```

Expected: FAIL because `src/kernel/schemas.ts` does not exist.

**Step 3: Add the public types**

Define:

- `WorldRecord`, `BranchRecord`, and `AcceptedTurnRecord`;
- `EntityRecord`, `ClaimRecord`, the obligation envelope and discriminated payloads;
- `EventRecord`, `EventLinkRecord`, and `OutcomeRecord`;
- draft-local record and transition types;
- `AcceptedOperation`, `CommittedTurn`, `ReconstructedState`, and `BranchInspection`.

Keep the compact shapes aligned with section 9.1 of the approved design. Use `unknown` only for `ClaimRecord.object`; every other polymorphic payload must be discriminated and typed.

`EntityDraft` does not expose `lineageId`. It uses:

```ts
type EntityLineageDraft =
  | { source: "new" }
  | { source: "existing"; entityId: string };
```

The resolved `EntityRecord` always contains the permanent lineage ID.

`BranchRecord` uses:

```ts
type BranchRecord = {
  id: string;
  worldId: string;
  name: string;
  parentBranchId?: string;
  forkedFromTurnId?: string;
  createdAt: string;
};
```

The optional fork turn on a child means "fork from the world origin."

**Step 4: Add strict Zod schemas and cross-field validation**

Export `acceptedTurnDraftSchema` and schemas used when decoding stored JSON. Use `.strict()` on object schemas and `superRefine` for:

- belief claims requiring `holder`;
- world claims forbidding `holder`;
- `thread` requiring status `open | resolved | discarded`;
- `scheduled_effect` requiring status `pending | due | occurred | prevented`;
- `pressure` requiring status `active | resolved | collapsed`;
- unique draft keys within each record array;
- every draft-only reference pointing at a declared key of the correct kind;
- a draft causal target appearing earlier than its explained event.

Do not check database visibility here; that belongs in the ledger service.

**Step 5: Run the focused test and confirm GREEN**

Run:

```bash
npx vitest run tests/kernel/schemas.test.ts
```

Expected: PASS.

**Step 6: Commit**

```bash
git add src/kernel/types.ts src/kernel/schemas.ts tests/kernel/schemas.test.ts
git commit -m "Define compact world ledger contracts"
```

---

### Task 2: Bootstrap the SQLite ledger

**Files:**

- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `src/kernel/sqlite-world-ledger.ts`
- Create: `tests/kernel/sqlite-world-ledger-schema.test.ts`

**Step 1: Write the failing database bootstrap tests**

Use a fresh temporary directory for file-backed cases and `:memory:` for normal unit cases. Assert:

1. opening a new database creates schema version 1;
2. reopening the same database is idempotent;
3. a database with `PRAGMA user_version = 2` is rejected as newer than supported;
4. foreign-key enforcement rejects a deliberately dangling row inserted through a test-only raw database setup;
5. `close()` releases the file so it can be reopened;
6. read-only opening rejects a missing or uninitialized database without creating or migrating it.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/sqlite-world-ledger-schema.test.ts
```

Expected: FAIL because `SqliteWorldLedger` does not exist.

**Step 3: Raise the runtime floor**

Change:

```json
"node": ">=22.13.0"
```

Do not add a SQLite package.

**Step 4: Implement transactional schema version 1**

`SqliteWorldLedger` owns one `DatabaseSync`. On open:

```ts
database.exec("PRAGMA foreign_keys = ON");
database.exec("PRAGMA journal_mode = WAL");
database.exec("PRAGMA busy_timeout = 5000");
```

For `:memory:`, WAL may report `memory`; do not assert the journal mode in tests.

Create these `STRICT` tables:

```text
worlds
branches
turns
entities
claims
events
event_links
outcomes
obligations
snapshots
```

Required columns:

- `worlds`: `id`, seed ID/version, title, created timestamp.
- `branches`: `id`, world ID, nullable parent branch ID, nullable fork turn ID, name, created timestamp.
- `turns`: `id`, world ID, branch ID, branch-local ordinal, player input, committed timestamp, `accepted_operations_json`; unique `(branch_id, ordinal)`.
- `entities`, `claims`, `obligations`: the approved compact fields with JSON stored as validated text.
- `events`, `outcomes`: the approved first-class causal fields. Add a branch-turn-local `ordinal` to events so replay order is deterministic.
- `event_links`: only `from_event_id`, `to_event_id`, and typed relationship. Both endpoints are foreign keys; world, branch, and accepted-turn provenance are derived and validated through the explained `from` event. A link therefore traces to the turn that owns that explained event without duplicating branch columns.
- `snapshots`: world ID, branch ID, as-of turn ID, payload JSON, created timestamp; no production read or write path yet.

Add indexes for:

- `(world_id, branch_id)` on every table that physically stores branch-scoped records: `turns`, `entities`, `claims`, `events`, `outcomes`, `obligations`, and `snapshots`;
- `turns(branch_id, ordinal)`;
- `entities(lineage_id)`;
- `events(turn_id)`;
- `event_links(to_event_id)`;
- `obligations(branch_id, kind)`.

The `status` stored on a claim or obligation row is its creation status. Later branch-safe transitions live in immutable turn operations, and all effective-state consumers must use reconstruction. Do not expose a raw status-query API or treat the compact tables as current-state projections.

Apply the migration in:

```text
BEGIN IMMEDIATE
→ create schema and indexes
→ PRAGMA user_version = 1
→ COMMIT
```

Roll back on any failure. Reject `user_version > 1`. Do not add a migration framework.

Support two explicit open modes:

```ts
type LedgerOpenMode = "read-write" | "read-only";
```

`read-write` is the default and performs bootstrap. `read-only` opens an existing file with `DatabaseSync`'s read-only option, skips WAL, busy-timeout, and every migration/write statement, verifies `user_version === 1`, and fails if the database is absent or uninitialized. `PRAGMA foreign_keys = ON` may still be set for the read-only connection because it changes connection behavior rather than stored state.

**Step 5: Run the focused test and confirm GREEN**

Run:

```bash
npx vitest run tests/kernel/sqlite-world-ledger-schema.test.ts
```

Expected: PASS.

**Step 6: Run type checking**

Run:

```bash
npm run typecheck
```

Expected: PASS on Node's `DatabaseSync` typings.

**Step 7: Commit**

```bash
git add package.json package-lock.json src/kernel/sqlite-world-ledger.ts tests/kernel/sqlite-world-ledger-schema.test.ts
git commit -m "Bootstrap the SQLite world ledger"
```

---

### Task 3: Create worlds and root branches atomically

**Files:**

- Modify: `src/kernel/types.ts`
- Modify: `src/kernel/schemas.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Create: `tests/kernel/world-lifecycle.test.ts`

**Step 1: Write the failing lifecycle tests**

Test `createWorld` with an injected clock and ID generator:

```ts
const created = ledger.createWorld({
  seedId: "salt-archive",
  seedVersion: 1,
  title: "The Salt Archive",
  rootBranchName: "main",
});
```

Assert:

- the world and root branch are both persisted;
- the root branch has no parent or fork turn;
- both records use the injected timestamp and deterministic IDs;
- a failure while inserting the branch rolls back the world row;
- blank inputs fail before opening a transaction.

Expose narrow read methods `getWorld(worldId)` and `getBranch(branchId)` for tests, CLI inspection, and future services. Return parsed records, not raw database rows.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/world-lifecycle.test.ts
```

Expected: FAIL because `createWorld` and the read methods do not exist.

**Step 3: Implement the transaction**

Add injectable defaults:

```ts
type LedgerOptions = {
  now?: () => string;
  generateId?: () => string;
};
```

`createWorld` validates first, allocates the two IDs second, then writes both rows inside `BEGIN IMMEDIATE`. The method returns fully parsed `world` and `rootBranch` records. Duplicate or foreign-key failures must roll back.

**Step 4: Run the focused and regression tests**

Run:

```bash
npx vitest run tests/kernel/world-lifecycle.test.ts tests/kernel/sqlite-world-ledger-schema.test.ts
```

Expected: PASS.

**Step 5: Commit**

```bash
git add src/kernel/types.ts src/kernel/schemas.ts src/kernel/sqlite-world-ledger.ts tests/kernel/world-lifecycle.test.ts
git commit -m "Create ledger worlds and root branches"
```

---

### Task 4: Commit locked outcomes and records atomically

**Files:**

- Modify: `src/kernel/sqlite-world-ledger.ts`
- Create: `src/kernel/resolve-accepted-turn.ts`
- Create: `tests/kernel/commit-accepted-turn.test.ts`

**Step 1: Write the failing commit tests**

Build one draft containing:

- an event for opening a compartment;
- a materialized object entity introduced by that event;
- one confirmed player-known world claim;
- one open optional thread obligation;
- an outcome that succeeds and names its resulting event.

Assert:

1. permanent IDs are assigned after validation and returned in per-kind key maps;
2. turn, outcome, event, entity, claim, and obligation share the correct world/branch/turn provenance;
3. the outcome is one-to-one with the accepted turn;
4. the stored `accepted_operations_json` parses through `acceptedOperationSchema`;
5. the next turn gets ordinal 2;
6. a stale `expectedHeadTurnId` is rejected;
7. a missing/sibling existing reference is rejected;
8. an entity overlay cannot reuse a raw, unknown, sibling, or descendant lineage; it must cite a visible entity row;
9. duplicate and dangling references commit nothing;
10. a transition without a visible causal event is rejected;
11. a causal link to a later same-turn event is rejected;
12. an injected failure on the final event-link insert rolls back the turn and every earlier insert.

Use a narrow test-only failure hook in `LedgerOptions`:

```ts
beforeWriteStage?: (
  stage: "turn" | "events" | "entities" | "claims" | "obligations" | "outcome" | "links",
) => void;
```

Do not expose raw SQL or mutation repositories publicly.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/commit-accepted-turn.test.ts
```

Expected: FAIL because `commitAcceptedTurn` does not exist.

**Step 3: Resolve and validate a complete accepted turn**

In `resolve-accepted-turn.ts`:

1. parse the draft with Zod;
2. load the branch and its effective visible IDs;
3. verify `worldId`, branch world, and the expected head;
4. validate all existing references against that branch's effective history;
5. allocate permanent IDs for turn, outcome, every draft-keyed record, and every new entity lineage;
6. resolve local/existing references;
7. produce permanent first-class records and accepted operations;
8. parse the resolved payload through stored-record schemas before SQL.

This module is deterministic except for the supplied IDs and timestamp. It never calls a model.

**Step 4: Implement the write transaction**

`commitAcceptedTurn` validates and resolves before `BEGIN IMMEDIATE`, then rechecks the head inside the transaction. Insert in dependency order:

```text
turn
→ events
→ entities
→ claims
→ obligations
→ outcome
→ event links
```

Commit only after every write succeeds. Roll back and rethrow on every error.

No public update or delete method may exist for turns, events, links, or outcomes.

**Step 5: Run the focused tests and confirm GREEN**

Run:

```bash
npx vitest run tests/kernel/commit-accepted-turn.test.ts tests/kernel/world-lifecycle.test.ts
```

Expected: PASS.

**Step 6: Commit**

```bash
git add src/kernel/sqlite-world-ledger.ts src/kernel/resolve-accepted-turn.ts tests/kernel/commit-accepted-turn.test.ts
git commit -m "Commit accepted world turns atomically"
```

---

### Task 5: Reconstruct root-branch state from accepted turns

**Files:**

- Create: `src/kernel/reconstruct-state.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Create: `tests/kernel/reconstruct-state.test.ts`

**Step 1: Write the failing reconstruction tests**

Commit three root turns that:

1. introduce Mara and a provisional claim;
2. add a later Mara entity row with the same `lineageId`, confirm the claim, and create a pressure;
3. resolve the pressure and add a later event linked `enabled_by` the first event.

Assert:

- reconstructing twice yields structural equality;
- no clock, ID generator, model, or snapshot is consulted;
- the latest entity row wins by `lineageId`;
- claim and obligation transitions reproduce their effective statuses;
- every transition preserves the ID of the visible event that caused it;
- events, links, outcomes, and turns remain ordered and immutable;
- `throughTurnId` excludes all later operations and records;
- an unknown or non-visible cutoff turn is rejected;
- corrupt stored operation JSON fails closed with the turn ID in the error.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/reconstruct-state.test.ts
```

Expected: FAIL because reconstruction does not exist.

**Step 3: Implement pure replay**

`reconstruct-state.ts` exports a pure function:

```ts
function replayAcceptedTurns(turns: StoredAcceptedTurn[]): ReconstructedState;
```

For each turn:

- parse `acceptedOperations`;
- append its immutable events/outcome/links;
- replace the effective entity map entry keyed by `lineageId`;
- add claims and obligations keyed by stable record ID;
- apply transitions only to records already visible in the replay;
- throw on missing transition targets or conflicting immutable IDs.

Sort output arrays by effective turn order and operation order, never object-key or wall-clock order.

**Step 4: Load a root history and optional cutoff**

Add:

```ts
ledger.reconstruct({
  worldId,
  branchId,
  throughTurnId?,
}): ReconstructedState
```

For this task, support the root branch. Load turns by ordinal with their first-class records, parse every JSON field with Zod, apply the optional inclusive cutoff, then call pure replay. Ignore the `snapshots` table completely.

**Step 5: Run the focused test and confirm GREEN**

Run:

```bash
npx vitest run tests/kernel/reconstruct-state.test.ts
```

Expected: PASS.

**Step 6: Commit**

```bash
git add src/kernel/reconstruct-state.ts src/kernel/sqlite-world-ledger.ts tests/kernel/reconstruct-state.test.ts
git commit -m "Reconstruct accepted world state deterministically"
```

---

### Task 6: Add copy-on-write branches and undo-by-fork

**Files:**

- Modify: `src/kernel/types.ts`
- Modify: `src/kernel/schemas.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Modify: `src/kernel/reconstruct-state.ts`
- Create: `tests/kernel/branching.test.ts`

**Step 1: Write the failing branch tests**

Cover:

1. root turns 1–3; a child forked through root turn 1 inherits turn 1 but not 2–3;
2. the child commits a different local turn 1;
3. child reconstruction is root prefix then child history;
4. root reconstruction remains unchanged;
5. a sibling never sees child records;
6. a child entity overlay identified through Mara's visible entity row changes only the child's effective Mara;
7. a sibling, descendant, or unknown entity cannot supply lineage to an overlay;
8. a parent transition after the fork does not affect the child;
9. a fork through an effective inherited turn works;
10. a fork through a sibling, descendant, other-world, or unknown turn is rejected;
11. `forkBeforeTurn` undoes root turn 2 by forking through root turn 1;
12. undoing the first effective turn creates a child with no fork turn and an empty inherited history;
13. branch lineage is returned root-to-leaf.

**Step 2: Run the focused test and confirm RED**

Run:

```bash
npx vitest run tests/kernel/branching.test.ts
```

Expected: FAIL because forking and branch-aware replay do not exist.

**Step 3: Implement branch creation**

Add:

```ts
ledger.forkBranch({
  worldId,
  sourceBranchId,
  throughTurnId,
  name,
}): BranchRecord
```

`throughTurnId` is `string | null`; null means world origin. Validate the turn against the source branch's effective history. Insert only one child branch row in a transaction. Do not copy records.

Add:

```ts
ledger.forkBeforeTurn({
  worldId,
  sourceBranchId,
  turnId,
  name,
}): BranchRecord
```

Find the target in effective history and delegate to `forkBranch` with its predecessor or null.

**Step 4: Generalize effective-history loading**

Recursively load:

```text
effective(parent) through child's fork turn
→ append child-local turns by ordinal
```

Reject cycles, missing parents, mismatched worlds, and fork points absent from the parent's effective history. `throughTurnId` on the target branch applies after building this effective sequence.

`commitAcceptedTurn` uses only the target branch's local head for optimistic append control:

- `expectedHeadTurnId` is the latest local turn ID, or null if the branch has no local turns;
- inherited turns do not consume child-local ordinals;
- all existing-reference checks use the complete effective history.

**Step 5: Run the focused and reconstruction tests**

Run:

```bash
npx vitest run tests/kernel/branching.test.ts tests/kernel/reconstruct-state.test.ts tests/kernel/commit-accepted-turn.test.ts
```

Expected: PASS.

**Step 6: Commit**

```bash
git add src/kernel/types.ts src/kernel/schemas.ts src/kernel/sqlite-world-ledger.ts src/kernel/reconstruct-state.ts tests/kernel/branching.test.ts
git commit -m "Add branch-isolated world history forks"
```

---

### Task 7: Add the minimal developer inspector

**Files:**

- Create: `src/kernel/inspect-branch.ts`
- Modify: `src/kernel/sqlite-world-ledger.ts`
- Create: `src/cli/inspect-kernel.ts`
- Modify: `package.json`
- Create: `tests/kernel/inspect-branch.test.ts`
- Create: `tests/cli/inspect-kernel.test.ts`

**Step 1: Write the failing inspector tests**

Given a preparation event, a later outcome event, and an `enabled_by` link, assert `inspectBranch` returns:

- world and root-to-leaf branch lineage;
- the optional inclusive cutoff;
- ordered accepted turns and their operation provenance;
- transition operations paired with their causal events;
- effective entities, claims, and obligations;
- outcomes and resulting events;
- each typed causal link with its explained event and earlier cause resolved;
- no private reasoning field.

Also assert an impossible stored causal direction fails inspection instead of being silently displayed.

For the CLI, extract a testable `runInspectKernel(argv, stdout)` function. Test required `--world` and `--branch`, optional `--db` and `--through`, JSON output, unknown arguments, and ledger closure in a `finally` block. Verify that the CLI opens the ledger read-only: it must reject a missing database without creating it, and inspecting an existing database must leave its contents unchanged.

**Step 2: Run the focused tests and confirm RED**

Run:

```bash
npx vitest run tests/kernel/inspect-branch.test.ts tests/cli/inspect-kernel.test.ts
```

Expected: FAIL because the inspector modules do not exist.

**Step 3: Implement the developer read model**

Compose inspection from `reconstruct`; do not create a second reconstruction path. Resolve event links only against visible events and verify the cause occurs earlier in effective turn/event order.

This is an all-state developer surface. It deliberately does not enforce player disclosure filters, which arrive in Milestone 4.

**Step 4: Implement the CLI**

Default database path:

```text
.world-engine/kernel.sqlite
```

Add:

```json
"kernel:inspect": "tsx src/cli/inspect-kernel.ts"
```

The CLI prints stable, two-space-indented JSON and a final newline. It opens the database in `read-only` mode, performs no writes or migrations, and never loads API keys or a model.

**Step 5: Run focused tests and confirm GREEN**

Run:

```bash
npx vitest run tests/kernel/inspect-branch.test.ts tests/cli/inspect-kernel.test.ts
```

Expected: PASS.

**Step 6: Commit**

```bash
git add src/kernel/inspect-branch.ts src/kernel/sqlite-world-ledger.ts src/cli/inspect-kernel.ts package.json tests/kernel/inspect-branch.test.ts tests/cli/inspect-kernel.test.ts
git commit -m "Add the world ledger developer inspector"
```

---

### Task 8: Document Milestone 2 and verify the complete repository

**Files:**

- Modify: `README.md`

**Step 1: Update the README**

Change the project status to say the baseline and compact ledger milestones exist. Document:

- Node `>=22.13.0`;
- the transcript baseline remains runnable;
- the kernel is model-free in Milestone 2;
- default SQLite location;
- how to run `kernel:inspect`;
- the copy-on-write fork and inclusive cutoff semantics;
- snapshots exist only as an unused cache table;
- Milestone 3 is the first point where normal player input drives the kernel.

Do not claim a playable kernel loop exists yet.

**Step 2: Run the complete verification suite**

Run:

```bash
npm test
npm run typecheck
npm run build
```

Expected:

- every baseline and kernel test passes;
- type checking exits 0;
- production compilation exits 0;
- no test makes a network request.

**Step 3: Inspect repository state**

Run:

```bash
git diff --check
git status --short
```

Expected: only the intended README change is uncommitted; runtime SQLite/WAL files remain under ignored `.world-engine/`.

**Step 4: Commit**

```bash
git add README.md
git commit -m "Document the compact world ledger milestone"
```

---

## Final Milestone 2 acceptance review

After Task 8:

1. Run an independent review over the full Milestone 2 commit range against the approved design and this plan.
2. Fix every Critical or Important issue with a failing regression test first.
3. Commit each coherent fix separately.
4. Re-run:

```bash
npm test
npm run typecheck
npm run build
git diff --check
git status --short --branch
```

5. Confirm the exit criterion with evidence:

- an accepted state reconstructs without a model or snapshot;
- every reconstructed record traces to an effective turn and branch;
- outcomes and typed causes remain immutable and inspectable;
- a rejected commit leaves no partial state;
- undo creates a branch and preserves the original history;
- root, child, and sibling state remain isolated;
- the baseline harness still passes unchanged.
