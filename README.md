# World Engine

A fiction-first text game prototype built around the referee rules in
[`AGENTS.md`](./AGENTS.md). The browser opens directly into a playable mystery
at Vesper Station: enter an action, advance one beat with `NEXT`, jump to the
event boundary with `SKIP`, or restart the story.

## Run locally

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open the local URL printed by the development server.

## Verify

```bash
npm test
npm run test:rendered
npm run lint
```

`npm run test:rendered` includes a production build.

## Referee integration

This version intentionally uses a deterministic local mock. The interface
labels that mode clearly and does not send prompts, actions, or credentials
anywhere.

The provider boundary is
[`lib/referee/index.mjs`](./lib/referee/index.mjs). A future live integration
should replace that adapter with a server-side transport, keep credentials off
the browser, and use `AGENTS.md` as the system prompt. The play screen depends
only on the adapter's `resolveTurn` contract.
