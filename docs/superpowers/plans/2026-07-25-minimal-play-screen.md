# Minimal Play Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a responsive local browser app that opens directly into one curated World Engine scene and supports text actions, NEXT, SKIP, and Restart through a clearly labeled deterministic mock referee.

**Architecture:** Use the bundled vinext starter as the local web shell while preserving the repository's prompt artifacts. Keep the browser UI and game-session reducer separate from a small referee adapter contract; the first adapter is deterministic and local, while a future provider can replace it without changing the play screen.

**Tech Stack:** vinext, React 19, JavaScript modules, CSS, Node's built-in test runner

## Global Constraints

- The first release has one play screen and one curated opening; no setup flow.
- Do not add accounts, a world builder, scenario library, saves, maps, inventory, or settings.
- Do not claim or imply that mock turns came from a live model.
- Keep AGENTS.md as the future provider's authoritative referee prompt.
- Keep all play state in the current browser session; refresh begins a new game.

---

### Task 1: Site shell and deterministic referee adapter

**Files:**
- Create: `package.json`, `package-lock.json`, `vite.config.ts`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `eslint.config.mjs`, `build/sites-vite-plugin.ts`, `worker/index.ts`, `.openai/hosting.json`, `.gitignore`
- Create: `lib/referee/mock-referee.mjs`
- Test: `tests/mock-referee.test.mjs`

**Interfaces:**
- Produces: `openingTurn`, `resolveMockTurn({ action, kind, turnNumber })`
- `kind` is one of `"action"`, `"next"`, or `"skip"`.
- A returned turn is `{ id, speaker: "world", body, eyebrow }`.

- [ ] **Step 1: Add a failing adapter test**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { openingTurn, resolveMockTurn } from "../lib/referee/mock-referee.mjs";

test("opens in a concrete playable scene", () => {
  assert.match(openingTurn.body, /Vesper Station/);
});

test("NEXT and SKIP advance through distinct deterministic beats", async () => {
  const next = await resolveMockTurn({ action: "NEXT", kind: "next", turnNumber: 1 });
  const skip = await resolveMockTurn({ action: "SKIP", kind: "skip", turnNumber: 1 });
  assert.notEqual(next.body, skip.body);
  assert.match(skip.body, /concourse/i);
});
```

- [ ] **Step 2: Run `node --test tests/mock-referee.test.mjs` and confirm it fails because the adapter does not exist**
- [ ] **Step 3: Add the minimal adapter and starter configuration**
- [ ] **Step 4: Run `node --test tests/mock-referee.test.mjs` and confirm both tests pass**

### Task 2: Session state and play interactions

**Files:**
- Create: `lib/game-session.mjs`
- Create: `app/play-screen.jsx`
- Create: `app/page.tsx`
- Test: `tests/game-session.test.mjs`

**Interfaces:**
- Consumes: `openingTurn`, `resolveMockTurn`
- Produces: `createSession()`, `submitStarted(session, entry)`, `turnResolved(session, turn)`, `turnFailed(session, message)`, `restartSession()`
- The client renders `PlayScreen`, owns the text draft and pending request, and delegates durable state transitions to the session functions.

- [ ] **Step 1: Add failing tests for submit, resolve, failure, and restart**

```js
test("a submission records the player attempt and locks the session", () => {
  const state = submitStarted(createSession(), { kind: "action", body: "I inspect the envelope." });
  assert.equal(state.pending, true);
  assert.equal(state.turns.at(-1).speaker, "player");
});

test("a failed turn preserves the attempted action for retry", () => {
  const pending = submitStarted(createSession(), { kind: "action", body: "I inspect the envelope." });
  const failed = turnFailed(pending, "The local referee could not answer.");
  assert.equal(failed.retry.body, "I inspect the envelope.");
  assert.equal(failed.pending, false);
});
```

- [ ] **Step 2: Run `node --test tests/game-session.test.mjs` and confirm it fails because the session module does not exist**
- [ ] **Step 3: Implement the minimal pure session transitions**
- [ ] **Step 4: Run `node --test tests/game-session.test.mjs` and confirm the tests pass**
- [ ] **Step 5: Implement the client play screen using those transitions and the referee adapter**

### Task 3: Literary responsive presentation and project handoff

**Files:**
- Create: `app/layout.tsx`
- Create: `app/globals.css`
- Modify: `README.md`
- Create: `tests/rendered-html.test.mjs`

**Interfaces:**
- Consumes: `PlayScreen`
- Produces: one responsive route with accessible story feed, action composer, Send/NEXT/SKIP controls, Restart, pending feedback, and recoverable inline errors.

- [ ] **Step 1: Add a failing rendered-output test**

```js
test("the built page exposes the play controls and mock-mode disclosure", async () => {
  assert.match(html, /Write what you do or say/);
  assert.match(html, /Local demo/);
  assert.match(html, />NEXT</);
  assert.match(html, />SKIP</);
});
```

- [ ] **Step 2: Run `npm test` and confirm the rendered-output test fails before the finished page exists**
- [ ] **Step 3: Add the layout, responsive literary styling, metadata, and accessible control labels**
- [ ] **Step 4: Replace the README with concise install, run, test, mock-mode, and provider-boundary instructions**
- [ ] **Step 5: Run `npm test`, `npm run lint`, and `npm run build`; fix only observed failures and rerun the failed command**
