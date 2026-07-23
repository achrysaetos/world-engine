# World Engine

World Engine is an experimental text-first game. Milestone 3 is playable: the
kernel developer loop connects natural-language player input to the referee and
compact world ledger.

The transcript baseline remains runnable as the comparison control for
evaluation. The Milestone 2 ledger still persists and reconstructs world state;
Milestone 3 adds the playable referee loop on top of it.

## Requirements

- Node.js >=22.13.0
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

## Play the transcript baseline

```bash
npm run baseline
```

## Play the kernel loop

```bash
npm run kernel:play
```

Enter unrestricted prose for each player action. EOF / Ctrl-D exits the local
developer loop; there are no slash commands or player-facing terminal commands.
The loop stores its SQLite ledger at `.world-engine/kernel.sqlite` by default.
Use `--world-file PATH` or `--db PATH` to select another authored seed or
database path:

```bash
npm run kernel:play -- --world-file src/worlds/salt-archive.json --db .world-engine/kernel.sqlite
```

Every Milestone 3 invocation starts a fresh world and root branch. Save and
resume are planned for Milestone 5. This loop defaults to `gpt-5.6-luna`; set
`WORLD_ENGINE_MODEL` to explicitly override it. An ordinary turn uses one
model call, with at most one bounded repair when the initial response fails
validation.

Model transport calls fail closed before 15 seconds and the OpenAI SDK does
not retry them. Requests use low reasoning effort, low text verbosity, and a
2,500-token output cap; the bounded structured repair remains
application-managed.

## Inspect the compact ledger

The Milestone 2 SQLite ledger defaults to `.world-engine/kernel.sqlite`.
Inspect a branch by supplying both its world and branch IDs:

```bash
npm run kernel:inspect -- --world WORLD_ID --branch BRANCH_ID
```

Use `--db PATH` to inspect another SQLite file, or `--through TURN_ID` to
reconstruct through an inclusive visible-turn cutoff.

Branches use copy-on-write history: a fork inherits the source branch's
effective turns through its selected cutoff, inclusively, and later turns on
the source branch are not part of the child history. The `snapshots` table is
currently an unused cache table; reconstruction does not read it.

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

If a long evaluation fails after persisting partial progress, resume that exact
run with the same world, horizon, and objective:

```bash
npm run eval:long -- \
  --resume RUN_ID \
  --turns 20 \
  --objective "Discover what is inside Vault Nine and decide whom to trust."
```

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
