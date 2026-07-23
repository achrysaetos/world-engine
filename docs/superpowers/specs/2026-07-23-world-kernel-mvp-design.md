# World Kernel MVP Design

**Status:** Approved design
**Date:** 2026-07-23

## 1. Executive decision

Build a text-first, fiction-first game in which an LLM supplies interpretation, judgment, imagination, and prose while a persistent world kernel supplies authority, memory, causality, visibility, and branch consistency.

The kernel is not a comprehensive world simulator. It records only facts that constrain future play, the beliefs that drive characters, the causes of resolved outcomes, and the limited processes that make the world advance independently.

The central play loop is:

> Player intent → evidence-backed adjudication → durable state change → later consequence → inspectable explanation

Use a staged referee architecture:

```text
Player input
    ↓
Authority and intent interpretation
    ↓
Relevant evidence compilation
    ↓
Optional NPC or pressure deliberation
    ↓
Fiction-first adjudication
    ↓
Deterministic validation and optional critique
    ↓
Locked outcome
    ↓
Bound narration
    ↓
Consistency check and atomic commit
```

Ordinary turns use the minimum roles required. Pivotal turns may invoke additional temporary advisers. The design does not impose a one-model-call-per-turn limit.

## 2. Product thesis

The world begins incomplete and materializes through play. Expansion comes from leaving irrelevant dimensions open, not from pre-generating exhaustive lore. Malleability comes from giving the player an explicit authorial surface, not from confusing attempted character actions with edits to reality.

The desired experience balances:

- freedom to attempt any describable action;
- a world that can resist the player for established reasons;
- consequences that follow from prior events instead of dramatic convenience;
- surprises whose causes exist even when the player has not discovered them;
- characters who act from their own knowledge and commitments;
- explicit, recoverable timeline editing;
- durable continuity across long sessions.

## 3. MVP proof

The MVP uses one deeply authored world. A successful run must demonstrate:

1. An unobstructed action succeeds without an invented complication.
2. An established obstacle, ability, or preparation changes a later outcome.
3. Two characters act differently because they possess different beliefs.
4. A pressure advances because a stored trigger occurs.
5. A scheduled consequence returns after meaningful intervening play.
6. A player can introduce compatible canon through Shape World.
7. A contradiction with experienced history creates a coherent alternate branch.
8. The game can explain an outcome through stored, player-visible evidence.
9. A 150-turn branch remains coherent enough that the player wants to continue.

Evaluate these behaviors against a transcript-only control using the same model family, authored world, and comparable sampling budget.

## 4. Non-negotiable principles

1. **Intent is not outcome.** Play input expresses what the player character attempts, says, or deliberately thinks.
2. **Authorial control is explicit.** Deliberate canon edits occur through Shape World.
3. **No obstacle from nowhere.** Failure, cost, and resistance require support in established fiction.
4. **Canon changes through records.** Confirmed facts are never silently overwritten.
5. **Knowledge is scoped.** Characters act only on beliefs and observations available to them.
6. **Player visibility is scoped separately.** Journals and explanations never reveal hidden truth.
7. **The world materializes lazily.** Mentioned things remain stubs until concrete details matter.
8. **Only future-constraining details persist.** Sensory color and disposable prose are not automatically database state.
9. **World motion is bounded.** Pressures and scheduled effects create offscreen change without continuous simulation.
10. **Branches are isolated.** Undo and historical revision create branches; abandoned timelines never contaminate active state.
11. **Narration cannot change adjudication.** The outcome is locked before prose is generated.
12. **Infrastructure must earn its place.** A subsystem remains only if it improves measured play quality over putting more transcript into the prompt.

## 5. Authored world seed

The MVP ships with one authored, taste-rich world package containing:

- one evocative starting location;
- one NPC who already knows the player character;
- one immediate pressure;
- one anomaly;
- one firm constraint or unusual rule;
- immutable premises and genre boundaries;
- major institutions or forces;
- examples of plausible and implausible change;
- tone, prose, and content guidance.

This package is the world's grammar, not a complete encyclopedia. Surrounding people, places, objects, and history materialize when play requires them.

Changing an immutable premise creates a new world derived from the seed rather than silently modifying an existing timeline.

## 6. Player authority

### 6.1 Play mode

Play mode gives the player authority over:

- attempted actions;
- spoken words;
- deliberate thoughts;
- chosen emotional responses;
- questions about current perception or existing character knowledge.

It does not give the player authority over:

- whether an action succeeds;
- another character's choices or private reactions;
- undiscovered external truth;
- possessions, relationships, abilities, or history not already established;
- changes to physical or social reality.

Unestablished implications in Play mode follow these rules:

- Harmless sensory or stylistic color may remain ephemeral.
- Statements about the player character's memory become beliefs until corroborated.
- A low-impact implication may become a provisional fact when compatible with the world grammar and existing canon.
- A consequential backstory or world assertion prompts the player to establish it through Shape World.
- An implication that contradicts confirmed canon does not override that canon.

The game does not automatically attach a witness, cost, limitation, or twist merely because the player introduced a compatible fact. Consequences require causal support.

### 6.2 Shape World mode

Shape World is a separate natural-language interface. It does not require slash commands.

Its flow is:

```text
Player proposal
→ normalized entities and propositions
→ contradiction and dependency analysis
→ impact preview
→ player confirmation
→ commit or branch
```

The preview states what will become canon and which existing records it affects. It does not embellish the proposal with unrequested complications.

Compatible additions enter the current timeline. Provisional or undisclosed details may be replaced through an explicit revision event.

If a proposal contradicts confirmed history already experienced by the player, offer:

- **Transform from now:** introduce a diegetic change at the current moment.
- **Rewrite history:** fork from the last unaffected turn and continue in an alternate timeline.

The MVP does not retroactively rewrite old narration and rebase later events.

## 7. Staged turn architecture

### 7.1 Authority and intent interpreter

The interpreter returns:

- input mode;
- attempted action or proposed canon change;
- explicit assertions;
- implied assertions;
- referenced entities;
- material ambiguity;
- requested scope of effect.

Clarify only when ambiguity could materially alter an irreversible outcome or canon. Otherwise choose the least-assumptive compatible interpretation.

### 7.2 Context compiler

The context compiler constructs separate evidence packets for each role.

The referee packet may contain relevant:

- world facts, including hidden truth;
- character beliefs and information sources;
- current scene state;
- actor drives and commitments;
- active pressures;
- due scheduled effects;
- narrative threads;
- recent events;
- older causally or relationally linked events;
- authored world constraints.

NPC advisers receive only the facts that NPC perceives or believes. The narrator receives the locked outcome plus player-visible scene context and only the hidden details explicitly authorized for narration.

All included and omitted records are logged for inspection.

### 7.3 Optional deliberation

Ordinary turns proceed directly to adjudication. Temporary advisers may be used when a turn:

- creates an irreversible consequence;
- affects multiple important actors or factions;
- advances or prevents a pressure stage;
- depends on an older, causally distant event;
- substantially rewrites canon.

An adviser can analyze an important NPC, a pressure interaction, or continuity with earlier events. Advisers submit evidence-linked recommendations but cannot mutate state or narrate the result. They do not persist as autonomous agents.

### 7.4 Referee

The referee produces a structured outcome proposal before narration. It includes:

- interpreted attempt;
- resolution;
- enabling facts;
- obstructing facts;
- actor decisions;
- immediate costs;
- events;
- fact and belief changes;
- information transfers;
- pressure changes;
- thread and scheduled-effect changes;
- concise evidence-based justification.

The justification cites stored evidence. It is not private chain-of-thought.

### 7.5 Validation and critique

Deterministic validation enforces structural and authority invariants. A narrow critic may review pivotal adjudications for unsupported conclusions. The critic may report defects but cannot propose a replacement story.

If the proposal is valid, it becomes a locked outcome contract.

### 7.6 Narrator

The narrator renders the locked contract as prose. It may add nonbinding sensory texture, rhythm, and emphasis. It cannot change:

- success or failure;
- costs;
- facts;
- participant decisions;
- information transfers;
- pressure advancement;
- scheduled effects.

A consistency gate checks narration against the contract. Failed prose is regenerated from the same locked outcome; adjudication is never rerolled because narration failed.

### 7.7 Atomic commit

The accepted outcome, events, state mutations, narration, evidence selection, validation results, and model metadata commit atomically.

If adjudication repeatedly fails, commit nothing and preserve the player's input for retry. Stored replay reconstructs accepted state without calling a model again.

## 8. Fiction-first resolution covenant

The referee applies evidence in this order:

1. Confirmed physical and world constraints.
2. Established abilities, conditions, possession, and positioning.
3. NPC goals, beliefs, commitments, and leverage.
4. Preparation, promises, threats, and causal setup.
5. The player's immediate stated intent.

Resolution rules:

- An action with no meaningful established obstacle succeeds.
- An action that confirmed canon makes impossible fails clearly.
- Resistance from another actor follows that actor's beliefs, drives, and leverage.
- Costs and complications require cited causal support.
- The referee cannot invent an unseen obstacle merely to prevent success.
- Failure should change the situation when established fiction supports such a change.
- When evidence is genuinely balanced, resolve in favor of the player's immediate objective without granting unstated benefits.
- When an irreversible decision depends on missing information rather than balanced evidence, clarify or preserve uncertainty.
- Literary pacing and a desire for drama are not sufficient causes.

The referee uses low-variance sampling. Prose may be more varied because it cannot alter the locked result.

## 9. Persistent state model

Use SQLite for the MVP. Maintain immutable mutation history and derived current-state views.

Recommended tables:

```text
worlds
world_grammars
branches
turns
entities
entity_states
propositions
facts
beliefs
disclosures
events
event_links
outcomes
actor_drives
narrative_threads
scheduled_effects
pressures
snapshots
```

Every branch-specific record includes `worldId` and `branchId`. Permanent IDs are assigned only after validation.

### 9.1 Entity

An entity is a persistent thing with a stable identity.

```ts
type Entity = {
  id: string;
  worldId: string;
  introducedOnBranchId: string;
  type: "character" | "location" | "object" | "group" | "concept" | "phenomenon";
  introducedByEventId: string;
};

type EntityState = {
  entityId: string;
  worldId: string;
  branchId: string;
  canonicalName?: string;
  aliases: string[];
  status: "stub" | "materialized" | "inactive";
  description?: string;
  validFromEventId: string;
  validUntilEventId?: string;
};
```

The entity record supplies stable identity. Branch-scoped entity state prevents a name, description, or materialization change on one branch from contaminating a sibling branch.

A stub records identity, how it was introduced, and unresolved assumptions. Materialization adds only details required by current interaction or consequence.

### 9.2 Proposition

A proposition represents a statement that may be true without declaring who accepts it.

```ts
type Proposition = {
  id: string;
  worldId: string;
  canonicalText: string;
  subjectEntityIds: string[];
  relationKey?: string;
  object?: unknown;
};
```

Canonical text remains authoritative. Optional structured fields support retrieval and narrow invariants without requiring a universal ontology.

### 9.3 Fact

A fact records the world's current position on a proposition.

```ts
type Fact = {
  id: string;
  worldId: string;
  branchId: string;
  propositionId: string;
  status: "provisional" | "confirmed" | "disputed" | "invalidated";
  validFromEventId: string;
  validUntilEventId?: string;
  sourceEventId: string;
  invalidatedByEventId?: string;
};
```

A provisional fact becomes confirmed when another meaningful accepted outcome depends on it or Shape World confirms it explicitly.

### 9.4 Belief

A belief records a character's position on a proposition.

```ts
type Belief = {
  id: string;
  worldId: string;
  branchId: string;
  holderEntityId: string;
  propositionId: string;
  stance: "accepts" | "rejects" | "uncertain";
  confidence: "hearsay" | "suspected" | "likely" | "certain";
  learnedByEventId: string;
  sourceEntityId?: string;
  validUntilEventId?: string;
};
```

Belief confidence is qualitative. The system does not implement numeric psychology.

### 9.5 Disclosure

A disclosure records when a proposition or event became available to the player.

```ts
type Disclosure = {
  id: string;
  worldId: string;
  branchId: string;
  propositionId?: string;
  eventId?: string;
  disclosedByEventId: string;
};
```

Player-facing journals, explanations, and inconsistency reports filter through disclosures.

### 9.6 Event and causal link

An event is an immutable occurrence.

```ts
type Event = {
  id: string;
  worldId: string;
  branchId: string;
  turnId: string;
  summary: string;
  participantIds: string[];
  locationId?: string;
};

type EventLink = {
  fromEventId: string;
  toEventId: string;
  type: "caused_by" | "enabled_by" | "motivated_by" | "revealed_by" | "prevented_by";
};
```

For these link types, `fromEventId` is the event being explained and `toEventId` is the earlier event supplying the cited relationship. Links identify documented contributions, not philosophically complete causation.

### 9.7 Outcome

An outcome is the durable adjudication record for an attempt.

```ts
type Outcome = {
  id: string;
  worldId: string;
  branchId: string;
  turnId: string;
  attemptedAction: string;
  resolution: "succeeds" | "succeeds_with_cost" | "fails" | "remains_unresolved";
  enablingFactIds: string[];
  obstructingFactIds: string[];
  resultingEventIds: string[];
  justification: string;
};
```

Additional structured operations are stored with the turn proposal and accepted mutation set.

### 9.8 Actor drive

Important characters have a few qualitative drives.

```ts
type ActorDrive = {
  id: string;
  worldId: string;
  branchId: string;
  actorId: string;
  kind: "goal" | "fear" | "refusal" | "commitment" | "intention";
  description: string;
  sourceEventId: string;
  status: "active" | "satisfied" | "abandoned" | "invalidated";
};
```

Drives change through accepted events and are evaluated only when relevant.

### 9.9 Narrative thread

A thread is an optional narrative opportunity.

```ts
type NarrativeThread = {
  id: string;
  worldId: string;
  branchId: string;
  description: string;
  sourceEventId: string;
  participantIds: string[];
  status: "open" | "resolved" | "discarded";
  salience: "low" | "medium" | "high";
};
```

Threads can be resurfaced, transformed, resolved, or discarded. They never force an event merely because they are old.

### 9.10 Scheduled effect

A scheduled effect is a committed future consequence.

```ts
type ScheduledEffect = {
  id: string;
  worldId: string;
  branchId: string;
  description: string;
  sourceEventId: string;
  trigger: Trigger;
  preventionConditions: Condition[];
  status: "pending" | "due" | "occurred" | "prevented";
};
```

Every due effect enters the referee packet. The referee must resolve it as occurring, prevented, or still blocked by an explicit condition.

### 9.11 Pressure

A pressure is a bounded external process.

```ts
type Pressure = {
  id: string;
  worldId: string;
  branchId: string;
  name: string;
  actorOrForceId?: string;
  objective: string;
  stage: number;
  stages: PressureStage[];
  advancementConditions: Condition[];
  preventionConditions: Condition[];
  sourceEventId: string;
  status: "active" | "resolved" | "collapsed";
};
```

Each stage defines signals and consequences. Deterministic scheduling identifies eligibility; adjudication resolves ambiguous interaction.

### 9.12 Triggers and conditions

Triggers and conditions use a small inspectable expression vocabulary rather than model-authored executable code.

```ts
type Trigger =
  | { kind: "turn_reached"; turnNumber: number }
  | { kind: "world_time_reached"; timestamp: string }
  | { kind: "location_entered"; locationId: string }
  | { kind: "entities_present"; entityIds: string[] }
  | { kind: "fact_changed"; propositionId: string }
  | { kind: "event_occurred"; eventId: string };

type Condition = {
  trigger: Trigger;
  polarity: "is_true" | "is_false";
};
```

The application evaluates this vocabulary deterministically. New condition kinds are added only alongside explicit evaluator and reconstruction tests.

### 9.13 Branches and snapshots

A branch points to its parent branch and fork turn. Active-state queries follow branch lineage without importing records from descendants or siblings.

Snapshots are rebuildable performance caches. Their interval is chosen through profiling rather than fixed in product semantics.

## 10. Living-world scheduler

At turn boundaries and meaningful in-world time changes:

1. Identify due scheduled effects.
2. Identify pressures whose explicit advancement conditions may be satisfied.
3. Rank optional narrative threads by current relevance.
4. Compile all mandatory effects, relevant pressure state, and at most one or two optional threads into the referee packet.
5. Commit every accepted transition with its source and trigger.

A pressure does not advance solely because several turns passed unless elapsed time is one of its stored conditions. Major escalation is normally telegraphed through observable signals. A surprise may hide its source, but that source must exist in stored state.

## 11. Context and long-term memory

Use three derived retrieval tiers:

```text
Hot:  current scene, present actors, immediate conditions
Warm: active relationships, drives, pressures, threads, and recent events
Cold: archived events and summaries retrieved by entity, cause, place, time, or text
```

Begin with:

- direct entity relationships;
- causal event links;
- temporal and location filters;
- status and salience filters;
- SQLite full-text search;
- recent-turn windows.

Add embeddings only if controlled tests show repeatable retrieval failures that these methods cannot solve.

Summaries are derived aids and may be regenerated. They cannot overwrite facts or events. The context compiler logs selected records, omitted high-ranked records, token use, and selection reasons.

## 12. Validation boundary

Reject or repair a proposal when:

- it references an undeclared entity;
- it silently overwrites confirmed canon;
- it violates branch isolation;
- it places a unique object in incompatible locations;
- it gives the player authority over another character or an outcome;
- it creates a belief without a plausible information source;
- it exposes an undisclosed proposition;
- it forgets a due scheduled effect;
- it advances a pressure without a stored trigger;
- it introduces a cost or obstacle without cited support;
- it contradicts the locked outcome in narration;
- it asserts a future-constraining narration detail absent from structured mutations;
- it creates pathological state volume.

Do not validate:

- whether a character's motivation is psychologically optimal;
- whether prose is sufficiently dramatic;
- whether an outcome is the most literary possibility;
- formal plot structure;
- incidental sensory color.

Use a soft persistence budget rather than rigid per-turn caps. When a response proposes excessive low-value state, repair it by retaining only future-constraining details. Legitimately complex turns may persist more records.

## 13. Player-facing experience

### 13.1 Play surface

Provide:

- scene narration;
- one unrestricted natural-language input;
- an explicit Play/Shape World mode control;
- optional action examples framed as inspiration rather than available choices;
- save and resume;
- undo by fork;
- branch timeline and comparison;
- journal and known-world view;
- **Why did this happen?**

### 13.2 Journal

The journal distinguishes:

- established facts disclosed to the player;
- player-character beliefs;
- unresolved questions;
- promises and known approaching consequences.

It never displays hidden facts, secret beliefs, or undiscovered pressures.

### 13.3 Why view

The explanation view displays:

- attempted action;
- outcome;
- disclosed enabling and obstructing factors;
- relevant preparation and prior consequences;
- known rules or pressures.

When an undisclosed factor contributed, the view says that an unknown factor was involved without identifying it. The explanation can become more complete after later disclosure.

### 13.4 Branch experience

Players can:

- undo by forking from a turn's parent;
- fork deliberately at any prior turn;
- name branches;
- inspect the meaningful differences between branches;
- return to any preserved branch.

Branch comparison emphasizes facts, relationships, outcomes, drives, and pressure state rather than raw mutations.

### 13.5 Inconsistency reporting

The developer inspector shows all truth, beliefs, disclosures, rejected proposals, validation errors, and leaks.

The player-facing report, when added, is restricted to disclosed canon. Small narration-only inconsistencies may be repaired through future prose. State contradictions require pre-commit regeneration, explicit invalidation, or a branch.

## 14. Development and observability

Build developer tools before polished player UI:

- current-state inspector;
- event and typed-causality browser;
- fact, belief, and disclosure views;
- actor-drive view;
- pressure, thread, and scheduled-effect view;
- branch lineage and difference viewer;
- context-packet viewer;
- adjudication evidence viewer;
- raw model output and validation errors;
- model/version/latency/token metadata;
- deterministic reconstruction from stored turns.

Never display private model chain-of-thought. Store structured evidence and concise justifications only.

## 15. Failure handling

- Retry a failed role once with exact structural validation feedback.
- A pivotal adjudication rejected by the critic returns to the referee with the critic's bounded objection.
- A narration failure regenerates prose from the same locked outcome.
- No partial state is committed.
- Preserve the player's input when a turn cannot complete.
- Do not show narration for an uncommitted outcome.
- A failed optional adviser may be omitted if the referee still has sufficient evidence.
- If mandatory evidence retrieval fails, stop the turn rather than adjudicating from incomplete state.

## 16. MVP scope

### Include

- one authored world;
- Play and Shape World modes;
- staged adjudication and narration;
- entities, branch-scoped entity state, and lazy materialization;
- propositions, facts, beliefs, and disclosures;
- events, typed links, and outcomes;
- actor drives;
- one or two pressures;
- narrative threads and scheduled effects;
- context compilation and memory tiers;
- save, resume, undo, branch switching, and comparison;
- journal and Why view;
- complete developer inspection.

### Defer

- multiple genres and general world generation;
- continuous simulation;
- autonomous NPC agents;
- multiplayer;
- tactical combat;
- formal economy;
- large procedural geography;
- universal numeric psychology;
- images and voice;
- creator marketplace;
- polished player-facing inconsistency reporting;
- extensive suggested-action generation;
- embeddings and a vector database;
- graph database;
- retroactive narration rewriting and branch rebasing.

## 17. Build sequence

### Milestone 1: Baseline and evaluation harness

- Implement a transcript-only control.
- Create the authored world package.
- Define short adjudication fixtures and long-run protocols.
- Store transcripts, state traces, and human ratings.

**Exit criterion:** repeatable baseline runs and scored fixtures exist.

### Milestone 2: Ledger, outcomes, and branches

- Implement worlds, branches, turns, immutable events, and typed event links.
- Add outcome records, atomic commits, reconstruction, undo-by-fork, and developer inspection.

**Exit criterion:** any accepted state can be reconstructed and traced to its branch and causes.

### Milestone 3: Staged turn engine

- Implement authority interpretation, context packets, referee schema, validation, locked narration, and consistency checking.
- Add bounded repair and failure handling.

**Exit criterion:** narration cannot change a locked outcome, and unsupported proposals do not commit.

### Milestone 4: Epistemic state

- Implement propositions, facts, beliefs, disclosures, and information acquisition.
- Compile role-specific context.

**Exit criterion:** characters act from distinct information and player surfaces do not leak hidden truth.

### Milestone 5: Living world

- Implement actor drives, scheduled effects, pressures, narrative threads, and the boundary scheduler.

**Exit criterion:** stored triggers reliably create delayed, causally traceable change.

### Milestone 6: Shape World

- Implement proposal normalization, dependency checks, impact previews, compatible additions, and historical forks.

**Exit criterion:** players can reshape the world without silently corrupting experienced history.

### Milestone 7: Long-term memory and player UX

- Implement hot, warm, and cold retrieval.
- Add journal, Why view, saves, timeline navigation, and branch comparison.
- Profile snapshots and context selection.

**Exit criterion:** a new player can complete a coherent 150-turn run without developer intervention.

## 18. Evaluation

### 18.1 Adjudication fixtures

Create focused scenarios verifying that:

- an unobstructed action succeeds;
- an established obstacle changes the result;
- no obstacle is invented merely to create tension;
- costs cite established causes;
- an NPC uses its beliefs rather than hidden truth;
- removing a supporting fact can change the outcome;
- irrelevant lore does not change the outcome;
- paraphrased intent produces an equivalent resolution;
- balanced evidence uses the player-favorable tie-breaker;
- irreversible missing information produces clarification or preserved uncertainty.

### 18.2 State and narrative checks

Verify:

- confirmed facts are not silently overwritten;
- unique objects do not occupy incompatible locations;
- every belief has an acquisition source;
- disclosures gate player-facing information;
- pressures advance only through triggers;
- due scheduled effects are addressed;
- narration matches the locked outcome;
- branches remain isolated;
- reconstruction reproduces accepted state;
- state growth stays within measured operational targets.

### 18.3 Long-run evaluation

Compare the kernel and transcript-only control at approximately 20, 50, and 150 turns across multiple runs.

Measure:

- canon contradictions;
- branch contamination;
- knowledge leakage;
- unsupported outcome rate;
- forgotten scheduled effects;
- pressure coherence;
- retrieval precision and omission rate;
- structured-output failure rate;
- context tokens, latency, and cost;
- coherence;
- character continuity;
- perceived world persistence;
- perceived fairness;
- player freedom and meaningful agency;
- surprise without arbitrariness;
- quality of delayed callbacks;
- desire to continue.

Human comparison should be blinded where practical. Automated model judges may assist triage but do not replace human playtesting.

### 18.4 Launch gate

Proceed beyond the MVP only if the kernel materially outperforms the control on:

1. delayed consequences;
2. canon consistency;
3. differentiated character knowledge;
4. outcome fairness and explainability;
5. perceived world persistence;
6. player desire to continue.

Remove or simplify any subsystem that adds complexity without improving these outcomes.

## 19. Risks and controls

| Risk | Control |
|---|---|
| Referee invents resistance for drama | Fiction-first covenant, evidence citations, pivotal critic, adjudication fixtures |
| State bloat | Persist only future-constraining details; soft persistence budget; derived summaries |
| Generic world | One authored world grammar with strong constraints, forces, and tone |
| Knowledge leakage | Separate facts, beliefs, and disclosures; role-specific context |
| Forgotten consequences | Mandatory scheduled-effect queue and trigger tests |
| Arbitrary offscreen change | Bounded pressures with explicit advancement conditions and signals |
| NPC inconsistency | Persistent qualitative drives and scoped beliefs |
| Narration changes reality | Locked outcome contract and narration consistency gate |
| Shape World corrupts history | Impact preview, explicit revision records, historical forks |
| Excessive model orchestration | Optional advisers only for triggered complexity; measure benefit |
| Retrieval misses old causes | Typed event links, entity and temporal filters, full-text search, retrieval logs |
| Branch query complexity | Immutable lineage, current-state views, reconstruction tests, profiled snapshots |
| Expensive turns | Role-level telemetry and adaptive deliberation without sacrificing correctness |

## 20. Changes from the original proposal

### Keep

- the persistent canon-and-consequence kernel;
- SQLite;
- immutable events and branch-aware turns;
- facts that harden through dependency;
- lazy entities;
- bounded context;
- atomic commit;
- delayed consequences;
- Why tracing;
- baseline comparison;
- narrow validation;
- the original infrastructure non-goals.

### Replace

- one universal `Claim` with propositions, facts, beliefs, and disclosures;
- one universal `Obligation` with threads, scheduled effects, and pressures;
- the one-call turn with staged adjudication and bound narration;
- untyped cause arrays with typed event links;
- hard per-turn expansion caps with a soft persistence budget;
- fixed snapshot intervals with profiled cache policy;
- implicit mixed authority with separate Play and Shape World modes.

### Add

- a fiction-first resolution covenant;
- a player-favorable tie-breaker for genuinely balanced evidence;
- first-class outcome records;
- qualitative actor drives;
- world grammar;
- role-specific context packets;
- optional bounded deliberation;
- narration consistency checking;
- Shape World impact previews;
- disclosure-aware explanations;
- counterfactual, paraphrase, and irrelevant-context adjudication tests;
- 150-turn evaluation.

## 21. Final design decision

Build a **layered, persistent world referee**, not a transcript wrapper and not a total world simulator.

```text
Explicit player authority
+ evidence-backed fiction-first adjudication
+ locked outcome before narration
+ world facts, character beliefs, and player disclosures
+ immutable events and typed causal links
+ qualitative character drives
+ bounded pressures and scheduled effects
+ optional narrative threads
+ lazy materialization
+ branch-safe authorial revision
+ inspectable explanations
```

This architecture preserves the LLM's ability to invent while preventing invention from silently becoming arbitrary authority.
