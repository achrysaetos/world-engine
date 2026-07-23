import { z } from "zod";
import type {
  AcceptedOperation,
  AcceptedTurnDraft,
  AcceptedTurnRecord,
  BranchInspection,
  BranchRecord,
  ClaimRecord,
  CommittedTurn,
  EntityRecord,
  EventLinkRecord,
  EventRecord,
  ObligationRecord,
  OutcomeRecord,
  ReconstructedState,
  WorldRecord,
} from "./types.js";

const nonBlankString = z.string().trim().min(1);
const idSchema = nonBlankString;
const localKeySchema = nonBlankString;

const entityKindSchema = z.enum([
  "character",
  "location",
  "object",
  "group",
  "concept",
  "phenomenon",
]);
const entityStatusSchema = z.enum(["stub", "materialized", "inactive"]);
const claimStatusSchema = z.enum([
  "provisional",
  "confirmed",
  "disputed",
  "invalidated",
]);
const eventLinkTypeSchema = z.enum([
  "caused_by",
  "enabled_by",
  "motivated_by",
  "revealed_by",
  "prevented_by",
]);
const outcomeResolutionSchema = z.enum([
  "succeeds",
  "succeeds_with_cost",
  "fails",
  "remains_unresolved",
]);

export const triggerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("turn_reached"), turnNumber: z.number().int().min(1) }).strict(),
  z.object({ kind: z.literal("world_time_reached"), timestamp: nonBlankString }).strict(),
  z.object({ kind: z.literal("location_entered"), locationId: idSchema }).strict(),
  z.object({ kind: z.literal("entities_present"), entityIds: z.array(idSchema) }).strict(),
  z.object({ kind: z.literal("claim_changed"), claimId: idSchema }).strict(),
  z.object({ kind: z.literal("event_occurred"), eventId: idSchema }).strict(),
]);

export const conditionSchema = z.object({
  trigger: triggerSchema,
  polarity: z.enum(["is_true", "is_false"]),
}).strict();

export const pressureStageSchema = z.object({
  description: nonBlankString,
  signals: z.array(nonBlankString),
  consequences: z.array(nonBlankString),
}).strict();

export const worldRecordSchema: z.ZodType<WorldRecord> = z.object({
  id: idSchema,
  seedId: idSchema,
  seedVersion: z.number().int().min(1),
  title: nonBlankString,
  createdAt: nonBlankString,
}).strict();

export const branchRecordSchema: z.ZodType<BranchRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  name: nonBlankString,
  parentBranchId: idSchema.optional(),
  forkedFromTurnId: idSchema.optional(),
  createdAt: nonBlankString,
}).strict();

export const acceptedTurnRecordSchema: z.ZodType<AcceptedTurnRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  turnNumber: z.number().int().min(1),
  playerInput: nonBlankString,
  narration: nonBlankString,
  acceptedAt: nonBlankString,
}).strict();

export const entityRecordSchema: z.ZodType<EntityRecord> = z.object({
  id: idSchema,
  lineageId: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  type: entityKindSchema,
  canonicalName: nonBlankString.optional(),
  aliases: z.array(nonBlankString),
  status: entityStatusSchema,
  description: nonBlankString.optional(),
  introducedByEventId: idSchema,
  validUntilEventId: idSchema.optional(),
}).strict();

export const claimRecordSchema: z.ZodType<ClaimRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  scope: z.enum(["world", "belief"]),
  holderId: idSchema.optional(),
  subjectEntityIds: z.array(idSchema),
  relationKey: nonBlankString.optional(),
  object: z.unknown().optional(),
  text: nonBlankString,
  stance: z.enum(["accepts", "rejects", "uncertain"]),
  confidence: z.enum(["hearsay", "suspected", "likely", "certain"]).optional(),
  status: claimStatusSchema,
  visibility: z.enum(["hidden", "player_known"]),
  sourceEventId: idSchema,
  learnedByEventId: idSchema.optional(),
  disclosedByEventId: idSchema.optional(),
  validUntilEventId: idSchema.optional(),
}).strict().superRefine((claim, context) => {
  if (claim.scope === "belief" && !claim.holderId) {
    context.addIssue({ code: "custom", message: "Belief claims require holderId", path: ["holderId"] });
  }
  if (claim.scope === "world" && claim.holderId) {
    context.addIssue({ code: "custom", message: "World claims cannot have holderId", path: ["holderId"] });
  }
});

const obligationEnvelopeSchema = {
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  sourceEventId: idSchema,
  participantEntityIds: z.array(idSchema),
};

export const obligationRecordSchema: z.ZodType<ObligationRecord> = z.discriminatedUnion("kind", [
  z.object({
    ...obligationEnvelopeSchema,
    kind: z.literal("thread"),
    causalStrength: z.literal("optional"),
    description: nonBlankString,
    salience: z.enum(["low", "medium", "high"]),
    status: z.enum(["open", "resolved", "discarded"]),
  }).strict(),
  z.object({
    ...obligationEnvelopeSchema,
    kind: z.literal("scheduled_effect"),
    causalStrength: z.literal("committed"),
    description: nonBlankString,
    trigger: triggerSchema,
    preventionConditions: z.array(conditionSchema),
    status: z.enum(["pending", "due", "occurred", "prevented"]),
  }).strict(),
  z.object({
    ...obligationEnvelopeSchema,
    kind: z.literal("pressure"),
    causalStrength: z.literal("process"),
    name: nonBlankString,
    actorOrForceId: idSchema.optional(),
    objective: nonBlankString,
    stage: z.number().int().min(0),
    stages: z.array(pressureStageSchema).min(1),
    advancementConditions: z.array(conditionSchema),
    preventionConditions: z.array(conditionSchema),
    status: z.enum(["active", "resolved", "collapsed"]),
  }).strict(),
]);

export const eventRecordSchema: z.ZodType<EventRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  turnId: idSchema,
  summary: nonBlankString,
  participantIds: z.array(idSchema),
  locationId: idSchema.optional(),
}).strict();

export const eventLinkRecordSchema: z.ZodType<EventLinkRecord> = z.object({
  worldId: idSchema,
  branchId: idSchema,
  fromEventId: idSchema,
  toEventId: idSchema,
  type: eventLinkTypeSchema,
}).strict();

export const outcomeRecordSchema: z.ZodType<OutcomeRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  turnId: idSchema,
  attemptedAction: nonBlankString,
  resolution: outcomeResolutionSchema,
  enablingClaimIds: z.array(idSchema),
  obstructingClaimIds: z.array(idSchema),
  resultingEventIds: z.array(idSchema),
  justification: nonBlankString,
}).strict();

const entityLineageDraftSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("new") }).strict(),
  z.object({ source: z.literal("existing"), entityId: idSchema }).strict(),
]);
const draftTriggerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("turn_reached"), turnNumber: z.number().int().min(1) }).strict(),
  z.object({ kind: z.literal("world_time_reached"), timestamp: nonBlankString }).strict(),
  z.object({ kind: z.literal("location_entered"), locationEntityKey: localKeySchema }).strict(),
  z.object({ kind: z.literal("entities_present"), entityKeys: z.array(localKeySchema) }).strict(),
  z.object({ kind: z.literal("claim_changed"), claimKey: localKeySchema }).strict(),
  z.object({ kind: z.literal("event_occurred"), eventKey: localKeySchema }).strict(),
]);
const draftConditionSchema = z.object({
  trigger: draftTriggerSchema,
  polarity: z.enum(["is_true", "is_false"]),
}).strict();
const pressureStageDraftSchema = pressureStageSchema;

const entityDraftSchema = z.object({
  key: localKeySchema,
  lineage: entityLineageDraftSchema,
  type: entityKindSchema,
  canonicalName: nonBlankString.optional(),
  aliases: z.array(nonBlankString),
  status: entityStatusSchema,
  description: nonBlankString.optional(),
  introducedByEventKey: localKeySchema,
  validUntilEventKey: localKeySchema.optional(),
}).strict();

const claimDraftSchema = z.object({
  key: localKeySchema,
  scope: z.enum(["world", "belief"]),
  holderEntityKey: localKeySchema.optional(),
  subjectEntityKeys: z.array(localKeySchema),
  relationKey: nonBlankString.optional(),
  object: z.json().optional(),
  text: nonBlankString,
  stance: z.enum(["accepts", "rejects", "uncertain"]),
  confidence: z.enum(["hearsay", "suspected", "likely", "certain"]).optional(),
  status: claimStatusSchema,
  visibility: z.enum(["hidden", "player_known"]),
  sourceEventKey: localKeySchema,
  learnedByEventKey: localKeySchema.optional(),
  disclosedByEventKey: localKeySchema.optional(),
  validUntilEventKey: localKeySchema.optional(),
}).strict().superRefine((claim, context) => {
  if (claim.scope === "belief" && !claim.holderEntityKey) {
    context.addIssue({ code: "custom", message: "Belief claims require holderEntityKey", path: ["holderEntityKey"] });
  }
  if (claim.scope === "world" && claim.holderEntityKey) {
    context.addIssue({ code: "custom", message: "World claims cannot have holderEntityKey", path: ["holderEntityKey"] });
  }
});

const obligationDraftEnvelopeSchema = {
  key: localKeySchema,
  sourceEventKey: localKeySchema,
  participantEntityKeys: z.array(localKeySchema),
};
const obligationDraftSchema = z.discriminatedUnion("kind", [
  z.object({
    ...obligationDraftEnvelopeSchema,
    kind: z.literal("thread"),
    causalStrength: z.literal("optional"),
    description: nonBlankString,
    salience: z.enum(["low", "medium", "high"]),
    status: z.enum(["open", "resolved", "discarded"]),
  }).strict(),
  z.object({
    ...obligationDraftEnvelopeSchema,
    kind: z.literal("scheduled_effect"),
    causalStrength: z.literal("committed"),
    description: nonBlankString,
    trigger: draftTriggerSchema,
    preventionConditions: z.array(draftConditionSchema),
    status: z.enum(["pending", "due", "occurred", "prevented"]),
  }).strict(),
  z.object({
    ...obligationDraftEnvelopeSchema,
    kind: z.literal("pressure"),
    causalStrength: z.literal("process"),
    name: nonBlankString,
    actorOrForceKey: localKeySchema.optional(),
    objective: nonBlankString,
    stage: z.number().int().min(0),
    stages: z.array(pressureStageDraftSchema).min(1),
    advancementConditions: z.array(draftConditionSchema),
    preventionConditions: z.array(draftConditionSchema),
    status: z.enum(["active", "resolved", "collapsed"]),
  }).strict(),
]);

const eventDraftSchema = z.object({
  key: localKeySchema,
  summary: nonBlankString,
  participantEntityKeys: z.array(localKeySchema),
  locationEntityKey: localKeySchema.optional(),
}).strict();
const eventLinkDraftSchema = z.object({
  fromEventKey: localKeySchema,
  toEventKey: localKeySchema,
  type: eventLinkTypeSchema,
}).strict();
const outcomeDraftSchema = z.object({
  attemptedAction: nonBlankString,
  resolution: outcomeResolutionSchema,
  enablingClaimKeys: z.array(localKeySchema),
  obstructingClaimKeys: z.array(localKeySchema),
  resultingEventKeys: z.array(localKeySchema),
  justification: nonBlankString,
}).strict();
const claimTransitionDraftSchema = z.object({
  claimKey: localKeySchema,
  status: claimStatusSchema,
  causalEventKey: localKeySchema.optional(),
}).strict();
const obligationTransitionDraftSchema = z.object({
  obligationKey: localKeySchema,
  status: z.enum([
    "open", "resolved", "discarded", "pending", "due", "occurred", "prevented", "active", "collapsed",
  ]),
  causalEventKey: localKeySchema.optional(),
}).strict();

const addReferenceIssue = (context: z.RefinementCtx, path: (string | number)[], message: string) => {
  context.addIssue({ code: "custom", path, message });
};

const checkDraftTriggerReferences = (
  trigger: z.infer<typeof draftTriggerSchema>,
  entityByKey: Map<string, z.infer<typeof entityDraftSchema>>,
  claimKeys: Set<string>,
  eventKeys: Set<string>,
  context: z.RefinementCtx,
  path: (string | number)[],
) => {
  switch (trigger.kind) {
    case "location_entered": {
      const entity = entityByKey.get(trigger.locationEntityKey);
      if (!entity || entity.type !== "location") {
        addReferenceIssue(context, [...path, "locationEntityKey"], "location_entered must reference a declared location key");
      }
      break;
    }
    case "entities_present":
      trigger.entityKeys.forEach((key, index) => {
        if (!entityByKey.has(key)) addReferenceIssue(context, [...path, "entityKeys", index], "Unknown entity key");
      });
      break;
    case "claim_changed":
      if (!claimKeys.has(trigger.claimKey)) addReferenceIssue(context, [...path, "claimKey"], "Unknown claim key");
      break;
    case "event_occurred":
      if (!eventKeys.has(trigger.eventKey)) addReferenceIssue(context, [...path, "eventKey"], "Unknown event key");
      break;
    default:
      break;
  }
};

export const acceptedTurnDraftSchema: z.ZodType<AcceptedTurnDraft> = z.object({
  worldId: idSchema,
  branchId: idSchema,
  playerInput: nonBlankString,
  narration: nonBlankString,
  entities: z.array(entityDraftSchema),
  claims: z.array(claimDraftSchema),
  obligations: z.array(obligationDraftSchema),
  events: z.array(eventDraftSchema),
  eventLinks: z.array(eventLinkDraftSchema),
  outcome: outcomeDraftSchema,
  claimTransitions: z.array(claimTransitionDraftSchema),
  obligationTransitions: z.array(obligationTransitionDraftSchema),
}).strict().superRefine((draft, context) => {
  const arrays = [
    ["entities", draft.entities],
    ["claims", draft.claims],
    ["obligations", draft.obligations],
    ["events", draft.events],
  ] as const;
  for (const [name, records] of arrays) {
    const seen = new Set<string>();
    records.forEach((record, index) => {
      if (seen.has(record.key)) addReferenceIssue(context, [name, index, "key"], `Duplicate ${name} key`);
      seen.add(record.key);
    });
  }

  const entityByKey = new Map(draft.entities.map((entity) => [entity.key, entity]));
  const claimByKey = new Map(draft.claims.map((claim) => [claim.key, claim]));
  const obligationByKey = new Map(draft.obligations.map((obligation) => [obligation.key, obligation]));
  const eventIndex = new Map(draft.events.map((event, index) => [event.key, index]));
  const eventKeys = new Set(eventIndex.keys());
  const claimKeys = new Set(claimByKey.keys());

  const requireEntity = (key: string, path: (string | number)[], locationOnly = false) => {
    const entity = entityByKey.get(key);
    if (!entity || (locationOnly && entity.type !== "location")) {
      addReferenceIssue(context, path, locationOnly ? "Expected a declared location key" : "Unknown entity key");
    }
  };
  const requireEvent = (key: string, path: (string | number)[]) => {
    if (!eventKeys.has(key)) addReferenceIssue(context, path, "Unknown event key");
  };

  draft.entities.forEach((entity, index) => {
    requireEvent(entity.introducedByEventKey, ["entities", index, "introducedByEventKey"]);
    if (entity.validUntilEventKey) requireEvent(entity.validUntilEventKey, ["entities", index, "validUntilEventKey"]);
  });
  draft.claims.forEach((claim, index) => {
    claim.subjectEntityKeys.forEach((key, subjectIndex) => requireEntity(key, ["claims", index, "subjectEntityKeys", subjectIndex]));
    if (claim.holderEntityKey) requireEntity(claim.holderEntityKey, ["claims", index, "holderEntityKey"]);
    ["sourceEventKey", "learnedByEventKey", "disclosedByEventKey", "validUntilEventKey"].forEach((field) => {
      const key = claim[field as keyof typeof claim];
      if (typeof key === "string") requireEvent(key, ["claims", index, field]);
    });
  });
  draft.obligations.forEach((obligation, index) => {
    requireEvent(obligation.sourceEventKey, ["obligations", index, "sourceEventKey"]);
    obligation.participantEntityKeys.forEach((key, participantIndex) => requireEntity(key, ["obligations", index, "participantEntityKeys", participantIndex]));
    if (obligation.kind === "pressure" && obligation.actorOrForceKey) requireEntity(obligation.actorOrForceKey, ["obligations", index, "actorOrForceKey"]);
    if (obligation.kind === "scheduled_effect") {
      checkDraftTriggerReferences(obligation.trigger, entityByKey, claimKeys, eventKeys, context, ["obligations", index, "trigger"]);
      obligation.preventionConditions.forEach((condition, conditionIndex) => checkDraftTriggerReferences(condition.trigger, entityByKey, claimKeys, eventKeys, context, ["obligations", index, "preventionConditions", conditionIndex, "trigger"]));
    }
    if (obligation.kind === "pressure") {
      obligation.advancementConditions.forEach((condition, conditionIndex) => checkDraftTriggerReferences(condition.trigger, entityByKey, claimKeys, eventKeys, context, ["obligations", index, "advancementConditions", conditionIndex, "trigger"]));
      obligation.preventionConditions.forEach((condition, conditionIndex) => checkDraftTriggerReferences(condition.trigger, entityByKey, claimKeys, eventKeys, context, ["obligations", index, "preventionConditions", conditionIndex, "trigger"]));
    }
  });
  draft.events.forEach((event, index) => {
    event.participantEntityKeys.forEach((key, participantIndex) => requireEntity(key, ["events", index, "participantEntityKeys", participantIndex]));
    if (event.locationEntityKey) requireEntity(event.locationEntityKey, ["events", index, "locationEntityKey"], true);
  });
  draft.eventLinks.forEach((link, index) => {
    requireEvent(link.fromEventKey, ["eventLinks", index, "fromEventKey"]);
    requireEvent(link.toEventKey, ["eventLinks", index, "toEventKey"]);
    const fromIndex = eventIndex.get(link.fromEventKey);
    const toIndex = eventIndex.get(link.toEventKey);
    if (fromIndex !== undefined && toIndex !== undefined && toIndex >= fromIndex) {
      addReferenceIssue(context, ["eventLinks", index, "toEventKey"], "Causal targets must appear before the explained event");
    }
  });
  draft.outcome.enablingClaimKeys.forEach((key, index) => {
    if (!claimKeys.has(key)) addReferenceIssue(context, ["outcome", "enablingClaimKeys", index], "Unknown claim key");
  });
  draft.outcome.obstructingClaimKeys.forEach((key, index) => {
    if (!claimKeys.has(key)) addReferenceIssue(context, ["outcome", "obstructingClaimKeys", index], "Unknown claim key");
  });
  draft.outcome.resultingEventKeys.forEach((key, index) => requireEvent(key, ["outcome", "resultingEventKeys", index]));
  draft.claimTransitions.forEach((transition, index) => {
    if (!claimKeys.has(transition.claimKey)) addReferenceIssue(context, ["claimTransitions", index, "claimKey"], "Unknown claim key");
    if (!transition.causalEventKey) addReferenceIssue(context, ["claimTransitions", index, "causalEventKey"], "Claim transitions require a causal event");
    else requireEvent(transition.causalEventKey, ["claimTransitions", index, "causalEventKey"]);
  });
  draft.obligationTransitions.forEach((transition, index) => {
    const obligation = obligationByKey.get(transition.obligationKey);
    if (!obligation) addReferenceIssue(context, ["obligationTransitions", index, "obligationKey"], "Unknown obligation key");
    if (!transition.causalEventKey) addReferenceIssue(context, ["obligationTransitions", index, "causalEventKey"], "Obligation transitions require a causal event");
    else requireEvent(transition.causalEventKey, ["obligationTransitions", index, "causalEventKey"]);
    if (obligation && ![
      ...(obligation.kind === "thread" ? ["open", "resolved", "discarded"] : []),
      ...(obligation.kind === "scheduled_effect" ? ["pending", "due", "occurred", "prevented"] : []),
      ...(obligation.kind === "pressure" ? ["active", "resolved", "collapsed"] : []),
    ].includes(transition.status)) {
      addReferenceIssue(context, ["obligationTransitions", index, "status"], "Transition status does not match obligation kind");
    }
  });
});

export const acceptedOperationSchema: z.ZodType<AcceptedOperation> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("entity_created"), entity: entityRecordSchema }).strict(),
  z.object({ kind: z.literal("claim_created"), claim: claimRecordSchema }).strict(),
  z.object({ kind: z.literal("obligation_created"), obligation: obligationRecordSchema }).strict(),
  z.object({ kind: z.literal("event_created"), event: eventRecordSchema }).strict(),
  z.object({ kind: z.literal("event_linked"), eventLink: eventLinkRecordSchema }).strict(),
  z.object({ kind: z.literal("claim_transitioned"), claimId: idSchema, status: claimStatusSchema, causalEventId: idSchema }).strict(),
  z.object({ kind: z.literal("obligation_transitioned"), obligationId: idSchema, status: z.enum(["open", "resolved", "discarded", "pending", "due", "occurred", "prevented", "active", "collapsed"]), causalEventId: idSchema }).strict(),
]);

export const committedTurnSchema: z.ZodType<CommittedTurn> = z.object({
  turn: acceptedTurnRecordSchema,
  operations: z.array(acceptedOperationSchema),
  outcome: outcomeRecordSchema,
}).strict();

export const reconstructedStateSchema: z.ZodType<ReconstructedState> = z.object({
  world: worldRecordSchema,
  branch: branchRecordSchema,
  turn: acceptedTurnRecordSchema.optional(),
  entities: z.array(entityRecordSchema),
  claims: z.array(claimRecordSchema),
  obligations: z.array(obligationRecordSchema),
  events: z.array(eventRecordSchema),
  eventLinks: z.array(eventLinkRecordSchema),
  outcomes: z.array(outcomeRecordSchema),
}).strict();

export const branchInspectionSchema: z.ZodType<BranchInspection> = z.object({
  branch: branchRecordSchema,
  headTurn: acceptedTurnRecordSchema.optional(),
  state: reconstructedStateSchema,
}).strict();
