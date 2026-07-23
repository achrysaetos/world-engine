# World Kernel Design: Focused MVP and Target Architecture

**Status:** Approved revision
**Date:** 2026-07-23

## 1. Executive decision

Build a text-first, fiction-first game in which an LLM supplies interpretation, judgment, imagination, and prose while a persistent world kernel supplies authority, memory, causality, visibility, and branch consistency.

The kernel is not a comprehensive world simulator. It records only facts that constrain future play, the beliefs that drive characters, the causes of resolved outcomes, and the limited processes that make the world advance independently.

The central play loop is:

> Player intent → evidence-backed adjudication → durable state change → later consequence → inspectable explanation

Use an adaptive referee architecture. The outcome contract is always authoritative, but ordinary turns do not require separate model calls for adjudication and narration.

```text
Ordinary turn:
Player input
→ implication and intent compilation
→ relevant evidence
→ one structured referee response
   (outcome + mutations + narration)
→ hard structural validation
→ atomic commit

Escalated turn:
Player input
→ broader evidence and optional advisers
→ adjudication
→ semantic review
→ locked outcome
→ bound narration
→ consistency review
→ atomic commit
```

The MVP measures whether separate narration and critique improve pivotal turns enough to justify their latency and cost. The full staged system remains the target architecture, not a universal MVP requirement.

## 2. Product thesis

The world begins incomplete and materializes through play. Expansion comes from leaving irrelevant dimensions open, not from pre-generating exhaustive lore. The primary worldbuilding surface is ordinary play: an action may also imply local history, relationships, possessions, or places, and the kernel decides what status those implications receive. Shape World remains available for deliberate overrides, direct authorship, and retcons.

The desired experience balances:

- freedom to attempt any describable action;
- a world that can resist the player for established reasons;
- consequences that follow from prior events instead of dramatic convenience;
- surprises whose causes exist even when the player has not discovered them;
- characters who act from their own knowledge and commitments;
- implicit worldbuilding through character action;
- explicit, recoverable timeline editing when requested;
- durable continuity across long sessions.

## 3. MVP proof

The MVP uses one strongly authored nucleus and world grammar. A successful 50-turn run must demonstrate:

1. The player implies a local fact through ordinary Play input.
2. The kernel accepts, qualifies, treats as belief, disputes, or rejects that implication consistently.
3. An established fact, obstacle, ability, or preparation changes a later outcome.
4. Two characters act differently because they possess different beliefs.
5. A pressure or committed delayed consequence resurfaces because its stored trigger occurs.
6. No major canon contradiction contaminates the active branch.
7. The game explains an outcome through stored, player-visible evidence.
8. Players rate persistence, fairness, agency, and desire to continue above the transcript-only control.

Evaluate these behaviors against a transcript-only control using the same model family, authored nucleus, and comparable sampling budget. Use 20-turn runs for rapid correctness feedback and 50-turn runs for the MVP product gate. A coherent 150-turn campaign is the first post-MVP durability gate.

## 4. Non-negotiable principles

1. **Intent is not outcome.** Play input expresses what the player character attempts, says, or deliberately thinks.
2. **Implications are proposals.** Play input may propose local facts without guaranteeing their truth.
3. **No obstacle from nowhere.** Failure, cost, and resistance require support in established fiction.
4. **Canon changes through records.** Confirmed facts are never silently overwritten.
5. **Knowledge is scoped.** Characters act only on beliefs and observations available to them.
6. **Player visibility is scoped separately.** Journals and explanations never reveal hidden truth.
7. **The world materializes lazily.** Mentioned things remain stubs until concrete details matter.
8. **Only future-constraining details persist.** Sensory color and disposable prose are not automatically database state.
9. **World motion is bounded.** Pressures and scheduled effects create offscreen change without continuous simulation.
10. **Branches are isolated.** Undo and historical revision create branches; abandoned timelines never contaminate active state.
11. **Outcome fields outrank narration.** Whether produced in one call or several, structured adjudication is authoritative and prose cannot override it.
12. **Infrastructure must earn its place.** A subsystem remains only if it improves measured play quality over putting more transcript into the prompt.

## 5. Authored nucleus and world grammar

The MVP ships with one sparse, taste-rich nucleus containing:

- one evocative starting location;
- one NPC who already knows the player character;
- one immediate pressure;
- one anomaly;
- one firm constraint or unusual rule;
- immutable premises and genre boundaries;
- one or two institutions or forces represented only to the depth needed by the opening;
- examples of plausible and implausible change;
- tone, prose, and content guidance.

This package establishes taste and pressure without pre-answering the world's open questions. It is not a complete encyclopedia, mapped setting, comprehensive metaphysics, extensive history, or catalog of factions. Surrounding people, places, objects, and history materialize when play requires them.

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
- guaranteed possessions, relationships, abilities, or history not already established;
- guaranteed changes to physical or social reality.

Play input may nevertheless propose any of these as an implication. The kernel, not the input alone, decides its status.

Unestablished implications in Play mode follow these rules:

- Harmless sensory or stylistic color may remain ephemeral.
- Statements about the player character's memory become beliefs until corroborated.
- A compatible local implication may become provisional or confirmed according to its authority and later dependencies.
- A consequential implication may remain a belief, create a disputed claim, materialize with qualifications already supported by fiction, or be rejected by confirmed canon.
- The game asks for clarification only when multiple interpretations would produce materially different irreversible results.
- An implication that contradicts confirmed canon does not override that canon.

The game does not automatically attach a witness, cost, limitation, or twist merely because the player introduced a compatible fact. Consequences require causal support.

For example, “I open the compartment my father showed me” proposes both an action and history. The character's memory of the compartment can immediately become a belief. The compartment may become provisional, be found altered or absent for an established reason, or be rejected by prior canon. The game does not require a mode switch merely because the implication matters.

### 6.2 Shape World mode

Shape World is an advanced natural-language interface for intentional direct authorship, override, and retcon. It is an escape hatch rather than the normal route for establishing character history, and it does not require slash commands.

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

## 7. Adaptive turn architecture

### 7.1 Implication and intent compiler

The compiler returns:

- input mode;
- attempted action or proposed direct edit;
- explicit assertions;
- implied local facts;
- character-memory claims;
- referenced entities;
- material ambiguity;
- requested scope of effect.

Each implication receives a proposed disposition:

```text
ephemeral color
provisional world claim
confirmed world claim
character belief
disputed claim
stub entity
rejected assertion
```

Clarify only when ambiguity could materially alter an irreversible result. Otherwise choose the least-assumptive compatible interpretation and continue inside the fiction.

### 7.2 Context compiler

The context compiler selects relevant:

- world claims, including hidden truth when the referee requires it;
- character beliefs and information sources;
- current scene state;
- actor drives and commitments;
- active process obligations;
- due committed obligations;
- optional narrative threads;
- recent events;
- older causally or relationally linked events;
- authored world constraints.

All included records, omitted high-ranked records, selection reasons, and token use are logged. When separate advisers or narration calls are used, each receives a role-appropriate subset. NPC context never includes facts that NPC could not know.

### 7.3 Ordinary turn path

Ordinary dialogue, observation, movement, and low-complexity interaction use one structured referee call:

```text
evidence packet
→ outcome
→ accepted and rejected implication dispositions
→ state mutations
→ narration
```

The structured outcome and mutations are authoritative even though narration is produced in the same call. Hard validation runs before the transaction commits. A narration inconsistency triggers one repair attempt without changing a valid outcome.

### 7.4 Escalated turn path

Escalate when a turn:

- creates an irreversible consequence;
- affects several important actors or factions;
- advances or prevents a major pressure stage;
- depends on older, causally distant evidence;
- repeatedly fails semantic review;
- substantially rewrites canon.

An escalated turn may use:

1. temporary NPC or pressure advisers;
2. a separate adjudication call;
3. narrow semantic critique;
4. a locked outcome;
5. a separate bound narration call;
6. narration consistency review.

Advisers submit evidence-linked recommendations but cannot mutate state or narrate the result. They do not persist as autonomous agents.

### 7.5 Outcome contract

Every accepted turn stores an outcome containing:

- interpreted attempt;
- resolution;
- implication dispositions;
- enabling and obstructing evidence;
- actor decisions;
- immediate costs;
- events and claim changes;
- information transfers;
- obligation changes;
- concise evidence-based justification.

The justification cites stored evidence and is not private chain-of-thought. Once an outcome passes its required review tier, narration cannot alter it.

### 7.6 Atomic commit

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

Calls that decide outcomes use low-variance sampling. A separate narrator, when escalation invokes one, may use more variation because it cannot override the locked result.

## 9. Persistent state model

Use SQLite. Preserve the logical distinctions among world truth, character belief, player disclosure, optional threads, committed effects, and active processes, but do not require a dedicated table for every distinction before its query patterns are proven.

### 9.1 Compact MVP storage

The initial physical schema is:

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

The authored nucleus and grammar may live in versioned seed data referenced by `worlds` rather than a separate runtime table.

Every branch-specific record includes `worldId` and `branchId`. Permanent IDs are assigned only after validation.

For the MVP, `entities` stores a stable `lineageId` plus branch-scoped mutable fields in each row:

```ts
type EntityRecord = {
  id: string;
  lineageId: string;
  worldId: string;
  branchId: string;
  type: "character" | "location" | "object" | "group" | "concept" | "phenomenon";
  canonicalName?: string;
  aliases: string[];
  status: "stub" | "materialized" | "inactive";
  description?: string;
  introducedByEventId: string;
  validUntilEventId?: string;
};
```

Rows sharing a `lineageId` represent the same stable entity identity across branches. Normalize identity and state into separate tables only when branch queries show that duplication or temporal updates are causing concrete problems.

The MVP uses one discriminated claims table:

```ts
type Claim = {
  id: string;
  worldId: string;
  branchId: string;
  scope: "world" | "belief";
  holderId?: string;
  subjectEntityIds: string[];
  relationKey?: string;
  object?: unknown;
  text: string;
  stance: "accepts" | "rejects" | "uncertain";
  confidence?: "hearsay" | "suspected" | "likely" | "certain";
  status: "provisional" | "confirmed" | "disputed" | "invalidated";
  visibility: "hidden" | "player_known";
  sourceEventId: string;
  learnedByEventId?: string;
  disclosedByEventId?: string;
  validUntilEventId?: string;
};
```

Application interfaces still expose world claims, character beliefs, and player-visible claims as different views. Storage co-location does not permit the referee, NPC context, journal, or Why view to mix those semantics.

The MVP also uses one discriminated obligations table:

```ts
type Obligation =
  | {
      kind: "thread";
      causalStrength: "optional";
      description: string;
      salience: "low" | "medium" | "high";
    }
  | {
      kind: "scheduled_effect";
      causalStrength: "committed";
      description: string;
      trigger: Trigger;
      preventionConditions: Condition[];
    }
  | {
      kind: "pressure";
      causalStrength: "process";
      name: string;
      objective: string;
      stage: number;
      stages: PressureStage[];
      advancementConditions: Condition[];
      preventionConditions: Condition[];
    };
```

Each stored obligation also carries stable ID, world, branch, source event, participants, and status. Kind-specific payloads are schema-validated even though they share a table.

Events retain typed causal links, and outcomes remain first-class. These records are central to locked adjudication and Why explanations, so they are not folded into generic turn JSON.

### 9.2 Target normalized model

The target architecture may split the compact records into dedicated tables after profiling demonstrates divergent invariants, indexing, lifecycles, or query patterns:

```text
entities + entity_states
propositions + facts + beliefs + disclosures
narrative_threads + scheduled_effects + pressures
actor_drives
```

The following types define that north-star logical model. They are not all required as separate MVP repositories or migrations.

### 9.3 Target entity and branch state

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

### 9.4 Target proposition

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

### 9.5 Target fact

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

A provisional fact becomes confirmed when another meaningful accepted outcome depends on it or an explicit authorial action confirms it.

### 9.6 Target belief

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

### 9.7 Target disclosure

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

### 9.8 Event and causal link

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

### 9.9 Outcome

An outcome is the durable adjudication record for an attempt.

```ts
type Outcome = {
  id: string;
  worldId: string;
  branchId: string;
  turnId: string;
  attemptedAction: string;
  resolution: "succeeds" | "succeeds_with_cost" | "fails" | "remains_unresolved";
  enablingClaimIds: string[];
  obstructingClaimIds: string[];
  resultingEventIds: string[];
  justification: string;
};
```

Additional structured operations are stored with the turn proposal and accepted mutation set.

### 9.10 Target actor drive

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

### 9.11 Target narrative thread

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

### 9.12 Target scheduled effect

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

### 9.13 Target pressure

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

### 9.14 Triggers and conditions

Triggers and conditions use a small inspectable expression vocabulary rather than model-authored executable code.

```ts
type Trigger =
  | { kind: "turn_reached"; turnNumber: number }
  | { kind: "world_time_reached"; timestamp: string }
  | { kind: "location_entered"; locationId: string }
  | { kind: "entities_present"; entityIds: string[] }
  | { kind: "claim_changed"; claimId: string }
  | { kind: "event_occurred"; eventId: string };

type Condition = {
  trigger: Trigger;
  polarity: "is_true" | "is_false";
};
```

The application evaluates this vocabulary deterministically. New condition kinds are added only alongside explicit evaluator and reconstruction tests.

### 9.15 Branches and snapshots

A branch points to its parent branch and fork turn. Active-state queries follow branch lineage without importing records from descendants or siblings.

Snapshots are rebuildable performance caches. Their interval is chosen through profiling rather than fixed in product semantics.

## 10. Living-world scheduler

In the MVP, the scheduler queries the shared `obligations` table by its discriminated kind. The behavioral distinction among optional thread, committed effect, and active process remains mandatory even before the records are physically separated.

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

When normal relevance selection is incomplete or low-confidence, use this fallback ladder:

```text
normal compiled context
→ broaden entity and causal traversal
→ enlarge the recent transcript window
→ include the full active-branch transcript when affordable
→ adjudicate conservatively and preserve uncertainty
```

Stop the turn only when authoritative branch state itself cannot be loaded or verified. A retrieval miss alone does not justify a visible system failure or an invented confident outcome.

## 12. Validation boundary

Classify checks into three tiers.

### 12.1 Hard structural validation

Reject the transaction when:

- it references an undeclared entity;
- it silently overwrites confirmed canon;
- it violates branch isolation;
- it places a unique object in incompatible locations;
- it forgets a due scheduled effect;
- it advances a pressure without syntactically valid trigger data;
- it creates pathological state volume.

Hard validation covers schemas, references, transaction boundaries, trigger syntax, and invariants that ordinary code can decide without interpreting narrative meaning.

### 12.2 Semantic consistency review

Use restricted context, heuristic warnings, or a narrow model critic to review whether:

- a belief has a plausible information source;
- proposed mutations respect the current input mode's authority;
- a complication or cost has sufficient causal support;
- narration reveals hidden information;
- narration contradicts the structured outcome;
- a narration detail should constrain future play;
- an NPC decision follows its beliefs and drives.

A semantic defect triggers one bounded repair or escalation. It is not represented as a deterministic theorem proved by application code.

### 12.3 Quality diagnostics

Log for evaluation without blocking the turn:

- whether a character's motivation is psychologically optimal;
- whether prose is sufficiently dramatic;
- whether an outcome is the most literary possibility;
- formal plot structure;
- incidental sensory color;
- weak pacing, repetition, or generic prose;
- possible but unconfirmed knowledge leakage;
- marginal state that may not deserve persistence.

Use a soft persistence budget rather than rigid per-turn caps. When a response proposes excessive low-value state, repair it by retaining only future-constraining details. Legitimately complex turns may persist more records.

## 13. Player-facing experience

### 13.1 Play surface

Provide:

- scene narration;
- one unrestricted natural-language input;
- optional action examples framed as inspiration rather than available choices;
- save and resume;
- undo by fork;
- branch timeline and comparison;
- journal and known-world view;
- **Why did this happen?**

Ordinary Play input is the primary worldbuilding surface. An explicit Shape World control is added only when direct editing and retcon support is implemented; normal implication-canonization does not depend on it.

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
- If relevance retrieval fails, follow the fallback ladder and adjudicate conservatively.
- Stop only when authoritative branch state cannot be loaded or verified.

## 16. MVP scope

### Include

- one authored nucleus and world grammar;
- ordinary Play input that can imply local facts;
- implication classification and canonization;
- one-call structured resolution for ordinary turns;
- adaptive escalation for pivotal or failed turns;
- compact `entities`, `claims`, and `obligations` storage;
- events, typed links, and outcomes;
- qualitative actor drives represented as claims until dedicated storage is justified;
- one pressure, committed delayed effects, and optional threads represented as obligation kinds;
- explicit retrieval with a fallback ladder;
- save, resume, undo-by-fork, and branch isolation;
- journal and Why view;
- developer state, evidence, and validation inspection;
- 20-turn correctness runs and a 50-turn product gate.

### Defer

- the full Shape World direct-editing and retcon interface;
- normalized proposition, fact, belief, disclosure, drive, thread, effect, and pressure tables;
- universal separate adjudication and narration calls;
- autonomous advisers on ordinary turns;
- 150-turn durability as a launch requirement;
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
- Create the authored nucleus.
- Define short adjudication fixtures and 20/50-turn protocols.
- Store transcripts, state traces, and human ratings.

**Exit criterion:** repeatable baseline runs and scored fixtures exist.

### Milestone 2: Compact ledger, outcomes, and branches

- Implement worlds, branches, turns, branch-scoped entities, compact claims, compact obligations, immutable events, and typed event links.
- Add outcome records, atomic commits, reconstruction, undo-by-fork, and a minimal inspector.

**Exit criterion:** any accepted state can be reconstructed and traced to its branch and causes.

### Milestone 3: Adaptive referee and implicit worldbuilding

- Implement intent and implication compilation.
- Add one-call structured outcome, mutation, and narration for ordinary turns.
- Add hard structural validation, bounded semantic repair, and atomic commit.
- Test provisional, believed, disputed, confirmed, and rejected implications in normal Play mode.

**Exit criterion:** ordinary play can establish consequential local history without a mode switch, and narration cannot override structured outcome fields.

### Milestone 4: Scoped knowledge and delayed world motion

- Implement world, belief, and player-visible claim views over compact storage.
- Add information-acquisition metadata and role-specific context.
- Add one pressure plus thread and scheduled-effect obligation kinds.

**Exit criterion:** characters act from distinct information, a stored delayed consequence resurfaces, and player surfaces do not leak hidden truth.

### Milestone 5: Retrieval, Why, and MVP player loop

- Implement relevance selection and the retrieval fallback ladder.
- Add journal, Why view, save/resume, and branch navigation.
- Add adaptive escalation for irreversible, multi-party, and continuity-sensitive turns.

**Exit criterion:** a 20-turn run passes authority and state checks without developer intervention.

### Milestone 6: Fifty-turn MVP gate

- Compare kernel and transcript-only control over multiple 50-turn runs.
- Score delayed consequences, canon consistency, differentiated knowledge, fairness, explanation quality, and desire to continue.
- Remove or simplify infrastructure that does not improve those measures.

**Exit criterion:** the kernel materially outperforms the control on the launch-gate measures.

### Post-MVP milestone 7: Shape World and storage normalization

- Implement direct-edit previews, dependency analysis, and historical forks.
- Split compact claims and obligations only where measured query patterns or invariants justify it.
- Add separate adjudication, critique, or narration calls only where experiments show a quality gain.

**Exit criterion:** players can deliberately reshape the world without corrupting experienced history.

### Post-MVP milestone 8: Durability

- Run repeated 150-turn campaigns.
- Improve cold-memory retrieval, snapshots, and branch performance based on observed failures.

**Exit criterion:** a new player can complete a coherent 150-turn run without developer intervention.

## 18. Evaluation

### 18.1 Adjudication fixtures

Create focused scenarios verifying that:

- an unobstructed action succeeds;
- an established obstacle changes the result;
- a consequential implication introduced in ordinary play receives a consistent disposition;
- a character memory can exist as belief without becoming automatic world truth;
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

Use three distinct horizons:

- **20 turns:** fast authority, transaction, retrieval, and state-correctness feedback;
- **50 turns:** MVP product comparison and launch gate;
- **150 turns:** post-MVP durability testing.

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

### 18.4 Fifty-turn launch gate

Proceed beyond the MVP only if the kernel materially outperforms the control on:

1. delayed consequences;
2. canon consistency;
3. differentiated character knowledge;
4. outcome fairness and explainability;
5. perceived world persistence;
6. player desire to continue.

Remove or simplify any subsystem that adds complexity without improving these outcomes.

The 150-turn gate begins only after the MVP clears this comparison.

## 19. Risks and controls

| Risk | Control |
|---|---|
| Referee invents resistance for drama | Fiction-first covenant, evidence citations, pivotal critic, adjudication fixtures |
| State bloat | Persist only future-constraining details; soft persistence budget; derived summaries |
| Generic world | One sparse authored nucleus with strong constraints and tone |
| Implicit worldbuilding feels arbitrary | Explicit implication dispositions, provenance, and fiction-first tests |
| Knowledge leakage | Separate logical views over compact claims; role-specific context |
| Forgotten consequences | Mandatory scheduled-effect queue and trigger tests |
| Arbitrary offscreen change | Bounded pressures with explicit advancement conditions and signals |
| NPC inconsistency | Persistent qualitative drives and scoped beliefs |
| Narration changes reality | Locked outcome contract and narration consistency gate |
| Shape World corrupts history | Defer direct editing until impact preview and historical forks exist |
| Excessive model orchestration | One-call ordinary path; escalate only on explicit triggers and measure benefit |
| Retrieval misses old causes | Fallback ladder, typed event links, entity and temporal filters, full-text search, retrieval logs |
| Branch query complexity | Immutable lineage, current-state views, reconstruction tests, profiled snapshots |
| Expensive turns | Role-level telemetry and adaptive deliberation without sacrificing correctness |

## 20. MVP versus target architecture

### Keep in both

- the persistent canon-and-consequence kernel;
- SQLite;
- immutable events and branch-aware turns;
- implicit fact proposals through ordinary play;
- facts that harden through dependency;
- lazy entities;
- bounded context;
- atomic commit;
- delayed consequences;
- Why tracing;
- baseline comparison;
- tiered validation;
- the original infrastructure non-goals.

### Compact for the MVP

- co-locate world, belief, and disclosure data in a discriminated claims table while preserving separate logical views;
- co-locate threads, committed effects, and pressures in a discriminated obligations table while preserving different behavior;
- use one structured call for ordinary turns and escalate selectively;
- hard per-turn expansion caps with a soft persistence budget;
- fixed snapshot intervals with a profiled cache policy;
- 150-turn launch requirements with a 50-turn MVP gate.

### Retain as target architecture

- normalized propositions, facts, beliefs, and disclosures;
- normalized drives, threads, scheduled effects, and pressures;
- separate adjudication, critique, and narration where experiments justify them;
- Shape World previews and historical rewriting through forks;
- 150-turn durability evaluation.

## 21. Final design decision

Build a **focused MVP that can grow into a layered, persistent world referee**, not a transcript wrapper and not a total world simulator.

```text
Implicit local worldbuilding through ordinary play
+ evidence-backed fiction-first adjudication
+ structured outcomes that outrank narration
+ logically distinct truth, belief, and disclosure
+ immutable events and typed causal links
+ compact claims and obligations storage
+ adaptive escalation for pivotal turns
+ lazy materialization
+ inspectable explanations
+ branch-safe authorial revision after the core loop is proven
```

The MVP proves the magic first: players unknowingly author the world by living inside it. The target architecture adds normalization, orchestration, direct editing, and long-horizon durability only after evidence shows where those mechanisms improve play.
