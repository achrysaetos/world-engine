# World Engine

World Engine is an experimental text-first game. The runnable transcript
baseline and the Milestone 2 compact world ledger are both implemented.

The transcript baseline remains runnable for evaluation. Milestone 2's kernel
is model-free: it persists and reconstructs world state, but it is not yet a
playable loop. Milestone 3 is the first milestone that connects normal player
input and the referee to the kernel.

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

The developer CLI uses `:quit` only to leave the local terminal session. It is
not a player-facing Shape World command.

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
