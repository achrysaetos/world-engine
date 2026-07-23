import { isDeepStrictEqual } from "node:util";
import {
  acceptedTurnRecordSchema,
  eventLinkRecordSchema,
  eventRecordSchema,
  outcomeRecordSchema,
  reconstructedStateSchema,
} from "./schemas.js";
import type {
  AcceptedTurnRecord,
  ClaimRecord,
  EntityRecord,
  EventLinkRecord,
  EventRecord,
  ObligationRecord,
  OutcomeRecord,
  ReconstructedState,
} from "./types.js";

export type StoredAcceptedTurn = {
  turn: AcceptedTurnRecord;
  events: EventRecord[];
  eventLinks: EventLinkRecord[];
  outcome: OutcomeRecord;
};

type OrderedEntity = {
  record: EntityRecord;
  operationOrder: number;
};

const requireMatchingScope = (
  record: { worldId: string; branchId: string },
  worldId: string,
  branchId: string,
  kind: string,
) => {
  if (record.worldId !== worldId || record.branchId !== branchId) {
    throw new Error(
      `${kind} belongs to ${record.worldId}/${record.branchId}, expected ${worldId}/${branchId}`,
    );
  }
};

const putImmutable = <T>(
  records: Map<string, T>,
  id: string,
  record: T,
  kind: string,
) => {
  const existing = records.get(id);
  if (existing && !isDeepStrictEqual(existing, record)) {
    throw new Error(`${kind} ${id} has a conflicting immutable payload`);
  }
  if (!existing) records.set(id, record);
};

const obligationStatuses = (
  obligation: ObligationRecord,
): ReadonlySet<string> => {
  switch (obligation.kind) {
    case "thread":
      return new Set(["open", "resolved", "discarded"]);
    case "scheduled_effect":
      return new Set(["pending", "due", "occurred", "prevented"]);
    case "pressure":
      return new Set(["active", "resolved", "collapsed"]);
  }
};

export const replayAcceptedTurns = (
  storedTurns: StoredAcceptedTurn[],
): ReconstructedState => {
  if (storedTurns.length === 0) {
    throw new Error("Cannot replay an empty accepted-turn history");
  }

  const turns = storedTurns.map((stored, inputOrder) => ({
    inputOrder,
    turn: acceptedTurnRecordSchema.parse(stored.turn),
    events: stored.events.map((event) => eventRecordSchema.parse(event)),
    eventLinks: stored.eventLinks.map((link) =>
      eventLinkRecordSchema.parse(link)),
    outcome: outcomeRecordSchema.parse(stored.outcome),
  })).sort((left, right) =>
    left.turn.ordinal - right.turn.ordinal
    || left.inputOrder - right.inputOrder);

  const worldId = turns[0]!.turn.worldId;
  const branchId = turns[0]!.turn.branchId;
  const acceptedTurns: AcceptedTurnRecord[] = [];
  const entities = new Map<string, OrderedEntity>();
  const entityIds = new Map<string, EntityRecord>();
  const claimIds = new Map<string, ClaimRecord>();
  const claims = new Map<string, ClaimRecord>();
  const obligationIds = new Map<string, ObligationRecord>();
  const obligations = new Map<string, ObligationRecord>();
  const events = new Map<string, EventRecord>();
  const outcomes = new Map<string, OutcomeRecord>();
  const eventLinks: EventLinkRecord[] = [];
  const eventLinkKeys = new Set<string>();
  const turnIds = new Set<string>();
  const turnOrdinals = new Set<number>();
  let operationOrder = 0;
  let activeTurnId: string | undefined;

  const replayTurnSequence = () => {
    for (const stored of turns) {
      const { turn } = stored;
      activeTurnId = turn.id;
      requireMatchingScope(turn, worldId, branchId, "Turn");
      if (turnIds.has(turn.id)) {
        throw new Error(`Turn ${turn.id} has a conflicting immutable ID`);
      }
      if (turnOrdinals.has(turn.ordinal)) {
        throw new Error(
          `Turn ordinal ${turn.ordinal} has a conflicting immutable ID`,
        );
      }
      turnIds.add(turn.id);
      turnOrdinals.add(turn.ordinal);
      acceptedTurns.push(turn);

      for (const event of stored.events) {
        requireMatchingScope(event, worldId, branchId, "Event");
        if (event.turnId !== turn.id) {
          throw new Error(
            `Event ${event.id} belongs to turn ${event.turnId}, expected ${turn.id}`,
          );
        }
        putImmutable(events, event.id, event, "Event");
      }

      requireMatchingScope(stored.outcome, worldId, branchId, "Outcome");
      if (stored.outcome.turnId !== turn.id) {
        throw new Error(
          `Outcome ${stored.outcome.id} belongs to turn ${stored.outcome.turnId}, expected ${turn.id}`,
        );
      }
      putImmutable(outcomes, stored.outcome.id, stored.outcome, "Outcome");

      for (const link of stored.eventLinks) {
        if (!events.has(link.fromEventId) || !events.has(link.toEventId)) {
          throw new Error(
            `Event link ${link.fromEventId}/${link.toEventId} has a non-visible event`,
          );
        }
        const key = `${link.fromEventId}\u0000${link.toEventId}\u0000${link.type}`;
        if (eventLinkKeys.has(key)) {
          throw new Error(`Event link ${key} has a conflicting immutable ID`);
        }
        eventLinkKeys.add(key);
        eventLinks.push(link);
      }

      for (const operation of turn.acceptedOperations) {
        operationOrder += 1;
        switch (operation.kind) {
          case "put_entity": {
            requireMatchingScope(
              operation.entity,
              worldId,
              branchId,
              "Entity",
            );
            putImmutable(
              entityIds,
              operation.entity.id,
              operation.entity,
              "Entity",
            );
            entities.set(operation.entity.lineageId, {
              record: operation.entity,
              operationOrder,
            });
            break;
          }
          case "put_claim": {
            requireMatchingScope(
              operation.claim,
              worldId,
              branchId,
              "Claim",
            );
            putImmutable(
              claimIds,
              operation.claim.id,
              operation.claim,
              "Claim",
            );
            if (!claims.has(operation.claim.id)) {
              claims.set(operation.claim.id, operation.claim);
            }
            break;
          }
          case "transition_claim": {
            const claim = claims.get(operation.claimId);
            if (!claim) {
              throw new Error(
                `Transition target ${operation.claimId} is not a visible claim`,
              );
            }
            if (!events.has(operation.causedByEventId)) {
              throw new Error(
                `Transition cause ${operation.causedByEventId} is not a visible event`,
              );
            }
            if (
              operation.validUntilEventId !== undefined
              && operation.validUntilEventId !== operation.causedByEventId
            ) {
              throw new Error(
                "Claim transition validUntilEventId must equal its causal event",
              );
            }
            claims.set(operation.claimId, {
              ...claim,
              status: operation.status,
              ...(operation.validUntilEventId
                ? { validUntilEventId: operation.validUntilEventId }
                : {}),
            });
            break;
          }
          case "put_obligation": {
            requireMatchingScope(
              operation.obligation,
              worldId,
              branchId,
              "Obligation",
            );
            putImmutable(
              obligationIds,
              operation.obligation.id,
              operation.obligation,
              "Obligation",
            );
            if (!obligations.has(operation.obligation.id)) {
              obligations.set(
                operation.obligation.id,
                operation.obligation,
              );
            }
            break;
          }
          case "transition_obligation": {
            const obligation = obligations.get(operation.obligationId);
            if (!obligation) {
              throw new Error(
                `Transition target ${operation.obligationId} is not a visible obligation`,
              );
            }
            if (!events.has(operation.causedByEventId)) {
              throw new Error(
                `Transition cause ${operation.causedByEventId} is not a visible event`,
              );
            }
            if (!obligationStatuses(obligation).has(operation.status)) {
              throw new Error(
                `Transition status ${operation.status} does not match obligation ${operation.obligationId}`,
              );
            }
            obligations.set(operation.obligationId, {
              ...obligation,
              status: operation.status,
            } as ObligationRecord);
            break;
          }
        }
      }
    }
  };

  try {
    replayTurnSequence();
  } catch (error) {
    if (!activeTurnId) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Corrupt stored turn ${activeTurnId}: ${message}`, {
      cause: error,
    });
  }

  return reconstructedStateSchema.parse({
    worldId,
    branchId,
    turns: acceptedTurns,
    entities: [...entities.values()]
      .sort((left, right) => left.operationOrder - right.operationOrder)
      .map(({ record }) => record),
    claims: [...claims.values()],
    obligations: [...obligations.values()],
    events: [...events.values()],
    eventLinks,
    outcomes: [...outcomes.values()],
  });
};
