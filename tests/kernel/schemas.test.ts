import { describe, expect, it } from "vitest";
import { acceptedTurnDraftSchema } from "../../src/kernel/schemas.js";

type DraftFixture = {
  worldId: string;
  branchId: string;
  playerInput: string;
  narration: string;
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
  playerInput: "I open the archive door.",
  narration: "The archive door opens at last.",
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
      subjectEntityKeys: ["mara"],
      relationKey: "door_state",
      object: "unlocked",
      text: "Mara unlocked the archive door.",
      stance: "accepts",
      status: "confirmed",
      visibility: "player_known",
      sourceEventKey: "event-opened",
    },
  ],
  obligations: [
    {
      key: "thread-rumor",
      kind: "thread",
      causalStrength: "optional",
      description: "Mara's warning may matter later.",
      sourceEventKey: "event-opened",
      participantEntityKeys: ["mara"],
      status: "open",
      salience: "medium",
    },
  ],
  events: [
    {
      key: "event-opened",
      summary: "Mara opened the archive door.",
      participantEntityKeys: ["mara"],
    },
  ],
  eventLinks: [],
  outcome: {
    attemptedAction: "Open the archive door.",
    resolution: "succeeds",
    enablingClaimKeys: ["claim-unlocked"],
    obstructingClaimKeys: [],
    resultingEventKeys: ["event-opened"],
    justification: "The door was already unlocked.",
  },
  claimTransitions: [],
  obligationTransitions: [],
});

describe("acceptedTurnDraftSchema", () => {
  it("accepts a minimal valid AcceptedTurnDraft", () => {
    expect(acceptedTurnDraftSchema.parse(validDraft())).toMatchObject({
      worldId: "world-1",
      branchId: "branch-1",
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
      subjectEntityKeys: ["entity-0"],
    };
    draft.events[0] = {
      ...draft.events[0],
      participantEntityKeys: ["entity-0"],
    };
    draft.obligations = [
      {
        key: "thread-rumor",
        kind: "thread",
        causalStrength: "optional",
        description: "A rumor remains unresolved.",
        sourceEventKey: "event-opened",
        participantEntityKeys: [],
        status: "open",
        salience: "low",
      },
      {
        key: "effect-door",
        kind: "scheduled_effect",
        causalStrength: "committed",
        description: "The door will seal at turn three.",
        sourceEventKey: "event-opened",
        participantEntityKeys: [],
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
        sourceEventKey: "event-opened",
        participantEntityKeys: [],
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
      holderEntityKey: "mara",
    };
    expect(acceptedTurnDraftSchema.safeParse(belief).success).toBe(true);

    const missingHolder = validDraft();
    missingHolder.claims[0] = { ...missingHolder.claims[0], scope: "belief" };
    expect(acceptedTurnDraftSchema.safeParse(missingHolder).success).toBe(false);

    const worldWithHolder = validDraft();
    worldWithHolder.claims[0] = {
      ...worldWithHolder.claims[0],
      holderEntityKey: "mara",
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
      sourceEventKey: "event-opened",
      participantEntityKeys: [],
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
      sourceEventKey: "event-opened",
      participantEntityKeys: [],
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
        fromEventKey: "event-opened",
        toEventKey: "event-missing",
        type: "caused_by",
      },
    ];
    expect(acceptedTurnDraftSchema.safeParse(unknownEvent).success).toBe(false);

    const badOutcome = validDraft();
    badOutcome.outcome.resultingEventKeys = ["event-missing"];
    expect(acceptedTurnDraftSchema.safeParse(badOutcome).success).toBe(false);
  });

  it("rejects unknown fields in strict object schemas", () => {
    const draft = { ...validDraft(), unrecognized: true };

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("requires transitions to cite a causal event", () => {
    const draft = validDraft();
    draft.claimTransitions = [
      { claimKey: "claim-unlocked", status: "invalidated" },
    ];
    draft.obligationTransitions = [
      { obligationKey: "thread-rumor", status: "resolved" },
    ];

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });

  it("requires a causal target to predate the event it explains", () => {
    const draft = validDraft();
    draft.events.push({
      key: "event-closed",
      summary: "The archive door closes.",
      participantEntityKeys: ["mara"],
    });
    draft.eventLinks = [
      {
        fromEventKey: "event-opened",
        toEventKey: "event-closed",
        type: "caused_by",
      },
    ];

    expect(acceptedTurnDraftSchema.safeParse(draft).success).toBe(false);
  });
});
