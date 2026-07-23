import { describe, expect, it } from "vitest";
import { buildRefereeRequest } from "../../src/referee/build-referee-request.js";
import { compileRefereeContext } from "../../src/referee/compile-referee-context.js";
import { refereeTurnResponseFormat } from "../../src/referee/schemas.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("buildRefereeRequest", () => {
  it("sends one evidence-packet user message with the strict referee schema", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const context = compileRefereeContext({
      seed,
      state: {
        worldId: "world-1",
        branchId: "branch-1",
        turns: [],
        entities: [],
        claims: [],
        obligations: [],
        events: [],
        eventLinks: [],
        outcomes: [],
      },
      recentArtifacts: [],
    });
    const request = buildRefereeRequest(context, "I open the sealed vault.");

    expect(request.messages).toHaveLength(1);
    expect(request.messages[0]).toEqual({
      role: "user",
      content: JSON.stringify({
        evidencePacket: context.packet,
        playerInput: "I open the sealed vault.",
      }),
    });
    expect(request.responseFormat).toBe(refereeTurnResponseFormat);
    expect(request.instructions).toContain("attempted intent is not an outcome");
    expect(request.instructions).toContain("fiction-first covenant");
    expect(request.instructions).toContain("cited claims");
    expect(request.instructions).toContain("beliefs unless corroborated");
    expect(request.instructions).toContain("rejected rather than overwritten");
    expect(request.instructions).toContain("future-constraining details");
    expect(request.instructions).toContain("incidental color");
    expect(request.instructions).toContain("sole stable player-character entity");
    expect(request.instructions).toContain("exactly one draft player entity");
    expect(request.instructions).toContain("existing IDs and local draft keys exactly as provided");
    expect(request.instructions).toContain("authoritative outcome");
    expect(request.instructions).toContain("Classify every identified implication");
    expect(request.instructions).toContain(
      "ephemeral_color: no claim or entity target",
    );
    expect(request.instructions).toContain(
      "provisional_world_claim: provisional world claim only",
    );
    expect(request.instructions).toContain(
      "confirmed_world_claim: confirmed world claim only",
    );
    expect(request.instructions).toContain(
      "character_belief: holder-scoped belief claim only",
    );
    expect(request.instructions).toContain("disputed_claim: disputed claim only");
    expect(request.instructions).toContain("stub_entity: stub entity only");
    expect(request.instructions).toContain(
      "rejected_assertion: no newly persisted claim or entity",
    );
    expect(request.instructions).toContain(
      "Set unused claimKey and entityKey values to null",
    );
    expect(request.instructions).toContain(
      "reason and justification contain only concise evidence summaries",
    );
    expect(request.instructions).toContain("private chain-of-thought");
    expect(request.instructions).toContain("hidden deliberation");
    expect(request.instructions).toContain("step-by-step reasoning");
  });
});
