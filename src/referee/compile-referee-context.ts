import type { WorldSeed } from "../domain/world-seed.js";
import type {
  ContextSelection,
  EventLinkRecord,
  ReconstructedState,
  TurnArtifactRecord,
} from "../kernel/types.js";

export type RefereeEvidenceLink = EventLinkRecord & {
  id: string;
};

export type RefereeEvidencePacket = {
  seed: WorldSeed;
  state: Omit<ReconstructedState, "eventLinks"> & {
    eventLinks: RefereeEvidenceLink[];
  };
  recentNarrations: Array<{
    turnId: string;
    narration: string;
  }>;
};

export type CompileRefereeContextInput = {
  seed: WorldSeed;
  state: ReconstructedState;
  recentArtifacts: TurnArtifactRecord[];
};

export type CompiledRefereeContext = {
  packet: RefereeEvidencePacket;
  contextSelection: ContextSelection;
};

type IncludedRecord = ContextSelection["included"][number];

const uniqueById = <Record extends { id: string }>(records: Record[]): Record[] => {
  const seen = new Set<string>();
  return records.filter((record) => {
    if (seen.has(record.id)) return false;
    seen.add(record.id);
    return true;
  });
};

const evidenceLink = (link: EventLinkRecord): RefereeEvidenceLink => ({
  id: `${link.fromEventId}:${link.type}:${link.toEventId}`,
  ...link,
});

const included = (
  kind: IncludedRecord["kind"],
  id: string,
  reason: string,
): IncludedRecord => ({ kind, id, reason });

export function compileRefereeContext(
  input: CompileRefereeContextInput,
): CompiledRefereeContext {
  const state = {
    worldId: input.state.worldId,
    branchId: input.state.branchId,
    ...(input.state.throughTurnId === undefined
      ? {}
      : { throughTurnId: input.state.throughTurnId }),
    turns: uniqueById(input.state.turns),
    entities: uniqueById(input.state.entities),
    claims: uniqueById(input.state.claims),
    obligations: uniqueById(input.state.obligations),
    events: uniqueById(input.state.events),
    eventLinks: uniqueById(input.state.eventLinks.map(evidenceLink)),
    outcomes: uniqueById(input.state.outcomes),
  };
  const recentNarrations = input.recentArtifacts.map(({ turnId, narration }) => ({
    turnId,
    narration,
  }));
  const packet: RefereeEvidencePacket = {
    seed: input.seed,
    state,
    recentNarrations,
  };
  const contextSelection: ContextSelection = {
    strategy: "full_compact_state_m3",
    included: [
      included("seed", input.seed.id, "Complete authored seed for this world."),
      ...state.turns.map(({ id }) =>
        included("turn", id, "Effective branch turn record.")),
      ...state.entities.map(({ id }) =>
        included("entity", id, "Current reconstructed entity record.")),
      ...state.claims.map(({ id }) =>
        included("claim", id, "Current reconstructed claim record.")),
      ...state.obligations.map(({ id }) =>
        included("obligation", id, "Current reconstructed obligation record.")),
      ...state.events.map(({ id }) =>
        included("event", id, "Effective branch event record.")),
      ...state.eventLinks.map(({ id }) =>
        included("event_link", id, "Effective branch causal link.")),
      ...state.outcomes.map(({ id }) =>
        included("outcome", id, "Effective branch outcome record.")),
      ...recentNarrations.map(({ turnId }) =>
        included("narration", turnId, "Recent accepted narration for this turn.")),
    ],
    omitted: [],
    estimatedInputTokens: Math.ceil(JSON.stringify(packet).length / 4),
  };

  return { packet, contextSelection };
}
