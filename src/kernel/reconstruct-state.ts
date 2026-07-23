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
  Trigger,
} from "./types.js";

export type StoredAcceptedTurn = {
  turn: AcceptedTurnRecord;
  events: EventRecord[];
  eventLinks: EventLinkRecord[];
  outcome: OutcomeRecord;
};

export type ReplayAcceptedTurnsScope = {
  worldId: string;
  branchId: string;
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

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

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

const requireVisibleReference = (
  visibleIds: { has(id: string): boolean },
  id: string,
  owner: string,
  field: string,
  target: string,
) => {
  if (!visibleIds.has(id)) {
    throw new Error(
      `${owner} ${field} references ${id}, which is not a visible ${target}`,
    );
  }
};

const requireVisibleLocationReference = (
  entities: ReadonlyMap<string, EntityRecord>,
  id: string,
  owner: string,
  field: string,
) => {
  const entity = entities.get(id);
  if (!entity) {
    throw new Error(
      `${owner} ${field} references ${id}, which is not a visible entity`,
    );
  }
  if (entity.type !== "location") {
    throw new Error(
      `${owner} ${field} references ${id}, which is a ${entity.type} entity instead of a location entity`,
    );
  }
};

const validateTriggerReferences = (
  trigger: Trigger,
  owner: string,
  path: string,
  entities: ReadonlyMap<string, EntityRecord>,
  claimIds: ReadonlySet<string>,
  eventIds: ReadonlySet<string>,
) => {
  switch (trigger.kind) {
    case "location_entered":
      requireVisibleLocationReference(
        entities,
        trigger.locationId,
        owner,
        `${path}.locationId`,
      );
      break;
    case "entities_present":
      trigger.entityIds.forEach((entityId) =>
        requireVisibleReference(
          entities,
          entityId,
          owner,
          `${path}.entityIds`,
          "entity",
        ));
      break;
    case "claim_changed":
      requireVisibleReference(
        claimIds,
        trigger.claimId,
        owner,
        `${path}.claimId`,
        "claim",
      );
      break;
    case "event_occurred":
      requireVisibleReference(
        eventIds,
        trigger.eventId,
        owner,
        `${path}.eventId`,
        "event",
      );
      break;
    case "turn_reached":
    case "world_time_reached":
      break;
  }
};

const corruptStoredTurn = (turnId: string, error: unknown): never => {
  const message = error instanceof Error ? error.message : String(error);
  throw new Error(`Corrupt stored turn ${turnId}: ${message}`, {
    cause: error,
  });
};

export const replayAcceptedTurns = (
  storedTurns: StoredAcceptedTurn[],
  scope?: ReplayAcceptedTurnsScope,
): ReconstructedState => {
  if (storedTurns.length === 0) {
    throw new Error("Cannot replay an empty accepted-turn history");
  }

  const parsedTurns = storedTurns.map((stored, inputOrder) => {
    const turnId = stored.turn.id;
    try {
      return {
        inputOrder,
        turn: acceptedTurnRecordSchema.parse(stored.turn),
        events: stored.events.map((event) => eventRecordSchema.parse(event)),
        eventLinks: stored.eventLinks.map((link) =>
          eventLinkRecordSchema.parse(link)),
        outcome: outcomeRecordSchema.parse(stored.outcome),
      };
    } catch (error) {
      return corruptStoredTurn(turnId, error);
    }
  });
  const branchIds = new Set(parsedTurns.map(({ turn }) => turn.branchId));
  const turns = branchIds.size === 1
    ? parsedTurns.sort((left, right) =>
      left.turn.ordinal - right.turn.ordinal
      || left.inputOrder - right.inputOrder)
    : parsedTurns;

  const worldId = scope?.worldId ?? turns[0]!.turn.worldId;
  const branchId = scope?.branchId ?? turns[0]!.turn.branchId;
  let acceptedTurns: AcceptedTurnRecord[] = [];
  let entities = new Map<string, OrderedEntity>();
  let entityIds = new Map<string, EntityRecord>();
  let claimIds = new Map<string, ClaimRecord>();
  let claims = new Map<string, ClaimRecord>();
  let obligationIds = new Map<string, ObligationRecord>();
  let obligations = new Map<string, ObligationRecord>();
  let events = new Map<string, EventRecord>();
  let outcomes = new Map<string, OutcomeRecord>();
  let eventLinks: EventLinkRecord[] = [];
  let eventLinkKeys = new Set<string>();
  let turnIds = new Set<string>();
  let turnOrdinals = new Set<string>();
  let operationOrder = 0;

  for (const stored of turns) {
    const { turn } = stored;
    try {
      if (turn.worldId !== worldId) {
        throw new Error(
          `Turn belongs to world ${turn.worldId}, expected ${worldId}`,
        );
      }
      if (turnIds.has(turn.id)) {
        throw new Error(`Turn ${turn.id} has a conflicting immutable ID`);
      }
      const ordinalKey = `${turn.branchId}\u0000${turn.ordinal}`;
      if (turnOrdinals.has(ordinalKey)) {
        throw new Error(
          `Turn ordinal ${turn.ordinal} on branch ${turn.branchId} has a conflicting immutable ID`,
        );
      }

      const stagedAcceptedTurns = [...acceptedTurns, turn];
      const stagedEntities = new Map(entities);
      const stagedEntityIds = new Map(entityIds);
      const stagedClaimIds = new Map(claimIds);
      const stagedClaims = new Map(claims);
      const stagedObligationIds = new Map(obligationIds);
      const stagedObligations = new Map(obligations);
      const stagedEvents = new Map(events);
      const stagedOutcomes = new Map(outcomes);
      const stagedEventLinks = [...eventLinks];
      const stagedEventLinkKeys = new Set(eventLinkKeys);
      const stagedTurnIds = new Set(turnIds);
      const stagedTurnOrdinals = new Set(turnOrdinals);
      stagedTurnIds.add(turn.id);
      stagedTurnOrdinals.add(ordinalKey);
      let stagedOperationOrder = operationOrder;
      const currentEvents = new Map<string, EventRecord>();
      const currentEventIndexes = new Map<string, number>();
      const currentEntities = new Map<string, EntityRecord>();
      const currentClaims = new Map<string, ClaimRecord>();
      const currentObligations = new Map<string, ObligationRecord>();

      for (const [eventIndex, event] of stored.events.entries()) {
        requireMatchingScope(
          event,
          turn.worldId,
          turn.branchId,
          "Event",
        );
        if (event.turnId !== turn.id) {
          throw new Error(
            `Event ${event.id} belongs to turn ${event.turnId}, expected ${turn.id}`,
          );
        }
        putImmutable(stagedEvents, event.id, event, "Event");
        putImmutable(currentEvents, event.id, event, "Event");
        if (!currentEventIndexes.has(event.id)) {
          currentEventIndexes.set(event.id, eventIndex);
        }
      }

      requireMatchingScope(
        stored.outcome,
        turn.worldId,
        turn.branchId,
        "Outcome",
      );
      if (stored.outcome.turnId !== turn.id) {
        throw new Error(
          `Outcome ${stored.outcome.id} belongs to turn ${stored.outcome.turnId}, expected ${turn.id}`,
        );
      }
      putImmutable(
        stagedOutcomes,
        stored.outcome.id,
        stored.outcome,
        "Outcome",
      );

      for (const operation of turn.acceptedOperations) {
        switch (operation.kind) {
          case "put_entity":
            requireMatchingScope(
              operation.entity,
              turn.worldId,
              turn.branchId,
              "Entity",
            );
            putImmutable(
              stagedEntityIds,
              operation.entity.id,
              operation.entity,
              "Entity",
            );
            putImmutable(
              currentEntities,
              operation.entity.id,
              operation.entity,
              "Entity",
            );
            break;
          case "put_claim":
            requireMatchingScope(
              operation.claim,
              turn.worldId,
              turn.branchId,
              "Claim",
            );
            putImmutable(
              stagedClaimIds,
              operation.claim.id,
              operation.claim,
              "Claim",
            );
            putImmutable(
              currentClaims,
              operation.claim.id,
              operation.claim,
              "Claim",
            );
            break;
          case "put_obligation":
            requireMatchingScope(
              operation.obligation,
              turn.worldId,
              turn.branchId,
              "Obligation",
            );
            putImmutable(
              stagedObligationIds,
              operation.obligation.id,
              operation.obligation,
              "Obligation",
            );
            putImmutable(
              currentObligations,
              operation.obligation.id,
              operation.obligation,
              "Obligation",
            );
            break;
          case "transition_claim":
          case "transition_obligation": {
            break;
          }
        }
      }

      const visibleEntityIds = new Set(stagedEntityIds.keys());
      const visibleClaimIds = new Set(stagedClaimIds.keys());
      const visibleObligationIds = new Set(stagedObligationIds.keys());
      const visibleEventIds = new Set(stagedEvents.keys());

      for (const event of stored.events) {
        event.participantIds.forEach((entityId) =>
          requireVisibleReference(
            visibleEntityIds,
            entityId,
            `Event ${event.id}`,
            "participantIds",
            "entity",
          ));
        if (event.locationId !== undefined) {
          requireVisibleLocationReference(
            stagedEntityIds,
            event.locationId,
            `Event ${event.id}`,
            "locationId",
          );
        }
      }

      for (const entity of currentEntities.values()) {
        if (!currentEvents.has(entity.introducedByEventId)) {
          throw new Error(
            `Entity ${entity.id} introducedByEventId references ${entity.introducedByEventId}, which is not declared on its owning turn`,
          );
        }
        if (
          entity.validUntilEventId !== undefined
          && !currentEvents.has(entity.validUntilEventId)
        ) {
          throw new Error(
            `Entity ${entity.id} validUntilEventId references ${entity.validUntilEventId}, which is not declared on its owning turn`,
          );
        }
      }

      for (const claim of currentClaims.values()) {
        if (claim.holderId !== undefined) {
          requireVisibleReference(
            visibleEntityIds,
            claim.holderId,
            `Claim ${claim.id}`,
            "holderId",
            "entity",
          );
        }
        claim.subjectEntityIds.forEach((entityId) =>
          requireVisibleReference(
            visibleEntityIds,
            entityId,
            `Claim ${claim.id}`,
            "subjectEntityIds",
            "entity",
          ));
        const eventReferences = [
          ["sourceEventId", claim.sourceEventId],
          ["learnedByEventId", claim.learnedByEventId],
          ["disclosedByEventId", claim.disclosedByEventId],
          ["validUntilEventId", claim.validUntilEventId],
        ] as const;
        for (const [field, eventId] of eventReferences) {
          if (eventId !== undefined) {
            requireVisibleReference(
              visibleEventIds,
              eventId,
              `Claim ${claim.id}`,
              field,
              "event",
            );
          }
        }
      }

      for (const obligation of currentObligations.values()) {
        const owner = `Obligation ${obligation.id}`;
        requireVisibleReference(
          visibleEventIds,
          obligation.sourceEventId,
          owner,
          "sourceEventId",
          "event",
        );
        obligation.participantEntityIds.forEach((entityId) =>
          requireVisibleReference(
            visibleEntityIds,
            entityId,
            owner,
            "participantEntityIds",
            "entity",
          ));
        if (obligation.kind === "scheduled_effect") {
          validateTriggerReferences(
            obligation.trigger,
            owner,
            "trigger",
            stagedEntityIds,
            visibleClaimIds,
            visibleEventIds,
          );
          obligation.preventionConditions.forEach((condition, index) =>
            validateTriggerReferences(
              condition.trigger,
              owner,
              `preventionConditions[${index}].trigger`,
              stagedEntityIds,
              visibleClaimIds,
              visibleEventIds,
            ));
        }
        if (obligation.kind === "pressure") {
          if (obligation.actorOrForceId !== undefined) {
            requireVisibleReference(
              visibleEntityIds,
              obligation.actorOrForceId,
              owner,
              "actorOrForceId",
              "entity",
            );
          }
          obligation.advancementConditions.forEach((condition, index) =>
            validateTriggerReferences(
              condition.trigger,
              owner,
              `advancementConditions[${index}].trigger`,
              stagedEntityIds,
              visibleClaimIds,
              visibleEventIds,
            ));
          obligation.preventionConditions.forEach((condition, index) =>
            validateTriggerReferences(
              condition.trigger,
              owner,
              `preventionConditions[${index}].trigger`,
              stagedEntityIds,
              visibleClaimIds,
              visibleEventIds,
            ));
        }
      }

      stored.outcome.enablingClaimIds.forEach((claimId) =>
        requireVisibleReference(
          visibleClaimIds,
          claimId,
          `Outcome ${stored.outcome.id}`,
          "enablingClaimIds",
          "claim",
        ));
      stored.outcome.obstructingClaimIds.forEach((claimId) =>
        requireVisibleReference(
          visibleClaimIds,
          claimId,
          `Outcome ${stored.outcome.id}`,
          "obstructingClaimIds",
          "claim",
        ));
      for (const eventId of stored.outcome.resultingEventIds) {
        if (!currentEvents.has(eventId)) {
          throw new Error(
            `Outcome ${stored.outcome.id} resultingEventIds references ${eventId}, which is not declared on its owning turn`,
          );
        }
      }

      for (const link of stored.eventLinks) {
        const fromIndex = currentEventIndexes.get(link.fromEventId);
        if (fromIndex === undefined) {
          throw new Error(
            `Event link fromEventId ${link.fromEventId} is not declared on its owning turn`,
          );
        }
        const sameTurnTargetIndex = currentEventIndexes.get(link.toEventId);
        if (
          sameTurnTargetIndex === undefined
            ? !events.has(link.toEventId)
            : sameTurnTargetIndex >= fromIndex
        ) {
          throw new Error(
            `Event link ${link.fromEventId}/${link.toEventId} cause ${link.toEventId} is not a visible strictly earlier event`,
          );
        }
        const key = `${link.fromEventId}\u0000${link.toEventId}\u0000${link.type}`;
        if (stagedEventLinkKeys.has(key)) {
          throw new Error(`Event link ${key} has a conflicting immutable ID`);
        }
        stagedEventLinkKeys.add(key);
        stagedEventLinks.push(link);
      }

      for (const operation of turn.acceptedOperations) {
        switch (operation.kind) {
          case "transition_claim":
            if (!visibleClaimIds.has(operation.claimId)) {
              throw new Error(
                `Transition target ${operation.claimId} is not a visible claim`,
              );
            }
            if (!visibleEventIds.has(operation.causedByEventId)) {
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
            break;
          case "transition_obligation": {
            if (!visibleObligationIds.has(operation.obligationId)) {
              throw new Error(
                `Transition target ${operation.obligationId} is not a visible obligation`,
              );
            }
            if (!visibleEventIds.has(operation.causedByEventId)) {
              throw new Error(
                `Transition cause ${operation.causedByEventId} is not a visible event`,
              );
            }
            const obligation = stagedObligationIds.get(
              operation.obligationId,
            )!;
            if (!obligationStatuses(obligation).has(operation.status)) {
              throw new Error(
                `Transition status ${operation.status} does not match obligation ${operation.obligationId}`,
              );
            }
            break;
          }
          case "put_entity":
          case "put_claim":
          case "put_obligation":
            break;
        }
      }

      for (const operation of turn.acceptedOperations) {
        stagedOperationOrder += 1;
        switch (operation.kind) {
          case "put_entity":
            stagedEntities.set(operation.entity.lineageId, {
              record: operation.entity,
              operationOrder: stagedOperationOrder,
            });
            break;
          case "put_claim":
            if (!stagedClaims.has(operation.claim.id)) {
              stagedClaims.set(operation.claim.id, operation.claim);
            }
            break;
          case "transition_claim": {
            const claim = stagedClaims.get(operation.claimId)
              ?? currentClaims.get(operation.claimId)!;
            stagedClaims.set(operation.claimId, {
              ...claim,
              status: operation.status,
              ...(operation.validUntilEventId
                ? { validUntilEventId: operation.validUntilEventId }
                : {}),
            });
            break;
          }
          case "put_obligation":
            if (!stagedObligations.has(operation.obligation.id)) {
              stagedObligations.set(
                operation.obligation.id,
                operation.obligation,
              );
            }
            break;
          case "transition_obligation": {
            const obligation = stagedObligations.get(operation.obligationId)
              ?? currentObligations.get(operation.obligationId)!;
            stagedObligations.set(operation.obligationId, {
              ...obligation,
              status: operation.status,
            } as ObligationRecord);
            break;
          }
        }
      }

      acceptedTurns = stagedAcceptedTurns;
      entities = stagedEntities;
      entityIds = stagedEntityIds;
      claimIds = stagedClaimIds;
      claims = stagedClaims;
      obligationIds = stagedObligationIds;
      obligations = stagedObligations;
      events = stagedEvents;
      outcomes = stagedOutcomes;
      eventLinks = stagedEventLinks;
      eventLinkKeys = stagedEventLinkKeys;
      turnIds = stagedTurnIds;
      turnOrdinals = stagedTurnOrdinals;
      operationOrder = stagedOperationOrder;
    } catch (error) {
      corruptStoredTurn(turn.id, error);
    }
  }

  const eventPositions = new Map(
    [...events.keys()].map((eventId, index) => [eventId, index]),
  );
  eventLinks.sort((left, right) =>
    eventPositions.get(left.fromEventId)! - eventPositions.get(right.fromEventId)!
    || eventPositions.get(left.toEventId)! - eventPositions.get(right.toEventId)!
    || compareStrings(left.type, right.type)
    || compareStrings(left.fromEventId, right.fromEventId)
    || compareStrings(left.toEventId, right.toEventId));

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
