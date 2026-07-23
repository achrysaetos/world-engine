import { describe, expect, it } from "vitest";
import {
  acceptedOperationSchema,
  acceptedTurnDraftSchema,
  acceptedTurnRecordSchema,
  entityRecordSchema,
  eventLinkRecordSchema,
  turnArtifactDraftSchema,
  turnArtifactRecordSchema,
} from "../../src/kernel/schemas.js";
import type {
  ClaimTransitionDraft,
  ObligationTransitionDraft,
} from "../../src/kernel/types.js";

type DraftFixture = {
  worldId: string;
  branchId: string;
  expectedHeadTurnId: string | null;
  playerInput: string;
  entities: Array<Record<string, unknown>>;
  claims: Array<Record<string, unknown>>;
  obligations: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  eventLinks: Array<Record<string, unknown>>;
  outcome: Record<string, unknown>;
  claimTransitions: Array<Record<string, unknown>>;
  obligationTransitions: Array<Record<string, unknown>>;
};

const validDraft = (): DraftFixture => ({
  worldId: "world-1",
  branchId: "branch-1",
  expectedHeadTurnId: "turn-1",
  playerInput: "I open the archive door.",
  entities: [
    {
      key: "mara",
      lineage: { source: "existing", entityId: "entity-mara" },
      type: "character",
      canonicalName: "Mara Venn",
      aliases: ["Mara"],
      status: "materialized",
      introducedByEventKey: "event-opened",
    },
  ],
  claims: [
    {
      key: "claim-unlocked",
      scope: "world",
      subjectEntities: [{ source: "draft", key: "mara" }],
      relationKey: "door_state",
      object: "unlocked",
      text: "Mara unlocked the archive door.",
      stance: "accepts",
      status: "confirmed",
      visibility: "player_known",
      sourceEvent: { source: "draft", key: "event-opened" },
    },
  ],
  obligations: [
    {
      key: "thread-rumor",
      kind: "thread",
      causalStrength: "optional",
      description: "Mara's warning may matter later.",
      sourceEvent: { source: "draft", key: "event-opened" },
      participantEntities: [{ source: "draft", key: "mara" }],
      status: "open",
      salience: "medium",
    },
  ],
  events: [
    {
      key: "event-opened",
      summary: "Mara opened the archive door.",
      participantEntities: [{ source: "draft", key: "mara" }],
    },
  ],
  eventLinks: [],
  outcome: {
    attemptedAction: "Open the archive door.",
    resolution: "succeeds",
    enablingClaims: [{ source: "draft", key: "claim-unlocked" }],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "event-opened" }],
    justification: "The door was already unlocked.",
  },
  claimTransitions: [],
  obligationTransitions: [],
});

const validArtifactDraft = () => ({
  narration: "The compartment opens, revealing a brass key.",
  implicationDispositions: [{
    text: "The compartment contains a brass key.",
    disposition: "stub_entity",
    reason: "The action established a new object without further history.",
    entity: { source: "draft", key: "brass-key" },
    evidenceClaims: [{ source: "existing", id: "claim-archive-map" }],
  }],
  contextSelection: {
    strategy: "full_compact_state_m3",
    included: [{
      kind: "claim",
      id: "claim-archive-map",
      reason: "It establishes the compartment's location.",
    }],
    omitted: [],
    estimatedInputTokens: 1200,
  },
  validationResults: [{
    tier: "hard_structural",
    code: "accepted_turn_valid",
    status: "passed",
    message: "The accepted turn satisfies the kernel contract.",
  }],
  modelAttempts: [{
    provider: "openai",
    model: "gpt-5",
    latencyMs: 125,
    inputTokens: 800,
    outputTokens: 240,
    responseId: "response-1",
  }],
  promptVersion: 1,
  repairCount: 0,
  acceptedResponse: {
    narration: "The compartment opens, revealing a brass key.",
  },
});

describe("acceptedTurnDraftSchema", () => {
  it("parses model-free persisted turn records and rejects narration", () => {
    const record = {
      id: "turn-1",
      worldId: "world-1",
      branchId: "branch-1",
      ordinal: 1,
      playerInput: "I open the archive door.",
      committedAt: "2026-07-23T00:00:00.000Z",
      acceptedOperations: [],
    };

    expect(acceptedTurnRecordSchema.parse(record)).toEqual(record);
    expect(acceptedTurnRecordSchema.safeParse({
      ...record,
      narration: "The door opens.",
    }).success).toBe(false);
  });

  it("accepts a minimal valid AcceptedTurnDraft", () => {
    expect(acceptedTurnDraftSchema.parse(validDraft())).toMatchObject({
      worldId: "world-1",
      branchId: "branch-1",
      expectedHeadTurnId: "turn-1",
      playerInput: "I open the archive door.",
    });
  });

  it("accepts all entity and compact obligation kinds", () => {
    const draft = validDraft();
    draft.entities = ([
      "character",
      "location",
      "object",
      "group",
      "concept",
      "phenomenon",
    ] as const).map((type, index) => ({
      key: `entity-${index}`,
      lineage: { source: "new" as const },
      type,
      aliases: [],
      status: "stub" as const,
      introducedByEventKey: "event-opened",
    }));
    draft.claims[0] = {
      ...draft.claims[0],
      subjectEntities: [{ source: "draft", key: "entity-0" }],
    };
    draft.events[0] = {
      ...draft.events[0],
      participantEntities: [{ source: "draft", key: "entity-0" }],
    };
    draft.obligations = [
      {
        key: "thread-rumor",
        kind: "thread",
        causalStrength: "optional",
        description: "A rumor remains unresolved.",
        sourceEvent: { source: "draft", key: "event-opened" },
        participantEntities: [],
        status: "open",
        salience: "low",
      },
      {
        key: "effect-door",
        kind: "scheduled_effect",
        causalStrength: "committed",
        description: "The door will seal at turn three.",
        sourceEvent: { source: "draft", key: "event-opened" },
        participantEntities: [],
        status: "pending",
        trigger: { kind: "turn_reached", turnNumber: 3 },
        preventionConditions: [],
      },
      {
        key: "pressure-tide",
        kind: "pressure",
        causalStrength: "process",
        name: "The tide",
        objective: "Flood the archive.",
        stage: 0,
        stages: [
          {
            description: "Water reaches the threshold.",
            signals: ["A distant rush."],
            consequences: ["The floor becomes wet."],
          },
        ],
        advancementConditions: [],
        preventionConditions: [],
        sourceEvent: { source: "draft", key: "event-opened" },
        participantEntities: [],
        status: "active",
      },
    ];

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("requires a holder for beliefs and forbids one for world claims", () => {
    const belief = validDraft();
    belief.claims[0] = {
      ...belief.claims[0],
      scope: "belief",
      holderEntity: { source: "draft", key: "mara" },
    };
    expect(acceptedTurnDraftSchema.safeParse(belief).success).toBe(true);

    const missingHolder = validDraft();
    missingHolder.claims[0] = { ...missingHolder.claims[0], scope: "belief" };
    expect(acceptedTurnDraftSchema.safeParse(missingHolder).success).toBe(false);

    const worldWithHolder = validDraft();
    worldWithHolder.claims[0] = {
      ...worldWithHolder.claims[0],
      holderEntity: { source: "draft", key: "mara" },
    };
    expect(acceptedTurnDraftSchema.safeParse(worldWithHolder).success).toBe(false);
  });

  it("validates obligation status and payload by kind", () => {
    const invalidThread = validDraft();
    invalidThread.obligations[0] = {
      ...invalidThread.obligations[0],
      status: "pending",
    };
    expect(acceptedTurnDraftSchema.safeParse(invalidThread).success).toBe(false);

    const invalidEffect = validDraft();
    invalidEffect.obligations[0] = {
      key: "effect-door",
      kind: "scheduled_effect",
      causalStrength: "committed",
      description: "The door will seal.",
      sourceEvent: { source: "draft", key: "event-opened" },
      participantEntities: [],
      status: "open",
      trigger: { kind: "turn_reached", turnNumber: 3 },
      preventionConditions: [],
    };
    expect(acceptedTurnDraftSchema.safeParse(invalidEffect).success).toBe(false);

    const invalidPressure = validDraft();
    invalidPressure.obligations[0] = {
      key: "pressure-tide",
      kind: "pressure",
      causalStrength: "process",
      name: "The tide",
      objective: "Flood the archive.",
      stage: 0,
      stages: [],
      advancementConditions: [],
      preventionConditions: [],
      sourceEvent: { source: "draft", key: "event-opened" },
      participantEntities: [],
      status: "due",
    };
    expect(acceptedTurnDraftSchema.safeParse(invalidPressure).success).toBe(false);
  });

  it("rejects duplicate local keys", () => {
    const draft = validDraft();
    draft.events.push({ ...draft.events[0] });

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("rejects blank IDs, text, and player input", () => {
    for (const field of ["worldId", "branchId", "playerInput"] as const) {
      const draft = validDraft();
      draft[field] = "  ";
      expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
    }

    const blankText = validDraft();
    blankText.claims[0] = { ...blankText.claims[0], text: "  " };
    expect(acceptedTurnDraftSchema.safeParse(blankText).success).toBe(false);
  });

  it("rejects malformed causal links and outcome references", () => {
    const unknownEvent = validDraft();
    unknownEvent.eventLinks = [
      {
        fromEvent: { source: "draft", key: "event-missing" },
        toEvent: { source: "draft", key: "event-opened" },
        type: "caused_by",
      },
    ];
    expect(acceptedTurnDraftSchema.safeParse(unknownEvent).success).toBe(false);

    const badOutcome = validDraft();
    badOutcome.outcome.resultingEvents = [{ source: "draft", key: "event-missing" }];
    expect(acceptedTurnDraftSchema.safeParse(badOutcome).success).toBe(false);
  });

  it("rejects unknown fields in strict object schemas", () => {
    const draft = { ...validDraft(), unrecognized: true };

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("requires transition causes in the schema and public draft types", () => {
    const draft = validDraft();
    draft.claimTransitions = [
      { claim: { source: "draft", key: "claim-unlocked" }, status: "invalidated" },
    ];
    draft.obligationTransitions = [
      { obligation: { source: "draft", key: "thread-rumor" }, status: "resolved" },
    ];

    const result = acceptedTurnDraftSchema.safeParse(draft);
    expect(result.success).toBe(false);
    if (result.success) throw new Error("Expected missing causes to be rejected");
    expect(result.error.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: "invalid_type",
        path: ["claimTransitions", 0, "causedByEvent"],
      }),
      expect.objectContaining({
        code: "invalid_type",
        path: ["obligationTransitions", 0, "causedByEvent"],
      }),
    ]));

    const validClaimTransition: ClaimTransitionDraft = {
      claim: { source: "draft", key: "claim-unlocked" },
      status: "invalidated",
      causedByEvent: { source: "draft", key: "event-opened" },
    };
    const validObligationTransition: ObligationTransitionDraft = {
      obligation: { source: "draft", key: "thread-rumor" },
      status: "resolved",
      causedByEvent: { source: "draft", key: "event-opened" },
    };
    const claimCauseSource = (transition: ClaimTransitionDraft) =>
      transition.causedByEvent.source;
    const obligationCauseSource = (transition: ObligationTransitionDraft) =>
      transition.causedByEvent.source;
    expect(claimCauseSource(validClaimTransition)).toBe("draft");
    expect(obligationCauseSource(validObligationTransition)).toBe("draft");

    // @ts-expect-error Claim transitions require causedByEvent.
    const missingClaimCause: ClaimTransitionDraft = {
      claim: { source: "draft", key: "claim-unlocked" },
      status: "invalidated",
    };
    // @ts-expect-error Obligation transitions require causedByEvent.
    const missingObligationCause: ObligationTransitionDraft = {
      obligation: { source: "draft", key: "thread-rumor" },
      status: "resolved",
    };
    expect(missingClaimCause).not.toHaveProperty("causedByEvent");
    expect(missingObligationCause).not.toHaveProperty("causedByEvent");
  });

  it("requires a causal target to predate the event it explains", () => {
    const draft = validDraft();
    draft.events.push({
      key: "event-closed",
      summary: "The archive door closes.",
      participantEntities: [{ source: "draft", key: "mara" }],
    });
    draft.eventLinks = [
      {
        fromEvent: { source: "draft", key: "event-opened" },
        toEvent: { source: "draft", key: "event-closed" },
        type: "caused_by",
      },
    ];

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("accepts existing references without checking database visibility", () => {
    const draft = validDraft();
    draft.claims[0] = {
      ...draft.claims[0],
      subjectEntities: [{ source: "existing", id: "entity-prior" }],
      sourceEvent: { source: "existing", id: "event-prior" },
    };
    draft.obligations[0] = {
      key: "effect-prior",
      kind: "scheduled_effect",
      causalStrength: "committed",
      description: "A prior effect remains pending.",
      sourceEvent: { source: "existing", id: "event-prior" },
      participantEntities: [{ source: "existing", id: "entity-prior" }],
      status: "pending",
      trigger: {
        kind: "location_entered",
        locationEntity: { source: "existing", id: "location-prior" },
      },
      preventionConditions: [{
        trigger: { kind: "event_occurred", event: { source: "existing", id: "event-prior" } },
        polarity: "is_false",
      }],
    };
    draft.obligations.push({
      key: "pressure-prior",
      kind: "pressure",
      causalStrength: "process",
      name: "Prior pressure",
      objective: "Advance prior plans.",
      stage: 0,
      stages: [{ description: "The pressure rises.", signals: [], consequences: [] }],
      advancementConditions: [{
        trigger: { kind: "claim_changed", claim: { source: "existing", id: "claim-prior" } },
        polarity: "is_true",
      }, {
        trigger: { kind: "entities_present", entities: [{ source: "existing", id: "entity-prior" }] },
        polarity: "is_true",
      }],
      preventionConditions: [],
      sourceEvent: { source: "existing", id: "event-prior" },
      participantEntities: [],
      status: "active",
    });
    draft.events[0] = {
      ...draft.events[0],
      participantEntities: [{ source: "existing", id: "entity-prior" }],
      locationEntity: { source: "existing", id: "location-prior" },
    };
    draft.outcome = {
      ...draft.outcome,
      enablingClaims: [{ source: "existing", id: "claim-prior" }],
    };
    draft.claimTransitions = [{
      claim: { source: "existing", id: "claim-prior" },
      status: "confirmed",
      causedByEvent: { source: "existing", id: "event-prior" },
    }];
    draft.obligationTransitions = [{
      obligation: { source: "existing", id: "obligation-prior" },
      status: "resolved",
      causedByEvent: { source: "existing", id: "event-prior" },
    }];
    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(true);
  });

  it("rejects existing references when creating event links and outcomes", () => {
    const draft = validDraft();
    draft.eventLinks = [{
      fromEvent: { source: "existing", id: "event-current" },
      toEvent: { source: "existing", id: "event-prior" },
      type: "caused_by",
    }];
    draft.outcome = {
      ...draft.outcome,
      resultingEvents: [{ source: "existing", id: "event-prior" }],
    };

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("rejects draft references that point at the wrong record kind", () => {
    const draft = validDraft();
    draft.claims[0] = {
      ...draft.claims[0],
      subjectEntities: [{ source: "draft", key: "event-opened" }],
    };

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("requires the expected head and rejects narration on accepted drafts", () => {
    const { expectedHeadTurnId: _expectedHeadTurnId, ...missingHead } = validDraft();
    expect(acceptedTurnDraftSchema.safeParse(missingHead).success).toBe(false);

    const withNarration = { ...validDraft(), narration: "Unrequested field." };
    expect(acceptedTurnDraftSchema.safeParse(withNarration).success).toBe(false);

    expect(acceptedTurnDraftSchema.safeParse({
      ...validDraft(),
      expectedHeadTurnId: null,
    }).success).toBe(true);
  });

  it("uses the compact event-link and accepted-operation record shapes", () => {
    expect(eventLinkRecordSchema.safeParse({
      fromEventId: "event-2",
      toEventId: "event-1",
      type: "caused_by",
    }).success).toBe(true);
    expect(eventLinkRecordSchema.safeParse({
      worldId: "world-1",
      fromEventId: "event-2",
      toEventId: "event-1",
      type: "caused_by",
    }).success).toBe(false);
    expect(acceptedOperationSchema.safeParse({
      kind: "put_entity",
      entity: {
        id: "entity-1",
        lineageId: "lineage-1",
        worldId: "world-1",
        branchId: "branch-1",
        type: "character",
        aliases: [],
        status: "stub",
        introducedByEventId: "event-1",
      },
    }).success).toBe(true);
    expect(acceptedOperationSchema.safeParse({
      kind: "transition_claim",
      claimId: "claim-1",
      status: "invalidated",
      causedByEventId: "event-2",
      validUntilEventId: "event-2",
    }).success).toBe(true);
    expect(acceptedOperationSchema.safeParse({
      kind: "event_created",
      event: {},
    }).success).toBe(false);
  });

  it("accepts only the optional player_character entity role", () => {
    const draft = validDraft();
    draft.entities[0] = {
      ...draft.entities[0],
      role: "player_character",
    };
    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(true);

    const entity = {
      id: "entity-1",
      lineageId: "lineage-1",
      worldId: "world-1",
      branchId: "branch-1",
      type: "character",
      role: "player_character",
      aliases: [],
      status: "materialized",
      introducedByEventId: "event-1",
    };
    expect(entityRecordSchema.safeParse(entity).success).toBe(true);
    expect(acceptedOperationSchema.safeParse({
      kind: "put_entity",
      entity,
    }).success).toBe(true);

    expect(acceptedTurnDraftSchema.safeParse({
      ...draft,
      entities: [{ ...draft.entities[0], role: "non_player_character" }],
    }).success).toBe(false);
    expect(entityRecordSchema.safeParse({
      ...entity,
      role: "non_player_character",
    }).success).toBe(false);
  });
});

describe("turnArtifactDraftSchema", () => {
  it("accepts strict model-resolved artifact drafts and persisted records", () => {
    const draft = validArtifactDraft();
    expect(turnArtifactDraftSchema.parse(draft)).toEqual(draft);
    expect(turnArtifactRecordSchema.parse({
      turnId: "turn-1",
      ...draft,
      implicationDispositions: [{
        text: "The compartment contains a brass key.",
        disposition: "stub_entity",
        reason: "The action established a new object without further history.",
        entityId: "entity-brass-key",
        evidenceClaimIds: ["claim-archive-map"],
      }],
    })).toMatchObject({
      turnId: "turn-1",
      implicationDispositions: [{
        entityId: "entity-brass-key",
        evidenceClaimIds: ["claim-archive-map"],
      }],
    });
  });

  it("rejects invalid literals, blank narration, and non-JSON responses", () => {
    const draft = validArtifactDraft();
    const invalid = [
      { ...draft, narration: "  " },
      { ...draft, promptVersion: 2 },
      { ...draft, repairCount: 2 },
      {
        ...draft,
        contextSelection: {
          ...draft.contextSelection,
          omitted: ["claim-omitted"],
        },
      },
      { ...draft, acceptedResponse: undefined },
      {
        ...draft,
        modelAttempts: [{ ...draft.modelAttempts[0], latencyMs: -1 }],
      },
    ];

    invalid.forEach((artifact) => {
      expect(turnArtifactDraftSchema.safeParse(artifact).success).toBe(false);
    });
  });

  it("rejects unknown fields throughout the artifact contract", () => {
    const draft = validArtifactDraft();
    const invalid = [
      { ...draft, unknown: true },
      {
        ...draft,
        implicationDispositions: [{
          ...draft.implicationDispositions[0],
          unknown: true,
        }],
      },
      {
        ...draft,
        contextSelection: {
          ...draft.contextSelection,
          unknown: true,
        },
      },
      {
        ...draft,
        validationResults: [{
          ...draft.validationResults[0],
          unknown: true,
        }],
      },
      {
        ...draft,
        modelAttempts: [{
          ...draft.modelAttempts[0],
          unknown: true,
        }],
      },
    ];

    invalid.forEach((artifact) => {
      expect(turnArtifactDraftSchema.safeParse(artifact).success).toBe(false);
    });
  });
});
