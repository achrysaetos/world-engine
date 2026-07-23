import { describe, expect, it } from "vitest";
import {
  refereeTurnProposalSchema,
  refereeTurnResponseFormat,
} from "../../src/referee/schemas.js";
import type { RefereeTurnProposal } from "../../src/referee/types.js";

const validProposal = (): RefereeTurnProposal => ({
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

const visitJsonSchema = (
  value: unknown,
  visit: (node: Record<string, unknown>) => void,
): void => {
  if (Array.isArray(value)) {
    value.forEach((item) => visitJsonSchema(item, visit));
    return;
  }
  if (!value || typeof value !== "object") return;
  const node = value as Record<string, unknown>;
  visit(node);
  Object.values(node).forEach((item) => visitJsonSchema(item, visit));
};

describe("refereeTurnProposalSchema", () => {
  it("accepts a minimal successful proposal", () => {
    expect(refereeTurnProposalSchema.parse(validProposal())).toEqual(
      validProposal(),
    );
  });

  it("rejects unknown model and server-owned properties", () => {
    for (const extra of [
      { unexpected: true },
      { worldId: "world-1" },
      { branchId: "branch-1" },
      { expectedHeadTurnId: null },
      { playerInput: "Server-owned input" },
    ]) {
      expect(refereeTurnProposalSchema.safeParse({
        ...validProposal(),
        ...extra,
      }).success).toBe(false);
    }

    const proposal = validProposal();
    expect(refereeTurnProposalSchema.safeParse({
      ...proposal,
      outcome: { ...proposal.outcome, unexpected: true },
    }).success).toBe(false);
  });

  it.each([
    ["narration", (proposal: RefereeTurnProposal) => {
      proposal.narration = "  ";
    }],
    ["attempt", (proposal: RefereeTurnProposal) => {
      proposal.interpretation.attemptedAction = " ";
    }],
    ["outcome attempt", (proposal: RefereeTurnProposal) => {
      proposal.outcome.attemptedAction = "";
    }],
    ["implication", (proposal: RefereeTurnProposal) => {
      proposal.implications = [{
        text: " ",
        disposition: "ephemeral_color",
        reason: "Color only.",
        claimKey: null,
        entityKey: null,
        evidenceClaims: [],
      }];
    }],
    ["reason", (proposal: RefereeTurnProposal) => {
      proposal.implications = [{
        text: "The dust is blue.",
        disposition: "ephemeral_color",
        reason: " ",
        claimKey: null,
        entityKey: null,
        evidenceClaims: [],
      }];
    }],
  ])("rejects a blank %s", (_name, mutate) => {
    const proposal = validProposal();
    mutate(proposal);
    expect(refereeTurnProposalSchema.safeParse(proposal).success).toBe(false);
  });

  it("rejects duplicate implication claim or entity target keys", () => {
    const base = {
      text: "A local implication.",
      disposition: "provisional_world_claim" as const,
      reason: "The action weakly establishes it.",
      claimKey: "claim-local",
      entityKey: null,
      evidenceClaims: [],
    };
    const duplicateClaims = validProposal();
    duplicateClaims.implications = [
      base,
      { ...base, text: "The same target again." },
    ];
    expect(refereeTurnProposalSchema.safeParse(duplicateClaims).success)
      .toBe(false);

    const duplicateEntities = validProposal();
    duplicateEntities.implications = [
      {
        ...base,
        disposition: "stub_entity",
        claimKey: null,
        entityKey: "entity-local",
      },
      {
        ...base,
        text: "The same entity again.",
        disposition: "stub_entity",
        claimKey: null,
        entityKey: "entity-local",
      },
    ];
    expect(refereeTurnProposalSchema.safeParse(duplicateEntities).success)
      .toBe(false);
  });
});

describe("refereeTurnResponseFormat", () => {
  it("exports the provider-neutral strict JSON Schema response format", () => {
    expect(refereeTurnResponseFormat).toMatchObject({
      type: "json_schema",
      name: "referee_turn",
      strict: true,
    });

    const failures: string[] = [];
    visitJsonSchema(refereeTurnResponseFormat.schema, (node) => {
      if ("oneOf" in node) failures.push("oneOf");
      if (node.type !== "object") return;
      if (node.additionalProperties !== false) {
        failures.push("additionalProperties");
      }
      const propertyKeys = Object.keys(
        (node.properties ?? {}) as Record<string, unknown>,
      ).sort();
      const requiredKeys = [...((node.required ?? []) as string[])].sort();
      if (JSON.stringify(propertyKeys) !== JSON.stringify(requiredKeys)) {
        failures.push(
          `required:${propertyKeys.join(",")}:${requiredKeys.join(",")}`,
        );
      }
    });

    expect(failures).toEqual([]);
    expect(JSON.stringify(refereeTurnResponseFormat.schema)).toContain(
      "\"anyOf\"",
    );
  });
});
