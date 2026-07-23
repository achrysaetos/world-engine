import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { WorldSeed } from "../../src/domain/world-seed.js";
import { SqliteWorldLedger } from
  "../../src/kernel/sqlite-world-ledger.js";
import type {
  AcceptedTurnDraft,
  TurnArtifactDraft,
} from "../../src/kernel/types.js";
import type {
  ModelClient,
  ModelRequest,
  ModelResponse,
} from "../../src/model/model-client.js";
import { ScriptedModelClient } from
  "../../src/model/scripted-model-client.js";
import {
  RefereeTurnError,
  RefereeTurnService,
} from "../../src/referee/referee-turn-service.js";
import type { RefereeTurnProposal } from "../../src/referee/types.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

const timestamp = "2026-07-23T12:00:00.000Z";

type Fixture = {
  path: string;
  ledger: SqliteWorldLedger;
  worldId: string;
  branchId: string;
};

class RecordingScriptedModelClient implements ModelClient {
  readonly requests: ModelRequest[] = [];
  private readonly scripted: ScriptedModelClient;

  constructor(
    responses: string[],
    private readonly afterResponse?: (
      request: ModelRequest,
      callIndex: number,
    ) => void | Promise<void>,
  ) {
    this.scripted = new ScriptedModelClient(responses);
  }

  async complete(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(request);
    const response = await this.scripted.complete(request);
    await this.afterResponse?.(request, this.requests.length - 1);
    return response;
  }
}

let seed: WorldSeed;
const openLedgers: SqliteWorldLedger[] = [];

beforeAll(async () => {
  seed = await loadWorldSeed("src/worlds/salt-archive.json");
});

afterEach(() => {
  while (openLedgers.length > 0) openLedgers.pop()!.close();
});

const createFixture = (): Fixture => {
  const directory = mkdtempSync(join(tmpdir(), "referee-turn-service-"));
  const path = join(directory, "ledger.sqlite");
  let generatedIds = 0;
  const ledger = new SqliteWorldLedger(path, {
    now: () => timestamp,
    generateId: () => `generated-${++generatedIds}`,
  });
  openLedgers.push(ledger);
  const created = ledger.createWorld({
    seedId: seed.id,
    seedVersion: seed.version,
    title: seed.title,
    rootBranchName: "main",
  });
  return {
    path,
    ledger,
    worldId: created.world.id,
    branchId: created.rootBranch.id,
  };
};

const firstTurnProposal = (
  playerInput = "I enter the archive.",
): RefereeTurnProposal => ({
  interpretation: {
    attemptedAction: playerInput.trim(),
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
      canonicalName: "The returning custodian",
      aliases: [],
      status: "materialized",
      description: "A former junior custodian of the Salt Archive.",
      introducedByEventKey: "arrival",
      validUntilEventKey: null,
    }],
    claims: [],
    obligations: [],
    events: [{
      key: "arrival",
      summary: "The returning custodian enters the archive.",
      participantEntities: [{ source: "draft", key: "player" }],
      locationEntity: null,
    }],
    eventLinks: [],
    claimTransitions: [],
    obligationTransitions: [],
  },
  outcome: {
    attemptedAction: playerInput.trim(),
    resolution: "succeeds",
    enablingClaims: [],
    obstructingClaims: [],
    resultingEvents: [{ source: "draft", key: "arrival" }],
    justification: "No established obstacle prevents the action.",
  },
  narrationBinding: {
    resolution: "succeeds",
    resultingEventKeys: ["arrival"],
  },
  narration: "You step into the rain-dark archive.",
});

const laterTurnProposal = (
  playerEntityId: string,
  playerInput: string,
): RefereeTurnProposal => {
  const proposal = firstTurnProposal(playerInput);
  proposal.interpretation.playerCharacterEntity = {
    source: "existing",
    id: playerEntityId,
  };
  proposal.interpretation.referencedEntityIds = [playerEntityId];
  proposal.mutations.entities = [];
  proposal.mutations.events[0] = {
    key: "arrival",
    summary: playerInput.trim(),
    participantEntities: [{ source: "existing", id: playerEntityId }],
    locationEntity: null,
  };
  proposal.narration = "The archive answers your next move.";
  return proposal;
};

const withClaimImplication = (
  proposal: RefereeTurnProposal,
  input: {
    key: string;
    text: string;
    disposition:
      | "provisional_world_claim"
      | "confirmed_world_claim"
      | "character_belief"
      | "disputed_claim";
    scope: "world" | "belief";
    status: "provisional" | "confirmed" | "disputed";
    holderEntity?: RefereeTurnProposal["interpretation"]["playerCharacterEntity"];
    subjectEntity:
      RefereeTurnProposal["interpretation"]["playerCharacterEntity"];
    relationKey?: string;
    object?: string;
  },
): RefereeTurnProposal => {
  proposal.implications = [{
    text: input.text,
    disposition: input.disposition,
    reason: "The implication has the required persistence strength.",
    claimKey: input.key,
    entityKey: null,
    evidenceClaims: [],
  }];
  proposal.mutations.claims = [{
    key: input.key,
    scope: input.scope,
    holderEntity: input.holderEntity ?? null,
    subjectEntities: [input.subjectEntity],
    relationKey: input.relationKey ?? null,
    object: input.object ?? null,
    text: input.text,
    stance: input.status === "disputed" ? "uncertain" : "accepts",
    confidence: input.status === "confirmed" ? "certain" : "suspected",
    status: input.status,
    visibility: "player_known",
    sourceEvent: { source: "draft", key: "arrival" },
    learnedByEvent: input.scope === "belief"
      ? { source: "draft", key: "arrival" }
      : null,
    disclosedByEvent: null,
    validUntilEvent: null,
  }];
  return proposal;
};

const serialize = (proposal: RefereeTurnProposal): string =>
  JSON.stringify(proposal);

const play = (
  fixture: Fixture,
  model: ModelClient,
  playerInput: string,
  branchId = fixture.branchId,
) => new RefereeTurnService(model, fixture.ledger).play({
  seed,
  worldId: fixture.worldId,
  branchId,
  playerInput,
});

const databaseCounts = (path: string): Record<string, number> => {
  const database = new DatabaseSync(path, { readOnly: true });
  try {
    return Object.fromEntries([
      "turns",
      "events",
      "entities",
      "claims",
      "obligations",
      "outcomes",
      "event_links",
      "turn_artifacts",
    ].map((table) => [
      table,
      (database.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as {
        count: number;
      }).count,
    ]));
  } finally {
    database.close();
  }
};

const emptyDatabaseCounts = {
  turns: 0,
  events: 0,
  entities: 0,
  claims: 0,
  obligations: 0,
  outcomes: 0,
  event_links: 0,
  turn_artifacts: 0,
};

const expectRefereeError = async (
  operation: Promise<unknown>,
): Promise<RefereeTurnError> => {
  try {
    await operation;
  } catch (error) {
    expect(error).toBeInstanceOf(RefereeTurnError);
    return error as RefereeTurnError;
  }
  throw new Error("Expected RefereeTurnError");
};

const commitLegacyTurn = (
  fixture: Fixture,
  playerInput: string,
  narration: string,
) => {
  const commitContext = fixture.ledger.getBranchCommitContext({
    worldId: fixture.worldId,
    branchId: fixture.branchId,
  });
  const draft: AcceptedTurnDraft = {
    worldId: fixture.worldId,
    branchId: fixture.branchId,
    expectedHeadTurnId: commitContext.headTurnId,
    playerInput,
    entities: [],
    claims: [],
    obligations: [],
    events: [],
    eventLinks: [],
    outcome: {
      attemptedAction: playerInput,
      resolution: "succeeds",
      enablingClaims: [],
      obstructingClaims: [],
      resultingEvents: [],
      justification: "This fixture turn advances the effective history.",
    },
    claimTransitions: [],
    obligationTransitions: [],
  };
  const artifact: TurnArtifactDraft = {
    narration,
    implicationDispositions: [],
    contextSelection: {
      strategy: "full_compact_state_m3",
      included: [{
        kind: "seed",
        id: seed.id,
        reason: "The complete authored seed was included.",
      }],
      omitted: [],
      estimatedInputTokens: 1,
    },
    validationResults: [{
      tier: "hard_structural",
      code: "accepted_turn_valid",
      status: "passed",
      message: "The fixture draft is valid.",
    }],
    modelAttempts: [{
      provider: "scripted",
      model: "scripted-model",
      latencyMs: 0,
    }],
    promptVersion: 1,
    repairCount: 0,
    acceptedResponse: {},
  };
  return fixture.ledger.commitAcceptedTurn(draft, artifact);
};

describe("RefereeTurnService", () => {
  it("resolves a valid first turn in one call and commits its full artifact before returning narration", async () => {
    const fixture = createFixture();
    const proposal = firstTurnProposal();
    const model = new RecordingScriptedModelClient([serialize(proposal)]);
    const originalCommit = fixture.ledger.commitAcceptedTurn.bind(
      fixture.ledger,
    );
    let commitFinished = false;
    const commitSpy = vi.spyOn(fixture.ledger, "commitAcceptedTurn")
      .mockImplementation((draft, artifact) => {
        const committed = originalCommit(draft, artifact);
        commitFinished = true;
        return committed;
      });

    const result = await play(
      fixture,
      model,
      "  I enter the archive.  ",
    );

    expect(commitFinished).toBe(true);
    expect(model.requests).toHaveLength(1);
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(result.narration).toBe(result.committed.artifact?.narration);
    expect(result.narration).toBe(proposal.narration);
    expect(result.committed.turn.playerInput).toBe("I enter the archive.");
    expect(result.committed.outcome).toMatchObject({
      resolution: "succeeds",
      obstructingClaimIds: [],
    });
    expect(result.committed.entities).toEqual([
      expect.objectContaining({ role: "player_character" }),
    ]);
    expect(result.implications).toEqual([]);
    expect(result.committed.artifact).toMatchObject({
      turnId: result.committed.turn.id,
      narration: proposal.narration,
      implicationDispositions: [],
      promptVersion: 1,
      repairCount: 0,
      acceptedResponse: proposal,
      modelAttempts: [{
        provider: "scripted",
        model: "scripted-model",
        latencyMs: 0,
      }],
    });
    expect(result.committed.artifact?.contextSelection).toMatchObject({
      strategy: "full_compact_state_m3",
      included: [
        expect.objectContaining({ kind: "seed", id: seed.id }),
      ],
      omitted: [],
    });
    expect(result.committed.artifact?.validationResults).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "accepted_turn_valid",
          status: "passed",
        }),
        expect.objectContaining({
          code: "narration_binding_valid",
          status: "passed",
        }),
      ]),
    );
    expect(fixture.ledger.getTurnArtifact(result.committed.turn.id)).toEqual(
      result.committed.artifact,
    );
    expect(fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: fixture.branchId,
    })).toMatchObject({
      turns: [result.committed.turn],
      entities: [expect.objectContaining({ role: "player_character" })],
      outcomes: [result.committed.outcome],
    });
  });

  it("allows an unobstructed action to succeed without an invented claim or cost", async () => {
    const fixture = createFixture();
    const proposal = firstTurnProposal("I cross the unlocked threshold.");
    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I cross the unlocked threshold.",
    );

    expect(result.committed.outcome).toMatchObject({
      resolution: "succeeds",
      enablingClaimIds: [],
      obstructingClaimIds: [],
    });
    expect(result.committed.claims).toEqual([]);
  });

  it("persists a provisional implication as both a world claim and an artifact disposition", async () => {
    const fixture = createFixture();
    const proposal = withClaimImplication(firstTurnProposal(
      "I notice brine beneath the intake desk.",
    ), {
      key: "brine-trace",
      text: "A trace of brine lies beneath the intake desk.",
      disposition: "provisional_world_claim",
      scope: "world",
      status: "provisional",
      subjectEntity: { source: "draft", key: "player" },
      relationKey: "nearby_trace",
      object: "brine",
    });

    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I notice brine beneath the intake desk.",
    );

    expect(result.committed.claims).toEqual([
      expect.objectContaining({
        scope: "world",
        status: "provisional",
        text: "A trace of brine lies beneath the intake desk.",
      }),
    ]);
    expect(result.implications).toEqual([
      expect.objectContaining({
        disposition: "provisional_world_claim",
        claimId: result.committed.claims[0]!.id,
      }),
    ]);
  });

  it("reuses the visible player and persists remembered history as a holder-scoped belief", async () => {
    const fixture = createFixture();
    const first = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(firstTurnProposal())]),
      "I enter the archive.",
    );
    const player = first.committed.entities[0]!;
    const playerReference = { source: "existing" as const, id: player.id };
    const proposal = withClaimImplication(laterTurnProposal(
      player.id,
      "I recall the compartment my father showed me.",
    ), {
      key: "father-compartment-memory",
      text: "The custodian remembers a hidden compartment shown by their father.",
      disposition: "character_belief",
      scope: "belief",
      status: "provisional",
      holderEntity: playerReference,
      subjectEntity: playerReference,
      relationKey: "remembers_location",
      object: "hidden compartment",
    });

    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I recall the compartment my father showed me.",
    );
    const state = fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: fixture.branchId,
    });

    expect(result.committed.entities).toEqual([]);
    expect(result.committed.claims).toEqual([
      expect.objectContaining({
        scope: "belief",
        holderId: player.id,
        status: "provisional",
      }),
    ]);
    expect(result.implications).toEqual([
      expect.objectContaining({
        disposition: "character_belief",
        claimId: result.committed.claims[0]!.id,
      }),
    ]);
    expect(state.entities).toEqual([
      expect.objectContaining({
        id: player.id,
        lineageId: player.lineageId,
        role: "player_character",
      }),
    ]);
    expect(state.claims.filter(({ text }) =>
      text.includes("hidden compartment"))).toEqual([
      expect.objectContaining({ scope: "belief", holderId: player.id }),
    ]);
    expect(state.claims).not.toEqual(expect.arrayContaining([
      expect.objectContaining({
        text: expect.stringContaining("hidden compartment"),
        scope: "world",
        status: "confirmed",
      }),
    ]));
  });

  it("persists a disputed implication as both a disputed claim and disposition", async () => {
    const fixture = createFixture();
    const proposal = withClaimImplication(firstTurnProposal(
      "I say Mara forged the old inventory.",
    ), {
      key: "forged-inventory",
      text: "Mara forged the old inventory.",
      disposition: "disputed_claim",
      scope: "world",
      status: "disputed",
      subjectEntity: { source: "draft", key: "player" },
      relationKey: "asserts",
      object: "Mara forged the old inventory",
    });

    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I say Mara forged the old inventory.",
    );

    expect(result.committed.claims[0]).toMatchObject({
      status: "disputed",
      stance: "uncertain",
    });
    expect(result.implications[0]).toMatchObject({
      disposition: "disputed_claim",
      claimId: result.committed.claims[0]!.id,
    });
  });

  it("persists a compatible local fact as confirmed without charging an arbitrary cost", async () => {
    const fixture = createFixture();
    const proposal = withClaimImplication(firstTurnProposal(
      "I set my brass badge on the intake desk.",
    ), {
      key: "badge-on-desk",
      text: "The brass badge rests on the intake desk.",
      disposition: "confirmed_world_claim",
      scope: "world",
      status: "confirmed",
      subjectEntity: { source: "draft", key: "player" },
      relationKey: "placed_item",
      object: "brass badge on intake desk",
    });

    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I set my brass badge on the intake desk.",
    );

    expect(result.committed.claims[0]).toMatchObject({
      scope: "world",
      status: "confirmed",
    });
    expect(result.implications[0]).toMatchObject({
      disposition: "confirmed_world_claim",
      claimId: result.committed.claims[0]!.id,
    });
    expect(result.committed.outcome).toMatchObject({
      resolution: "succeeds",
      obstructingClaimIds: [],
    });
  });

  it("rejects an immutable-rule contradiction without persisting the false assertion", async () => {
    const fixture = createFixture();
    const falseAssertion =
      "Destroying the tablet erases the memory from every living mind.";
    const proposal = firstTurnProposal(
      "I destroy the tablet so everyone forgets.",
    );
    proposal.interpretation.explicitAssertions = [falseAssertion];
    proposal.implications = [{
      text: falseAssertion,
      disposition: "rejected_assertion",
      reason: "The assertion contradicts an immutable authored rule.",
      claimKey: null,
      entityKey: null,
      evidenceClaims: [],
    }];

    const result = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(proposal)]),
      "I destroy the tablet so everyone forgets.",
    );

    expect(result.committed.claims).toEqual([]);
    expect(result.implications).toEqual([{
      text: falseAssertion,
      disposition: "rejected_assertion",
      reason: "The assertion contradicts an immutable authored rule.",
      evidenceClaimIds: [],
    }]);
    expect(result.implications[0]).not.toHaveProperty("claimId");
    expect(result.implications[0]).not.toHaveProperty("entityId");
    expect(fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: fixture.branchId,
    }).claims).toEqual([]);
  });

  it("supplies exact schema issues to one full repair and stores both attempts", async () => {
    const fixture = createFixture();
    const repaired = firstTurnProposal();
    const malformed = { ...repaired, narration: 42 };
    const model = new RecordingScriptedModelClient([
      JSON.stringify(malformed),
      serialize(repaired),
    ]);

    const result = await play(
      fixture,
      model,
      "I enter the archive.",
    );

    expect(model.requests).toHaveLength(2);
    expect(model.requests[1]?.responseFormat).toEqual(
      model.requests[0]?.responseFormat,
    );
    const repairMessage = model.requests[1]!.messages.at(-1)!;
    const repairPayload = JSON.parse(repairMessage.content) as {
      repair: {
        issues: Array<{
          code: string;
          message: string;
          path: Array<string | number>;
        }>;
        returnCompleteResponse: boolean;
      };
    };
    expect(repairPayload.repair).toMatchObject({
      returnCompleteResponse: true,
      issues: [{
        code: "proposal_schema_invalid",
        message: "Invalid input: expected string, received number",
        path: ["narration"],
      }],
    });
    expect(result.committed.artifact).toMatchObject({
      repairCount: 1,
      acceptedResponse: repaired,
      modelAttempts: [
        expect.objectContaining({ provider: "scripted" }),
        expect.objectContaining({ provider: "scripted" }),
      ],
    });
    expect(result.committed.artifact?.validationResults).toContainEqual(
      expect.objectContaining({
        tier: "hard_structural",
        code: "proposal_schema_invalid",
        status: "repaired",
      }),
    );
  });

  it("stores a repaired JSON parse failure as hard structural", async () => {
    const fixture = createFixture();
    const repaired = firstTurnProposal();
    const model = new RecordingScriptedModelClient([
      "{\"narration\":",
      serialize(repaired),
    ]);

    const result = await play(
      fixture,
      model,
      "I enter the archive.",
    );

    expect(result.committed.artifact?.validationResults).toContainEqual(
      expect.objectContaining({
        tier: "hard_structural",
        code: "invalid_json",
        status: "repaired",
      }),
    );
  });

  it("accepts a narration-only repair while keeping the protected canonical payload locked", async () => {
    const fixture = createFixture();
    const invalidNarration = firstTurnProposal();
    invalidNarration.narrationBinding.resolution = "fails";
    invalidNarration.narration = "You fail to enter.";
    const repaired = structuredClone(invalidNarration);
    repaired.narrationBinding.resolution = "succeeds";
    repaired.narration = "You cross the archive threshold.";
    const model = new RecordingScriptedModelClient([
      serialize(invalidNarration),
      serialize(repaired),
    ]);

    const result = await play(
      fixture,
      model,
      "I enter the archive.",
    );

    const repairPayload = JSON.parse(
      model.requests[1]!.messages.at(-1)!.content,
    ) as {
      repair: {
        lockedPayload: unknown;
        issues: Array<{ code: string }>;
      };
    };
    expect(repairPayload.repair.issues).toEqual([
      expect.objectContaining({ code: "narration_resolution_mismatch" }),
    ]);
    expect(repairPayload.repair.lockedPayload).toBeDefined();
    expect(result.narration).toBe(repaired.narration);
    expect(result.committed.outcome.resolution).toBe("succeeds");
    expect(result.committed.artifact).toMatchObject({
      repairCount: 1,
      acceptedResponse: repaired,
    });
    expect(result.committed.artifact?.validationResults).toContainEqual(
      expect.objectContaining({
        tier: "semantic_review",
        code: "narration_resolution_mismatch",
        status: "repaired",
      }),
    );
  });

  it("rejects a narration repair that changes protected state and commits nothing", async () => {
    const fixture = createFixture();
    const invalidNarration = firstTurnProposal();
    invalidNarration.narrationBinding.resolution = "fails";
    const changedRepair = structuredClone(invalidNarration);
    changedRepair.narrationBinding.resolution = "succeeds";
    changedRepair.narration = "You enter by another account.";
    changedRepair.outcome.justification = "The repair changed protected state.";
    const model = new RecordingScriptedModelClient([
      serialize(invalidNarration),
      serialize(changedRepair),
    ]);

    const error = await expectRefereeError(play(
      fixture,
      model,
      "I enter the archive.",
    ));

    expect(error).toMatchObject({
      kind: "repair_failed",
      playerInput: "I enter the archive.",
      issues: [expect.objectContaining({ code: "locked_payload_changed" })],
    });
    expect(model.requests).toHaveLength(2);
    expect(databaseCounts(fixture.path)).toEqual(emptyDatabaseCounts);
    expect(error).not.toHaveProperty("narration");
  });

  it("bounds invalid output to two calls and leaves every turn table unchanged", async () => {
    const fixture = createFixture();
    const exactInput = "  I enter with uncertain intent.  ";
    const model = new RecordingScriptedModelClient([
      "{\"narration\":",
      "{}",
    ]);

    const error = await expectRefereeError(play(
      fixture,
      model,
      exactInput,
    ));

    expect(error.kind).toBe("repair_failed");
    expect(error.playerInput).toBe(exactInput);
    expect(error.issues.length).toBeGreaterThan(0);
    expect(model.requests).toHaveLength(2);
    expect(databaseCounts(fixture.path)).toEqual(emptyDatabaseCounts);
    expect(error.message).not.toContain("{\"narration\":");
  });

  it("maps a head change before commit to a retryable stale-branch error and returns no narration", async () => {
    const fixture = createFixture();
    const interloperDraft: AcceptedTurnDraft = {
      worldId: fixture.worldId,
      branchId: fixture.branchId,
      expectedHeadTurnId: null,
      playerInput: "An intervening accepted turn.",
      entities: [],
      claims: [],
      obligations: [],
      events: [],
      eventLinks: [],
      outcome: {
        attemptedAction: "Intervene.",
        resolution: "succeeds",
        enablingClaims: [],
        obstructingClaims: [],
        resultingEvents: [],
        justification: "The fixture changes the branch head.",
      },
      claimTransitions: [],
      obligationTransitions: [],
    };
    const model = new RecordingScriptedModelClient(
      [serialize(firstTurnProposal())],
      (_request, callIndex) => {
        if (callIndex === 0) {
          fixture.ledger.commitAcceptedTurn(interloperDraft);
        }
      },
    );

    const error = await expectRefereeError(play(
      fixture,
      model,
      "I enter the archive.",
    ));

    expect(error).toMatchObject({
      kind: "stale_branch",
      playerInput: "I enter the archive.",
      issues: [expect.objectContaining({ code: "branch_head_changed" })],
    });
    expect(error).not.toHaveProperty("narration");
    const state = fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: fixture.branchId,
    });
    expect(state.turns).toHaveLength(1);
    expect(state.turns[0]?.playerInput).toBe("An intervening accepted turn.");
    expect(databaseCounts(fixture.path).turn_artifacts).toBe(0);
  });

  it("rejects a head change during authoritative-state reconstruction before calling the model", async () => {
    const fixture = createFixture();
    const interloperDraft: AcceptedTurnDraft = {
      worldId: fixture.worldId,
      branchId: fixture.branchId,
      expectedHeadTurnId: null,
      playerInput: "An intervening reconstruction turn.",
      entities: [],
      claims: [],
      obligations: [],
      events: [],
      eventLinks: [],
      outcome: {
        attemptedAction: "Intervene during reconstruction.",
        resolution: "succeeds",
        enablingClaims: [],
        obstructingClaims: [],
        resultingEvents: [],
        justification: "The fixture changes the snapshot head.",
      },
      claimTransitions: [],
      obligationTransitions: [],
    };
    const originalReconstruct = fixture.ledger.reconstruct.bind(
      fixture.ledger,
    );
    let injected = false;
    vi.spyOn(fixture.ledger, "reconstruct").mockImplementation((input) => {
      const state = originalReconstruct(input);
      if (!injected) {
        injected = true;
        fixture.ledger.commitAcceptedTurn(interloperDraft);
      }
      return state;
    });
    const model = new RecordingScriptedModelClient([
      serialize(firstTurnProposal()),
    ]);

    const error = await expectRefereeError(play(
      fixture,
      model,
      "I enter the archive.",
    ));

    expect(error).toMatchObject({
      kind: "stale_branch",
      playerInput: "I enter the archive.",
      issues: [expect.objectContaining({ code: "branch_head_changed" })],
    });
    expect(model.requests).toHaveLength(0);
    expect(fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: fixture.branchId,
    }).turns).toHaveLength(1);
    expect(databaseCounts(fixture.path).turn_artifacts).toBe(0);
  });

  it("uses a null child-local head, preserves inherited player lineage, and establishes a distinct role before that lineage existed", async () => {
    const fixture = createFixture();
    const parent = await play(
      fixture,
      new RecordingScriptedModelClient([serialize(firstTurnProposal())]),
      "I enter the archive.",
    );
    const parentPlayer = parent.committed.entities[0]!;
    const inheritedChild = fixture.ledger.forkBranch({
      worldId: fixture.worldId,
      sourceBranchId: fixture.branchId,
      throughTurnId: parent.committed.turn.id,
      name: "inherited-child",
    });
    const inheritedProposal = laterTurnProposal(
      parentPlayer.id,
      "I take the eastern stair.",
    );
    const inheritedModel = new RecordingScriptedModelClient([
      serialize(inheritedProposal),
    ]);

    const inherited = await play(
      fixture,
      inheritedModel,
      "I take the eastern stair.",
      inheritedChild.id,
    );

    expect(inherited.committed.turn).toMatchObject({
      branchId: inheritedChild.id,
      ordinal: 1,
    });
    expect(inherited.committed.entities).toEqual([]);
    expect(fixture.ledger.reconstruct({
      worldId: fixture.worldId,
      branchId: inheritedChild.id,
    }).entities).toEqual([
      expect.objectContaining({
        id: parentPlayer.id,
        lineageId: parentPlayer.lineageId,
        role: "player_character",
      }),
    ]);
    const inheritedPacket = JSON.parse(
      inheritedModel.requests[0]!.messages[0]!.content,
    ) as {
      evidencePacket: { state: { entities: Array<{ id: string }> } };
    };
    expect(inheritedPacket.evidencePacket.state.entities).toEqual([
      expect.objectContaining({ id: parentPlayer.id }),
    ]);

    const beforePlayerChild = fixture.ledger.forkBeforeTurn({
      worldId: fixture.worldId,
      sourceBranchId: fixture.branchId,
      turnId: parent.committed.turn.id,
      name: "before-player-child",
    });
    const independentModel = new RecordingScriptedModelClient([
      serialize(firstTurnProposal("I enter by the western door.")),
    ]);
    const independent = await play(
      fixture,
      independentModel,
      "I enter by the western door.",
      beforePlayerChild.id,
    );
    const independentPlayer = independent.committed.entities[0]!;

    expect(independent.committed.turn.ordinal).toBe(1);
    expect(independentPlayer).toMatchObject({ role: "player_character" });
    expect(independentPlayer.lineageId).not.toBe(parentPlayer.lineageId);
    const independentPacket = JSON.parse(
      independentModel.requests[0]!.messages[0]!.content,
    ) as {
      evidencePacket: {
        state: { entities: unknown[]; turns: unknown[] };
      };
    };
    expect(independentPacket.evidencePacket.state).toMatchObject({
      entities: [],
      turns: [],
    });
  });

  it("selects artifacts after limiting inherited and model-free effective history to eight turns", async () => {
    const fixture = createFixture();
    const committed = Array.from({ length: 9 }, (_, index) =>
      commitLegacyTurn(
        fixture,
        `Fixture turn ${index + 1}.`,
        `Fixture narration ${index + 1}.`,
      ));
    const child = fixture.ledger.forkBranch({
      worldId: fixture.worldId,
      sourceBranchId: fixture.branchId,
      throughTurnId: committed.at(-1)!.turn.id,
      name: "artifact-window-child",
    });
    fixture.ledger.commitAcceptedTurn({
      worldId: fixture.worldId,
      branchId: child.id,
      expectedHeadTurnId: null,
      playerInput: "A model-free inherited-history turn.",
      entities: [],
      claims: [],
      obligations: [],
      events: [],
      eventLinks: [],
      outcome: {
        attemptedAction: "Advance without an artifact.",
        resolution: "succeeds",
        enablingClaims: [],
        obstructingClaims: [],
        resultingEvents: [],
        justification: "Legacy accepted turns do not require artifacts.",
      },
      claimTransitions: [],
      obligationTransitions: [],
    });
    const model = new RecordingScriptedModelClient([
      serialize(firstTurnProposal("I begin the tenth turn.")),
    ]);

    await play(fixture, model, "I begin the tenth turn.", child.id);

    const request = JSON.parse(
      model.requests[0]!.messages[0]!.content,
    ) as {
      evidencePacket: {
        recentNarrations: Array<{ turnId: string; narration: string }>;
      };
    };
    expect(request.evidencePacket.recentNarrations).toEqual(
      committed.slice(2).map((turn, index) => ({
        turnId: turn.turn.id,
        narration: `Fixture narration ${index + 3}.`,
      })),
    );
  });

  it("returns typed safe errors for unavailable model output and authoritative state", async () => {
    const fixture = createFixture();
    const noResponseModel = new RecordingScriptedModelClient([]);
    const modelError = await expectRefereeError(play(
      fixture,
      noResponseModel,
      "  Keep this input exact.  ",
    ));
    expect(modelError).toMatchObject({
      kind: "invalid_model_response",
      playerInput: "  Keep this input exact.  ",
      issues: [expect.objectContaining({ code: "model_call_failed" })],
    });
    expect(modelError.message).not.toContain("No scripted model response");

    const mismatchModel = new RecordingScriptedModelClient([
      serialize(firstTurnProposal()),
    ]);
    const seedError = await expectRefereeError(
      new RefereeTurnService(mismatchModel, fixture.ledger).play({
        seed: { ...seed, version: 2 as 1 },
        worldId: fixture.worldId,
        branchId: fixture.branchId,
        playerInput: "Exact seed mismatch input.",
      }),
    );
    expect(seedError).toMatchObject({
      kind: "authoritative_state_unavailable",
      playerInput: "Exact seed mismatch input.",
      issues: [expect.objectContaining({ code: "world_seed_mismatch" })],
    });
    expect(mismatchModel.requests).toHaveLength(0);

    const blankInput = " \t ";
    const blankError = await expectRefereeError(play(
      fixture,
      mismatchModel,
      blankInput,
    ));
    expect(blankError).toMatchObject({
      kind: "authoritative_state_unavailable",
      playerInput: blankInput,
      issues: [expect.objectContaining({ code: "player_input_blank" })],
    });
    expect(mismatchModel.requests).toHaveLength(0);
  });
});
