import { describe, expect, it } from "vitest";
import { compileRefereeProposal } from
  "../../src/referee/compile-referee-proposal.js";
import type {
  ClaimRecord,
  EntityRecord,
  EventRecord,
  ObligationRecord,
} from "../../src/kernel/types.js";
import type {
  CompileRefereeProposalInput,
  RefereeTurnProposal,
} from "../../src/referee/types.js";

const firstTurnProposal = (): RefereeTurnProposal => ({
  interpretation: {
    attemptedAction: "Enter the archive.",
    explicitAssertions: [],
    impliedLocalFacts: [],
    characterMemoryClaims: [],
    referencedEntityIds: [],
    playerCharacterEntity: { source: "draft", key: "player" },
    materialAmbiguity: null,
    requestedScope: "self",
  },
  implications: [],
  mutations: {
    entities: [{
      key: "player",
      lineage: { source: "new" },
      type: "character",
      role: "player_character",
      canonicalName: "Mara",
      aliases: [],
      status: "materialized",
      description: null,
      introducedByEventKey: "arrival",
      validUntilEventKey: null,
    }],
    claims: [],
    obligations: [],
    events: [{
      key: "arrival",
      summary: "Mara enters the archive.",
      participantEntities: [{ source: "draft", key: "player" }],
      locationEntity: null,
    }],
    eventLinks: [],
    claimTransitions: [],
    obligationTransitions: [],
  },
  outcome: {
    attemptedAction: "Enter the archive.",
    resolution: "succeeds",
    enablingClaims: [],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "arrival" }],
    justification: "Nothing established prevents entry.",
  },
  narrationBinding: {
    resolution: "succeeds",
    resultingEventKeys: ["arrival"],
  },
  narration: "Mara steps into the quiet archive.",
});

const visiblePlayer = (): EntityRecord => ({
  id: "entity-player",
  lineageId: "lineage-player",
  worldId: "world-1",
  branchId: "branch-1",
  type: "character",
  role: "player_character",
  canonicalName: "Mara",
  aliases: [],
  status: "materialized",
  description: "An archivist.",
  introducedByEventId: "event-origin",
});

const visibleLocation = (): EntityRecord => ({
  id: "entity-archive",
  lineageId: "lineage-archive",
  worldId: "world-1",
  branchId: "branch-1",
  type: "location",
  canonicalName: "Archive",
  aliases: [],
  status: "materialized",
  introducedByEventId: "event-origin",
});

const visibleEvent = (): EventRecord => ({
  id: "event-origin",
  worldId: "world-1",
  branchId: "branch-1",
  turnId: "turn-1",
  summary: "Mara arrived outside the archive.",
  participantIds: ["entity-player"],
  locationId: "entity-archive",
});

const visibleClaim = (): ClaimRecord => ({
  id: "claim-door-locked",
  worldId: "world-1",
  branchId: "branch-1",
  scope: "world",
  subjectEntityIds: ["entity-archive"],
  relationKey: "door_state",
  object: "locked",
  text: "The archive door is locked.",
  stance: "accepts",
  confidence: "certain",
  status: "confirmed",
  visibility: "player_known",
  sourceEventId: "event-origin",
});

const draftDoorClaim = (
  key: string,
  object: string,
  status: "provisional" | "confirmed" | "disputed" = "confirmed",
): RefereeTurnProposal["mutations"]["claims"][number] => ({
  key,
  scope: "world",
  holderEntity: null,
  subjectEntities: [{ source: "existing", id: "entity-archive" }],
  relationKey: "door_state",
  object,
  text: `The archive door is ${object}.`,
  stance: "accepts",
  confidence: status === "confirmed" ? "certain" : "suspected",
  status,
  visibility: "player_known",
  sourceEvent: { source: "draft", key: "arrival" },
  learnedByEvent: null,
  disclosedByEvent: null,
  validUntilEvent: null,
});

const visibleObligation = (): ObligationRecord => ({
  id: "obligation-watch",
  worldId: "world-1",
  branchId: "branch-1",
  kind: "thread",
  causalStrength: "optional",
  description: "A watchman may return.",
  salience: "medium",
  status: "open",
  sourceEventId: "event-origin",
  participantEntityIds: ["entity-player"],
});

const compileInput = (
  proposal: RefereeTurnProposal = firstTurnProposal(),
  visibleRecords: CompileRefereeProposalInput["visibleRecords"] = {
    entities: [],
    claims: [],
    obligations: [],
    events: [],
  },
): CompileRefereeProposalInput => ({
  proposal,
  worldId: "world-1",
  branchId: "branch-1",
  expectedHeadTurnId: visibleRecords.events.length > 0 ? "turn-1" : null,
  playerInput: "I enter the archive.",
  visibleRecords,
});

const issueCodes = (
  result: ReturnType<typeof compileRefereeProposal>,
): string[] => result.status === "accepted"
  ? []
  : result.issues.map(({ code }) => code);

const laterTurnProposal = (): RefereeTurnProposal => {
  const proposal = firstTurnProposal();
  proposal.interpretation.referencedEntityIds = [
    "entity-player",
    "entity-archive",
  ];
  proposal.interpretation.playerCharacterEntity = {
    source: "existing",
    id: "entity-player",
  };
  proposal.mutations.entities = [];
  proposal.mutations.events[0] = {
    ...proposal.mutations.events[0]!,
    participantEntities: [{ source: "existing", id: "entity-player" }],
    locationEntity: { source: "existing", id: "entity-archive" },
  };
  return proposal;
};

describe("compileRefereeProposal", () => {
  it("accepts a minimal successful proposal and owns scope fields", () => {
    const result = compileRefereeProposal(compileInput());

    expect(result.status).toBe("accepted");
    if (result.status !== "accepted") return;
    expect(result.draft).toMatchObject({
      worldId: "world-1",
      branchId: "branch-1",
      expectedHeadTurnId: null,
      playerInput: "I enter the archive.",
    });
    expect(result.validationResults).toEqual(expect.arrayContaining([
      expect.objectContaining({
        tier: "hard_structural",
        code: "accepted_turn_valid",
        status: "passed",
      }),
      expect.objectContaining({
        code: "narration_binding_valid",
        status: "passed",
      }),
    ]));
    expect(result.lockedPayload).toEqual({
      implications: [],
      interpretation: firstTurnProposal().interpretation,
      mutations: firstTurnProposal().mutations,
      outcome: firstTurnProposal().outcome,
    });
  });

  it("normalizes nullable model fields to omitted kernel fields", () => {
    const proposal = firstTurnProposal();
    proposal.mutations.claims = [{
      key: "dust",
      scope: "world",
      holderEntity: null,
      subjectEntities: [{ source: "draft", key: "player" }],
      relationKey: null,
      object: null,
      text: "Dust hangs in the air.",
      stance: "accepts",
      confidence: null,
      status: "provisional",
      visibility: "player_known",
      sourceEvent: { source: "draft", key: "arrival" },
      learnedByEvent: null,
      disclosedByEvent: null,
      validUntilEvent: null,
    }];
    proposal.mutations.obligations = [{
      key: "search-pressure",
      kind: "pressure",
      causalStrength: "process",
      name: "The search",
      actorOrForce: null,
      objective: "Find the intruder.",
      stage: 0,
      stages: [{
        description: "The search begins.",
        signals: [],
        consequences: [],
      }],
      advancementConditions: [],
      preventionConditions: [],
      status: "active",
      sourceEvent: { source: "draft", key: "arrival" },
      participantEntities: [],
    }];

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("accepted");
    if (result.status !== "accepted") return;
    expect(result.draft.entities[0]).not.toHaveProperty("description");
    expect(result.draft.entities[0]).not.toHaveProperty("validUntilEventKey");
    expect(result.draft.claims[0]).not.toHaveProperty("holderEntity");
    expect(result.draft.claims[0]).not.toHaveProperty("relationKey");
    expect(result.draft.claims[0]).not.toHaveProperty("object");
    expect(result.draft.claims[0]).not.toHaveProperty("confidence");
    expect(result.draft.obligations[0]).not.toHaveProperty("actorOrForce");
    expect(result.draft.events[0]).not.toHaveProperty("locationEntity");
  });

  it("compiles every implication disposition to the required target", () => {
    const proposal = firstTurnProposal();
    proposal.mutations.entities.push({
      key: "brass-key",
      lineage: { source: "new" },
      type: "object",
      role: null,
      canonicalName: "Brass key",
      aliases: [],
      status: "stub",
      description: null,
      introducedByEventKey: "arrival",
      validUntilEventKey: null,
    });
    proposal.mutations.claims = [
      {
        key: "provisional",
        scope: "world",
        holderEntity: null,
        subjectEntities: [{ source: "draft", key: "player" }],
        relationKey: null,
        object: null,
        text: "The floor may be hollow.",
        stance: "accepts",
        confidence: "suspected",
        status: "provisional",
        visibility: "player_known",
        sourceEvent: { source: "draft", key: "arrival" },
        learnedByEvent: null,
        disclosedByEvent: null,
        validUntilEvent: null,
      },
      {
        key: "confirmed",
        scope: "world",
        holderEntity: null,
        subjectEntities: [{ source: "draft", key: "player" }],
        relationKey: "is_inside",
        object: "archive",
        text: "Mara is inside the archive.",
        stance: "accepts",
        confidence: "certain",
        status: "confirmed",
        visibility: "player_known",
        sourceEvent: { source: "draft", key: "arrival" },
        learnedByEvent: null,
        disclosedByEvent: null,
        validUntilEvent: null,
      },
      {
        key: "belief",
        scope: "belief",
        holderEntity: { source: "draft", key: "player" },
        subjectEntities: [{ source: "draft", key: "player" }],
        relationKey: null,
        object: null,
        text: "Mara believes the watchman is nearby.",
        stance: "accepts",
        confidence: "suspected",
        status: "provisional",
        visibility: "player_known",
        sourceEvent: { source: "draft", key: "arrival" },
        learnedByEvent: null,
        disclosedByEvent: null,
        validUntilEvent: null,
      },
      {
        key: "disputed",
        scope: "world",
        holderEntity: null,
        subjectEntities: [{ source: "draft", key: "player" }],
        relationKey: null,
        object: null,
        text: "Someone disputes that the archive is abandoned.",
        stance: "uncertain",
        confidence: null,
        status: "disputed",
        visibility: "player_known",
        sourceEvent: { source: "draft", key: "arrival" },
        learnedByEvent: null,
        disclosedByEvent: null,
        validUntilEvent: null,
      },
    ];
    const implicationTargets: Array<[
      RefereeTurnProposal["implications"][number]["disposition"],
      string | null,
      string | null,
    ]> = [
      ["ephemeral_color", null, null],
      ["provisional_world_claim", "provisional", null],
      ["confirmed_world_claim", "confirmed", null],
      ["character_belief", "belief", null],
      ["disputed_claim", "disputed", null],
      ["stub_entity", null, "brass-key"],
      ["rejected_assertion", null, null],
    ];
    proposal.implications = implicationTargets.map(
      ([disposition, claimKey, entityKey], index) => ({
      text: `Implication ${index}`,
      disposition,
      reason: "The persisted target matches the disposition.",
      claimKey,
      entityKey,
      evidenceClaims: [],
      }),
    );

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("accepted");
    if (result.status !== "accepted") return;
    expect(result.implicationDispositions).toHaveLength(7);
    expect(result.implicationDispositions[1]).toMatchObject({
      disposition: "provisional_world_claim",
      claim: { source: "draft", key: "provisional" },
    });
    expect(result.implicationDispositions[5]).toMatchObject({
      disposition: "stub_entity",
      entity: { source: "draft", key: "brass-key" },
    });
    expect(result.implicationDispositions[0]).not.toHaveProperty("claim");
    expect(result.implicationDispositions[6]).not.toHaveProperty("entity");
  });

  it.each([
    ["ephemeral_color", "confirmed", null],
    ["ephemeral_color", null, "player"],
    ["rejected_assertion", "confirmed", null],
    ["rejected_assertion", null, "player"],
    ["provisional_world_claim", "confirmed", null],
    ["confirmed_world_claim", "provisional", null],
    ["character_belief", "confirmed", null],
    ["disputed_claim", "confirmed", null],
    ["stub_entity", null, "player"],
    ["provisional_world_claim", null, null],
    ["confirmed_world_claim", null, null],
    ["character_belief", null, null],
    ["disputed_claim", null, null],
    ["stub_entity", null, null],
  ] as const)(
    "rejects %s with the wrong or forbidden target",
    (disposition, claimKey, entityKey) => {
      const proposal = firstTurnProposal();
      proposal.mutations.claims = [
        {
          key: "confirmed",
          scope: "world",
          holderEntity: null,
          subjectEntities: [{ source: "draft", key: "player" }],
          relationKey: null,
          object: null,
          text: "A confirmed claim.",
          stance: "accepts",
          confidence: null,
          status: "confirmed",
          visibility: "player_known",
          sourceEvent: { source: "draft", key: "arrival" },
          learnedByEvent: null,
          disclosedByEvent: null,
          validUntilEvent: null,
        },
        {
          key: "provisional",
          scope: "world",
          holderEntity: null,
          subjectEntities: [{ source: "draft", key: "player" }],
          relationKey: null,
          object: null,
          text: "A provisional claim.",
          stance: "accepts",
          confidence: null,
          status: "provisional",
          visibility: "player_known",
          sourceEvent: { source: "draft", key: "arrival" },
          learnedByEvent: null,
          disclosedByEvent: null,
          validUntilEvent: null,
        },
      ];
      proposal.implications = [{
        text: "An implication.",
        disposition,
        reason: "Test mapping.",
        claimKey,
        entityKey,
        evidenceClaims: [],
      }];

      const result = compileRefereeProposal(compileInput(proposal));
      expect(result.status).toBe("invalid");
      expect(issueCodes(result)).toContain("implication_target_invalid");
    },
  );

  it("rejects a dangling draft evidence-claim reference", () => {
    const proposal = firstTurnProposal();
    proposal.implications = [{
      text: "The archive feels watched.",
      disposition: "ephemeral_color",
      reason: "The feeling is not persisted.",
      claimKey: null,
      entityKey: null,
      evidenceClaims: [{ source: "draft", key: "missing-claim" }],
    }];

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("implication_evidence_invalid");
  });

  it.each(["fails", "succeeds_with_cost"] as const)(
    "requires obstructing claims when the outcome %s",
    (resolution) => {
      const proposal = firstTurnProposal();
      proposal.outcome.resolution = resolution;
      proposal.narrationBinding.resolution = resolution;

      const result = compileRefereeProposal(compileInput(proposal));
      expect(result.status).toBe("invalid");
      expect(issueCodes(result)).toContain("obstructing_claim_required");
    },
  );

  it("returns narration_invalid with a locked validated draft for resolution mismatch", () => {
    const proposal = firstTurnProposal();
    proposal.narrationBinding.resolution = "fails";

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("narration_invalid");
    if (result.status !== "narration_invalid") return;
    expect(issueCodes(result)).toEqual(["narration_resolution_mismatch"]);
    expect(result.draft.outcome.resolution).toBe("succeeds");
    expect(result.lockedPayload).not.toHaveProperty("narration");
    expect(result.lockedPayload).not.toHaveProperty("narrationBinding");
  });

  it("returns narration_invalid for a resulting-event key-set mismatch", () => {
    const proposal = firstTurnProposal();
    proposal.narrationBinding.resultingEventKeys = ["different-event"];

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("narration_invalid");
    expect(issueCodes(result)).toEqual(["narration_events_mismatch"]);
  });

  it("returns invalid when narration and protected content both fail", () => {
    const proposal = firstTurnProposal();
    proposal.narrationBinding.resolution = "fails";
    proposal.implications = [{
      text: "A false target.",
      disposition: "confirmed_world_claim",
      reason: "This target is intentionally absent.",
      claimKey: null,
      entityKey: null,
      evidenceClaims: [],
    }];

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("implication_target_invalid");
    expect(issueCodes(result)).not.toContain("narration_resolution_mismatch");
  });

  it("keeps the protected lock byte-identical for narration-only repair", () => {
    const original = firstTurnProposal();
    original.narrationBinding.resolution = "fails";
    const locked = compileRefereeProposal(compileInput(original));
    expect(locked.status).toBe("narration_invalid");
    if (locked.status !== "narration_invalid") return;

    const repaired = structuredClone(original);
    repaired.narration = "Mara crosses the archive threshold.";
    repaired.narrationBinding.resolution = "succeeds";
    const accepted = compileRefereeProposal(compileInput(repaired));
    expect(accepted.status).toBe("accepted");
    if (accepted.status !== "accepted") return;
    expect(JSON.stringify(accepted.lockedPayload)).toBe(
      JSON.stringify(locked.lockedPayload),
    );
  });

  it.each([
    ["entity", (proposal: RefereeTurnProposal) => {
      proposal.mutations.events[0]!.participantEntities = [
        { source: "existing", id: "missing-entity" },
      ];
    }, "existing_entity_not_visible"],
    ["claim", (proposal: RefereeTurnProposal) => {
      proposal.outcome.enablingClaims = [
        { source: "existing", id: "missing-claim" },
      ];
    }, "existing_claim_not_visible"],
    ["obligation", (proposal: RefereeTurnProposal) => {
      proposal.mutations.obligationTransitions = [{
        obligation: { source: "existing", id: "missing-obligation" },
        status: "resolved",
        causedByEvent: { source: "draft", key: "arrival" },
      }];
    }, "existing_obligation_not_visible"],
    ["event", (proposal: RefereeTurnProposal) => {
      proposal.mutations.claimTransitions = [{
        claim: { source: "existing", id: "claim-door-locked" },
        status: "invalidated",
        causedByEvent: { source: "existing", id: "missing-event" },
      }];
    }, "existing_event_not_visible"],
  ] as const)(
    "rejects an unrecognized existing %s reference",
    (_kind, mutate, code) => {
      const proposal = laterTurnProposal();
      mutate(proposal);
      const result = compileRefereeProposal(compileInput(proposal, {
        entities: [visiblePlayer(), visibleLocation()],
        claims: [visibleClaim()],
        obligations: [visibleObligation()],
        events: [visibleEvent()],
      }));
      expect(result.status).toBe("invalid");
      expect(issueCodes(result)).toContain(code);
    },
  );

  it("rejects an invisible branch-local entity lineage", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.entities = [{
      key: "missing-lineage",
      lineage: { source: "existing", entityId: "missing-entity" },
      type: "character",
      role: null,
      canonicalName: null,
      aliases: [],
      status: "materialized",
      description: null,
      introducedByEventKey: "arrival",
      validUntilEventKey: null,
    }];
    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim()],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));
    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("entity_lineage_not_visible");
  });

  it("rejects interpretation entity IDs absent from branch context", () => {
    const proposal = firstTurnProposal();
    proposal.interpretation.referencedEntityIds = ["missing-entity"];

    const result = compileRefereeProposal(compileInput(proposal));
    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("interpreted_entity_not_visible");
  });

  it("requires the first-turn draft player role and the later visible player", () => {
    const first = firstTurnProposal();
    first.interpretation.playerCharacterEntity = {
      source: "draft",
      key: "missing-player",
    };
    expect(issueCodes(compileRefereeProposal(compileInput(first)))).toContain(
      "player_character_invalid",
    );

    const later = laterTurnProposal();
    const visible = {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim()],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    };
    expect(compileRefereeProposal(compileInput(later, visible)).status)
      .toBe("accepted");

    later.interpretation.playerCharacterEntity = {
      source: "existing",
      id: "entity-archive",
    };
    expect(issueCodes(compileRefereeProposal(
      compileInput(later, visible),
    ))).toContain("player_character_invalid");
  });

  it("rejects incompatible duplicate confirmed structured world claims", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.claims = [{
      key: "door-open",
      scope: "world",
      holderEntity: null,
      subjectEntities: [{ source: "existing", id: "entity-archive" }],
      relationKey: "door_state",
      object: "open",
      text: "The archive door is open.",
      stance: "accepts",
      confidence: "certain",
      status: "confirmed",
      visibility: "player_known",
      sourceEvent: { source: "draft", key: "arrival" },
      learnedByEvent: null,
      disclosedByEvent: null,
      validUntilEvent: null,
    }];
    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim()],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));
    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("confirmed_claim_conflict");
  });

  it("allows a confirmed claim replacement when the old claim is invalidated", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.claims = [draftDoorClaim("door-open", "open")];
    proposal.mutations.claimTransitions = [{
      claim: { source: "existing", id: "claim-door-locked" },
      status: "invalidated",
      causedByEvent: { source: "draft", key: "arrival" },
    }];

    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim()],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));

    expect(result.status).toBe("accepted");
  });

  it("rejects incompatible confirmed claims introduced in the same turn", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.claims = [
      draftDoorClaim("door-open", "open"),
      draftDoorClaim("door-sealed", "sealed"),
    ];

    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));

    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("confirmed_claim_conflict");
  });

  it("rejects an existing provisional claim newly confirmed against canon", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.claimTransitions = [{
      claim: { source: "existing", id: "claim-door-open" },
      status: "confirmed",
      causedByEvent: { source: "draft", key: "arrival" },
    }];
    const provisional = {
      ...visibleClaim(),
      id: "claim-door-open",
      object: "open",
      text: "The archive door is open.",
      confidence: "suspected" as const,
      status: "provisional" as const,
    };

    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim(), provisional],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));

    expect(result.status).toBe("invalid");
    expect(issueCodes(result)).toContain("confirmed_claim_conflict");
  });

  it("does not treat a draft claim transitioned away from confirmed as canon", () => {
    const proposal = laterTurnProposal();
    proposal.mutations.claims = [draftDoorClaim("door-open", "open")];
    proposal.mutations.claimTransitions = [{
      claim: { source: "draft", key: "door-open" },
      status: "invalidated",
      causedByEvent: { source: "draft", key: "arrival" },
    }];

    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim()],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));

    expect(result.status).toBe("accepted");
  });

  it("allows unrelated turns when unchanged visible canon already conflicts", () => {
    const proposal = laterTurnProposal();
    const conflictingLegacyClaim = {
      ...visibleClaim(),
      id: "claim-door-open",
      object: "open",
      text: "The archive door is open.",
    };

    const result = compileRefereeProposal(compileInput(proposal, {
      entities: [visiblePlayer(), visibleLocation()],
      claims: [visibleClaim(), conflictingLegacyClaim],
      obligations: [visibleObligation()],
      events: [visibleEvent()],
    }));

    expect(result.status).toBe("accepted");
  });

  it("warns above 12 operations and rejects more than 64", () => {
    const proposal = firstTurnProposal();
    proposal.mutations.events = Array.from({ length: 13 }, (_, index) => ({
      key: `event-${index}`,
      summary: `Event ${index}.`,
      participantEntities: [{ source: "draft", key: "player" }] as const,
      locationEntity: null,
    }));
    proposal.mutations.entities[0]!.introducedByEventKey = "event-0";
    proposal.outcome.resultingEvents = [{ source: "draft", key: "event-0" }];
    proposal.narrationBinding.resultingEventKeys = ["event-0"];
    const warning = compileRefereeProposal(compileInput(proposal));
    expect(warning.status).toBe("accepted");
    if (warning.status === "accepted") {
      expect(warning.validationResults).toContainEqual(expect.objectContaining({
        tier: "quality_diagnostic",
        code: "output_soft_budget_exceeded",
        status: "warning",
      }));
    }

    proposal.mutations.events = Array.from({ length: 65 }, (_, index) => ({
      key: `event-${index}`,
      summary: `Event ${index}.`,
      participantEntities: [{ source: "draft", key: "player" }] as const,
      locationEntity: null,
    }));
    const invalid = compileRefereeProposal(compileInput(proposal));
    expect(invalid.status).toBe("invalid");
    expect(issueCodes(invalid)).toContain("pathological_output");
  });

  it.each([
    ["interpretation", (proposal: RefereeTurnProposal) => {
      proposal.interpretation.requestedScope = "scene";
    }],
    ["implications", (proposal: RefereeTurnProposal) => {
      proposal.implications.push({
        text: "The air smells old.",
        disposition: "ephemeral_color",
        reason: "It needs no persisted target.",
        claimKey: null,
        entityKey: null,
        evidenceClaims: [],
      });
    }],
    ["mutations", (proposal: RefereeTurnProposal) => {
      proposal.mutations.events[0]!.summary = "A changed event.";
    }],
    ["outcome", (proposal: RefereeTurnProposal) => {
      proposal.outcome.justification = "A changed justification.";
    }],
  ] as const)(
    "rejects repair changes to protected %s content",
    (_area, mutate) => {
      const original = compileRefereeProposal(compileInput(firstTurnProposal()));
      expect(original.status).toBe("accepted");
      if (original.status !== "accepted") return;

      const repaired = firstTurnProposal();
      mutate(repaired);
      const changed = compileRefereeProposal(compileInput(repaired));
      expect(changed.status).toBe("accepted");
      if (changed.status !== "accepted") return;
      expect(
        JSON.stringify(changed.lockedPayload)
          === JSON.stringify(original.lockedPayload),
      ).toBe(false);
    },
  );
});
