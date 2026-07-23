import {
  acceptedOperationSchema,
  acceptedTurnDraftSchema,
  committedTurnSchema,
  entityRecordSchema,
  eventLinkRecordSchema,
  eventRecordSchema,
  obligationRecordSchema,
  outcomeRecordSchema,
  claimRecordSchema,
} from "./schemas.js";
import type {
  AcceptedOperation,
  AcceptedTurnDraft,
  BranchRecord,
  ClaimRecord,
  CommittedTurn,
  DraftCondition,
  DraftReference,
  DraftTrigger,
  EntityRecord,
  EventRecord,
  ObligationDraft,
  ObligationRecord,
  Trigger,
} from "./types.js";

export type VisibleEntity = {
  id: string;
  lineageId: string;
  type: EntityRecord["type"];
};

export type VisibleObligation = {
  id: string;
  kind: ObligationRecord["kind"];
};

export type AcceptedTurnVisibility = {
  branch: BranchRecord | undefined;
  headTurnId: string | null;
  nextOrdinal: number;
  entities: Map<string, VisibleEntity>;
  claims: Set<string>;
  obligations: Map<string, VisibleObligation>;
  events: Set<string>;
};

export type ResolveAcceptedTurnDependencies = {
  generateId: () => string;
  now: () => string;
};

const requireExisting = (
  reference: DraftReference,
  visibleIds: Set<string>,
  kind: string,
) => {
  if (reference.source === "existing" && !visibleIds.has(reference.id)) {
    throw new Error(`Reference ${reference.id} is not a visible ${kind}`);
  }
};

const validateTrigger = (
  trigger: DraftTrigger,
  visibility: AcceptedTurnVisibility,
) => {
  switch (trigger.kind) {
    case "location_entered":
      if (trigger.locationEntity.source === "existing") {
        const entity = visibility.entities.get(trigger.locationEntity.id);
        if (!entity || entity.type !== "location") {
          throw new Error(
            `Reference ${trigger.locationEntity.id} is not a visible location entity`,
          );
        }
      }
      break;
    case "entities_present":
      trigger.entities.forEach((reference) =>
        requireExisting(reference, new Set(visibility.entities.keys()), "entity"));
      break;
    case "claim_changed":
      requireExisting(trigger.claim, visibility.claims, "claim");
      break;
    case "event_occurred":
      requireExisting(trigger.event, visibility.events, "event");
      break;
    default:
      break;
  }
};

const validateCondition = (
  condition: DraftCondition,
  visibility: AcceptedTurnVisibility,
) => validateTrigger(condition.trigger, visibility);

const statusesForObligation = (
  kind: ObligationRecord["kind"],
): Set<string> => {
  switch (kind) {
    case "thread":
      return new Set(["open", "resolved", "discarded"]);
    case "scheduled_effect":
      return new Set(["pending", "due", "occurred", "prevented"]);
    case "pressure":
      return new Set(["active", "resolved", "collapsed"]);
  }
};

const validateExistingReferences = (
  draft: AcceptedTurnDraft,
  visibility: AcceptedTurnVisibility,
) => {
  const visibleEntityIds = new Set(visibility.entities.keys());

  for (const entity of draft.entities) {
    if (
      entity.lineage.source === "existing"
      && !visibility.entities.has(entity.lineage.entityId)
    ) {
      throw new Error(
        `Reference ${entity.lineage.entityId} is not a visible entity for lineage overlay`,
      );
    }
  }

  for (const claim of draft.claims) {
    claim.subjectEntities.forEach((reference) =>
      requireExisting(reference, visibleEntityIds, "entity"));
    if (claim.holderEntity) {
      requireExisting(claim.holderEntity, visibleEntityIds, "entity");
    }
    requireExisting(claim.sourceEvent, visibility.events, "event");
    if (claim.learnedByEvent) {
      requireExisting(claim.learnedByEvent, visibility.events, "event");
    }
    if (claim.disclosedByEvent) {
      requireExisting(claim.disclosedByEvent, visibility.events, "event");
    }
    if (claim.validUntilEvent) {
      requireExisting(claim.validUntilEvent, visibility.events, "event");
    }
  }

  for (const obligation of draft.obligations) {
    requireExisting(obligation.sourceEvent, visibility.events, "event");
    obligation.participantEntities.forEach((reference) =>
      requireExisting(reference, visibleEntityIds, "entity"));
    if (obligation.kind === "scheduled_effect") {
      validateTrigger(obligation.trigger, visibility);
      obligation.preventionConditions.forEach((condition) =>
        validateCondition(condition, visibility));
    }
    if (obligation.kind === "pressure") {
      if (obligation.actorOrForce) {
        requireExisting(obligation.actorOrForce, visibleEntityIds, "entity");
      }
      obligation.advancementConditions.forEach((condition) =>
        validateCondition(condition, visibility));
      obligation.preventionConditions.forEach((condition) =>
        validateCondition(condition, visibility));
    }
  }

  for (const event of draft.events) {
    event.participantEntities.forEach((reference) =>
      requireExisting(reference, visibleEntityIds, "entity"));
    if (event.locationEntity?.source === "existing") {
      const entity = visibility.entities.get(event.locationEntity.id);
      if (!entity || entity.type !== "location") {
        throw new Error(
          `Reference ${event.locationEntity.id} is not a visible location entity`,
        );
      }
    }
  }

  for (const link of draft.eventLinks) {
    requireExisting(link.toEvent, visibility.events, "event");
  }
  draft.outcome.enablingClaims.forEach((reference) =>
    requireExisting(reference, visibility.claims, "claim"));
  draft.outcome.obstructingClaims.forEach((reference) =>
    requireExisting(reference, visibility.claims, "claim"));

  for (const transition of draft.claimTransitions) {
    requireExisting(transition.claim, visibility.claims, "claim");
    if (transition.causedByEvent) {
      requireExisting(transition.causedByEvent, visibility.events, "event");
    }
  }
  for (const transition of draft.obligationTransitions) {
    if (transition.obligation.source === "existing") {
      const obligation = visibility.obligations.get(transition.obligation.id);
      if (!obligation) {
        throw new Error(
          `Reference ${transition.obligation.id} is not a visible obligation`,
        );
      }
      if (!statusesForObligation(obligation.kind).has(transition.status)) {
        throw new Error(
          `Transition status ${transition.status} does not match visible obligation kind`,
        );
      }
    }
    if (transition.causedByEvent) {
      requireExisting(transition.causedByEvent, visibility.events, "event");
    }
  }
};

const allocateKeyMap = (
  records: Array<{ key: string }>,
  generateId: () => string,
): Record<string, string> => Object.fromEntries(
  records.map((record) => [record.key, generateId()]),
);

const resolveReference = (
  reference: DraftReference,
  draftIds: Record<string, string>,
): string => reference.source === "existing"
  ? reference.id
  : draftIds[reference.key]!;

const resolveTrigger = (
  trigger: DraftTrigger,
  keyMaps: CommittedTurn["keyMaps"],
): Trigger => {
  switch (trigger.kind) {
    case "location_entered":
      return {
        kind: trigger.kind,
        locationId: resolveReference(trigger.locationEntity, keyMaps.entities),
      };
    case "entities_present":
      return {
        kind: trigger.kind,
        entityIds: trigger.entities.map((reference) =>
          resolveReference(reference, keyMaps.entities)),
      };
    case "claim_changed":
      return {
        kind: trigger.kind,
        claimId: resolveReference(trigger.claim, keyMaps.claims),
      };
    case "event_occurred":
      return {
        kind: trigger.kind,
        eventId: resolveReference(trigger.event, keyMaps.events),
      };
    case "turn_reached":
    case "world_time_reached":
      return trigger;
  }
};

const resolveConditions = (
  conditions: DraftCondition[],
  keyMaps: CommittedTurn["keyMaps"],
) => conditions.map((condition) => ({
  trigger: resolveTrigger(condition.trigger, keyMaps),
  polarity: condition.polarity,
}));

const resolveObligation = (
  draft: ObligationDraft,
  id: string,
  worldId: string,
  branchId: string,
  keyMaps: CommittedTurn["keyMaps"],
): ObligationRecord => {
  const envelope = {
    id,
    worldId,
    branchId,
    sourceEventId: resolveReference(draft.sourceEvent, keyMaps.events),
    participantEntityIds: draft.participantEntities.map((reference) =>
      resolveReference(reference, keyMaps.entities)),
  };
  switch (draft.kind) {
    case "thread":
      return obligationRecordSchema.parse({
        ...envelope,
        kind: draft.kind,
        causalStrength: draft.causalStrength,
        description: draft.description,
        salience: draft.salience,
        status: draft.status,
      });
    case "scheduled_effect":
      return obligationRecordSchema.parse({
        ...envelope,
        kind: draft.kind,
        causalStrength: draft.causalStrength,
        description: draft.description,
        trigger: resolveTrigger(draft.trigger, keyMaps),
        preventionConditions: resolveConditions(
          draft.preventionConditions,
          keyMaps,
        ),
        status: draft.status,
      });
    case "pressure":
      return obligationRecordSchema.parse({
        ...envelope,
        kind: draft.kind,
        causalStrength: draft.causalStrength,
        name: draft.name,
        ...(draft.actorOrForce
          ? {
              actorOrForceId: resolveReference(
                draft.actorOrForce,
                keyMaps.entities,
              ),
            }
          : {}),
        objective: draft.objective,
        stage: draft.stage,
        stages: draft.stages,
        advancementConditions: resolveConditions(
          draft.advancementConditions,
          keyMaps,
        ),
        preventionConditions: resolveConditions(
          draft.preventionConditions,
          keyMaps,
        ),
        status: draft.status,
      });
  }
};

export const resolveAcceptedTurn = (
  input: AcceptedTurnDraft,
  visibility: AcceptedTurnVisibility,
  dependencies: ResolveAcceptedTurnDependencies,
): CommittedTurn => {
  const draft = acceptedTurnDraftSchema.parse(input);
  const branch = visibility.branch;
  if (!branch) {
    throw new Error(`Branch ${draft.branchId} does not exist`);
  }
  if (branch.worldId !== draft.worldId) {
    throw new Error(
      `Branch ${draft.branchId} does not belong to world ${draft.worldId}`,
    );
  }
  if (visibility.headTurnId !== draft.expectedHeadTurnId) {
    throw new Error(
      `Expected head ${String(draft.expectedHeadTurnId)}, found ${String(visibility.headTurnId)}`,
    );
  }

  validateExistingReferences(draft, visibility);

  const turnId = dependencies.generateId();
  const outcomeId = dependencies.generateId();
  const keyMaps = {
    events: allocateKeyMap(draft.events, dependencies.generateId),
    entities: allocateKeyMap(draft.entities, dependencies.generateId),
    claims: allocateKeyMap(draft.claims, dependencies.generateId),
    obligations: allocateKeyMap(draft.obligations, dependencies.generateId),
  };
  const lineageIds = Object.fromEntries(draft.entities.map((entity) => [
    entity.key,
    entity.lineage.source === "new"
      ? dependencies.generateId()
      : visibility.entities.get(entity.lineage.entityId)!.lineageId,
  ]));
  const committedAt = dependencies.now();

  const events: EventRecord[] = draft.events.map((event) =>
    eventRecordSchema.parse({
      id: keyMaps.events[event.key],
      worldId: draft.worldId,
      branchId: draft.branchId,
      turnId,
      summary: event.summary,
      participantIds: event.participantEntities.map((reference) =>
        resolveReference(reference, keyMaps.entities)),
      ...(event.locationEntity
        ? {
            locationId: resolveReference(
              event.locationEntity,
              keyMaps.entities,
            ),
          }
        : {}),
    }));
  const entities = draft.entities.map((entity) =>
    entityRecordSchema.parse({
      id: keyMaps.entities[entity.key],
      lineageId: lineageIds[entity.key],
      worldId: draft.worldId,
      branchId: draft.branchId,
      type: entity.type,
      ...(entity.canonicalName ? { canonicalName: entity.canonicalName } : {}),
      aliases: entity.aliases,
      status: entity.status,
      ...(entity.description ? { description: entity.description } : {}),
      introducedByEventId: keyMaps.events[entity.introducedByEventKey],
      ...(entity.validUntilEventKey
        ? { validUntilEventId: keyMaps.events[entity.validUntilEventKey] }
        : {}),
    }));
  const claims: ClaimRecord[] = draft.claims.map((claim) =>
    claimRecordSchema.parse({
      id: keyMaps.claims[claim.key],
      worldId: draft.worldId,
      branchId: draft.branchId,
      scope: claim.scope,
      ...(claim.holderEntity
        ? {
            holderId: resolveReference(
              claim.holderEntity,
              keyMaps.entities,
            ),
          }
        : {}),
      subjectEntityIds: claim.subjectEntities.map((reference) =>
        resolveReference(reference, keyMaps.entities)),
      ...(claim.relationKey ? { relationKey: claim.relationKey } : {}),
      ...(claim.object !== undefined ? { object: claim.object } : {}),
      text: claim.text,
      stance: claim.stance,
      ...(claim.confidence ? { confidence: claim.confidence } : {}),
      status: claim.status,
      visibility: claim.visibility,
      sourceEventId: resolveReference(claim.sourceEvent, keyMaps.events),
      ...(claim.learnedByEvent
        ? {
            learnedByEventId: resolveReference(
              claim.learnedByEvent,
              keyMaps.events,
            ),
          }
        : {}),
      ...(claim.disclosedByEvent
        ? {
            disclosedByEventId: resolveReference(
              claim.disclosedByEvent,
              keyMaps.events,
            ),
          }
        : {}),
      ...(claim.validUntilEvent
        ? {
            validUntilEventId: resolveReference(
              claim.validUntilEvent,
              keyMaps.events,
            ),
          }
        : {}),
    }));
  const obligations = draft.obligations.map((obligation) =>
    resolveObligation(
      obligation,
      keyMaps.obligations[obligation.key]!,
      draft.worldId,
      draft.branchId,
      keyMaps,
    ));
  const eventLinks = draft.eventLinks.map((link) =>
    eventLinkRecordSchema.parse({
      fromEventId: resolveReference(link.fromEvent, keyMaps.events),
      toEventId: resolveReference(link.toEvent, keyMaps.events),
      type: link.type,
    }));
  const outcome = outcomeRecordSchema.parse({
    id: outcomeId,
    worldId: draft.worldId,
    branchId: draft.branchId,
    turnId,
    attemptedAction: draft.outcome.attemptedAction,
    resolution: draft.outcome.resolution,
    enablingClaimIds: draft.outcome.enablingClaims.map((reference) =>
      resolveReference(reference, keyMaps.claims)),
    obstructingClaimIds: draft.outcome.obstructingClaims.map((reference) =>
      resolveReference(reference, keyMaps.claims)),
    resultingEventIds: draft.outcome.resultingEvents.map((reference) =>
      resolveReference(reference, keyMaps.events)),
    justification: draft.outcome.justification,
  });

  const operations: AcceptedOperation[] = [
    ...entities.map((entity) =>
      acceptedOperationSchema.parse({ kind: "put_entity", entity })),
    ...claims.map((claim) =>
      acceptedOperationSchema.parse({ kind: "put_claim", claim })),
    ...draft.claimTransitions.map((transition) => {
      const causedByEventId = resolveReference(
        transition.causedByEvent!,
        keyMaps.events,
      );
      return acceptedOperationSchema.parse({
        kind: "transition_claim",
        claimId: resolveReference(transition.claim, keyMaps.claims),
        status: transition.status,
        causedByEventId,
        validUntilEventId: causedByEventId,
      });
    }),
    ...obligations.map((obligation) =>
      acceptedOperationSchema.parse({ kind: "put_obligation", obligation })),
    ...draft.obligationTransitions.map((transition) =>
      acceptedOperationSchema.parse({
        kind: "transition_obligation",
        obligationId: resolveReference(
          transition.obligation,
          keyMaps.obligations,
        ),
        status: transition.status,
        causedByEventId: resolveReference(
          transition.causedByEvent!,
          keyMaps.events,
        ),
      })),
  ];

  return committedTurnSchema.parse({
    turn: {
      id: turnId,
      worldId: draft.worldId,
      branchId: draft.branchId,
      ordinal: visibility.nextOrdinal,
      playerInput: draft.playerInput,
      committedAt,
      acceptedOperations: operations,
    },
    outcome,
    events,
    eventLinks,
    entities,
    claims,
    obligations,
    keyMaps,
  });
};
