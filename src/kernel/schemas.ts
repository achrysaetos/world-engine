import { z } from "zod";
import type {
  AcceptedOperation,
  AcceptedTurnDraft,
  AcceptedTurnRecord,
  BranchCommitContext,
  BranchCommitContextInput,
  BranchInspection,
  BranchRecord,
  ClaimRecord,
  CommittedTurn,
  CreateWorldInput,
  CreatedWorld,
  EntityRecord,
  EventLinkRecord,
  EventRecord,
  ForkBeforeTurnInput,
  ForkBranchInput,
  ObligationRecord,
  OutcomeRecord,
  ReconstructedState,
  TurnArtifactDraft,
  TurnArtifactRecord,
  TransitionOperation,
  WorldRecord,
} from "./types.js";
import type { ModelMetadata } from "../model/model-client.js";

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

export const branchCommitContextInputSchema: z.ZodType<BranchCommitContextInput> = z.object({
  worldId: idSchema,
  branchId: idSchema,
}).strict();

export const branchCommitContextSchema: z.ZodType<BranchCommitContext> = z.object({
  headTurnId: idSchema.nullable(),
  nextOrdinal: z.number().int().min(1),
}).strict();

export const forkBranchInputSchema: z.ZodType<ForkBranchInput> = z.object({
  worldId: idSchema,
  sourceBranchId: idSchema,
  throughTurnId: idSchema.nullable(),
  name: nonBlankString,
}).strict();

export const forkBeforeTurnInputSchema: z.ZodType<ForkBeforeTurnInput> = z.object({
  worldId: idSchema,
  sourceBranchId: idSchema,
  turnId: idSchema,
  name: nonBlankString,
}).strict();

export const createWorldInputSchema: z.ZodType<CreateWorldInput> = z.object({
  seedId: idSchema,
  seedVersion: z.number().int().min(1),
  title: nonBlankString,
  rootBranchName: nonBlankString,
}).strict();

export const createdWorldSchema: z.ZodType<CreatedWorld> = z.object({
  world: worldRecordSchema,
  rootBranch: branchRecordSchema,
}).strict();

export const entityRecordSchema: z.ZodType<EntityRecord> = z.object({
  id: idSchema,
  lineageId: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  type: entityKindSchema,
  role: z.literal("player_character").optional(),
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
const draftOnlyReferenceSchema = z.object({
  source: z.literal("draft"),
  key: localKeySchema,
}).strict();
const draftReferenceSchema = z.discriminatedUnion("source", [
  draftOnlyReferenceSchema,
  z.object({ source: z.literal("existing"), id: idSchema }).strict(),
]);
const draftTriggerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("turn_reached"), turnNumber: z.number().int().min(1) }).strict(),
  z.object({ kind: z.literal("world_time_reached"), timestamp: nonBlankString }).strict(),
  z.object({ kind: z.literal("location_entered"), locationEntity: draftReferenceSchema }).strict(),
  z.object({ kind: z.literal("entities_present"), entities: z.array(draftReferenceSchema) }).strict(),
  z.object({ kind: z.literal("claim_changed"), claim: draftReferenceSchema }).strict(),
  z.object({ kind: z.literal("event_occurred"), event: draftReferenceSchema }).strict(),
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
  role: z.literal("player_character").optional(),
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
  holderEntity: draftReferenceSchema.optional(),
  subjectEntities: z.array(draftReferenceSchema),
  relationKey: nonBlankString.optional(),
  object: z.json().optional(),
  text: nonBlankString,
  stance: z.enum(["accepts", "rejects", "uncertain"]),
  confidence: z.enum(["hearsay", "suspected", "likely", "certain"]).optional(),
  status: claimStatusSchema,
  visibility: z.enum(["hidden", "player_known"]),
  sourceEvent: draftReferenceSchema,
  learnedByEvent: draftReferenceSchema.optional(),
  disclosedByEvent: draftReferenceSchema.optional(),
  validUntilEvent: draftReferenceSchema.optional(),
}).strict().superRefine((claim, context) => {
  if (claim.scope === "belief" && !claim.holderEntity) {
    context.addIssue({ code: "custom", message: "Belief claims require holderEntity", path: ["holderEntity"] });
  }
  if (claim.scope === "world" && claim.holderEntity) {
    context.addIssue({ code: "custom", message: "World claims cannot have holderEntity", path: ["holderEntity"] });
  }
});

const obligationDraftEnvelopeSchema = {
  key: localKeySchema,
  sourceEvent: draftReferenceSchema,
  participantEntities: z.array(draftReferenceSchema),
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
    actorOrForce: draftReferenceSchema.optional(),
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
  participantEntities: z.array(draftReferenceSchema),
  locationEntity: draftReferenceSchema.optional(),
}).strict();
const eventLinkDraftSchema = z.object({
  fromEvent: draftOnlyReferenceSchema,
  toEvent: draftReferenceSchema,
  type: eventLinkTypeSchema,
}).strict();
const outcomeDraftSchema = z.object({
  attemptedAction: nonBlankString,
  resolution: outcomeResolutionSchema,
  enablingClaims: z.array(draftReferenceSchema),
  obstructingClaims: z.array(draftReferenceSchema),
  resultingEvents: z.array(draftOnlyReferenceSchema),
  justification: nonBlankString,
}).strict();
const claimTransitionDraftSchema = z.object({
  claim: draftReferenceSchema,
  status: claimStatusSchema,
  causedByEvent: draftReferenceSchema,
}).strict();
const obligationTransitionDraftSchema = z.object({
  obligation: draftReferenceSchema,
  status: z.enum([
    "open", "resolved", "discarded", "pending", "due", "occurred", "prevented", "active", "collapsed",
  ]),
  causedByEvent: draftReferenceSchema,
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
  const checkReference = (
    reference: z.infer<typeof draftReferenceSchema>,
    knownKeys: Set<string>,
    referencePath: (string | number)[],
    message: string,
  ) => {
    if (reference.source === "draft" && !knownKeys.has(reference.key)) {
      addReferenceIssue(context, referencePath, message);
    }
  };
  switch (trigger.kind) {
    case "location_entered": {
      if (trigger.locationEntity.source === "draft") {
        const entity = entityByKey.get(trigger.locationEntity.key);
        if (!entity || entity.type !== "location") {
          addReferenceIssue(context, [...path, "locationEntity"], "location_entered must reference a declared location key");
        }
      }
      break;
    }
    case "entities_present":
      trigger.entities.forEach((reference, index) => {
        checkReference(reference, new Set(entityByKey.keys()), [...path, "entities", index], "Unknown entity key");
      });
      break;
    case "claim_changed":
      checkReference(trigger.claim, claimKeys, [...path, "claim"], "Unknown claim key");
      break;
    case "event_occurred":
      checkReference(trigger.event, eventKeys, [...path, "event"], "Unknown event key");
      break;
    default:
      break;
  }
};

export const acceptedTurnDraftSchema: z.ZodType<AcceptedTurnDraft> = z.object({
  worldId: idSchema,
  branchId: idSchema,
  expectedHeadTurnId: idSchema.nullable(),
  playerInput: nonBlankString,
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

  const requireEntity = (
    reference: z.infer<typeof draftReferenceSchema>,
    path: (string | number)[],
    locationOnly = false,
  ) => {
    if (reference.source === "draft") {
      const entity = entityByKey.get(reference.key);
      if (!entity || (locationOnly && entity.type !== "location")) {
        addReferenceIssue(context, path, locationOnly ? "Expected a declared location key" : "Unknown entity key");
      }
    }
  };
  const requireEvent = (reference: z.infer<typeof draftReferenceSchema>, path: (string | number)[]) => {
    if (reference.source === "draft" && !eventKeys.has(reference.key)) {
      addReferenceIssue(context, path, "Unknown event key");
    }
  };
  const requireClaim = (reference: z.infer<typeof draftReferenceSchema>, path: (string | number)[]) => {
    if (reference.source === "draft" && !claimKeys.has(reference.key)) {
      addReferenceIssue(context, path, "Unknown claim key");
    }
  };
  const requireObligation = (reference: z.infer<typeof draftReferenceSchema>, path: (string | number)[]) => {
    if (reference.source === "draft" && !obligationByKey.has(reference.key)) {
      addReferenceIssue(context, path, "Unknown obligation key");
    }
  };

  draft.entities.forEach((entity, index) => {
    if (!eventKeys.has(entity.introducedByEventKey)) {
      addReferenceIssue(context, ["entities", index, "introducedByEventKey"], "Unknown event key");
    }
    if (entity.validUntilEventKey && !eventKeys.has(entity.validUntilEventKey)) {
      addReferenceIssue(context, ["entities", index, "validUntilEventKey"], "Unknown event key");
    }
  });
  draft.claims.forEach((claim, index) => {
    claim.subjectEntities.forEach((reference, subjectIndex) => requireEntity(reference, ["claims", index, "subjectEntities", subjectIndex]));
    if (claim.holderEntity) requireEntity(claim.holderEntity, ["claims", index, "holderEntity"]);
    requireEvent(claim.sourceEvent, ["claims", index, "sourceEvent"]);
    if (claim.learnedByEvent) requireEvent(claim.learnedByEvent, ["claims", index, "learnedByEvent"]);
    if (claim.disclosedByEvent) requireEvent(claim.disclosedByEvent, ["claims", index, "disclosedByEvent"]);
    if (claim.validUntilEvent) requireEvent(claim.validUntilEvent, ["claims", index, "validUntilEvent"]);
  });
  draft.obligations.forEach((obligation, index) => {
    requireEvent(obligation.sourceEvent, ["obligations", index, "sourceEvent"]);
    obligation.participantEntities.forEach((reference, participantIndex) => requireEntity(reference, ["obligations", index, "participantEntities", participantIndex]));
    if (obligation.kind === "pressure" && obligation.actorOrForce) requireEntity(obligation.actorOrForce, ["obligations", index, "actorOrForce"]);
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
    event.participantEntities.forEach((reference, participantIndex) => requireEntity(reference, ["events", index, "participantEntities", participantIndex]));
    if (event.locationEntity) requireEntity(event.locationEntity, ["events", index, "locationEntity"], true);
  });
  draft.eventLinks.forEach((link, index) => {
    requireEvent(link.fromEvent, ["eventLinks", index, "fromEvent"]);
    requireEvent(link.toEvent, ["eventLinks", index, "toEvent"]);
    const fromIndex = link.fromEvent.source === "draft" ? eventIndex.get(link.fromEvent.key) : undefined;
    const toIndex = link.toEvent.source === "draft" ? eventIndex.get(link.toEvent.key) : undefined;
    if (fromIndex !== undefined && toIndex !== undefined && toIndex >= fromIndex) {
      addReferenceIssue(context, ["eventLinks", index, "toEvent"], "Causal targets must appear before the explained event");
    }
  });
  draft.outcome.enablingClaims.forEach((reference, index) => requireClaim(reference, ["outcome", "enablingClaims", index]));
  draft.outcome.obstructingClaims.forEach((reference, index) => requireClaim(reference, ["outcome", "obstructingClaims", index]));
  draft.outcome.resultingEvents.forEach((reference, index) => requireEvent(reference, ["outcome", "resultingEvents", index]));
  draft.claimTransitions.forEach((transition, index) => {
    requireClaim(transition.claim, ["claimTransitions", index, "claim"]);
    requireEvent(transition.causedByEvent, ["claimTransitions", index, "causedByEvent"]);
  });
  draft.obligationTransitions.forEach((transition, index) => {
    const obligation = transition.obligation.source === "draft" ? obligationByKey.get(transition.obligation.key) : undefined;
    requireObligation(transition.obligation, ["obligationTransitions", index, "obligation"]);
    requireEvent(transition.causedByEvent, ["obligationTransitions", index, "causedByEvent"]);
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
  z.object({ kind: z.literal("put_entity"), entity: entityRecordSchema }).strict(),
  z.object({ kind: z.literal("put_claim"), claim: claimRecordSchema }).strict(),
  z.object({
    kind: z.literal("transition_claim"),
    claimId: idSchema,
    status: claimStatusSchema,
    causedByEventId: idSchema,
    validUntilEventId: idSchema.optional(),
  }).strict(),
  z.object({ kind: z.literal("put_obligation"), obligation: obligationRecordSchema }).strict(),
  z.object({
    kind: z.literal("transition_obligation"),
    obligationId: idSchema,
    status: z.enum(["open", "resolved", "discarded", "pending", "due", "occurred", "prevented", "active", "collapsed"]),
    causedByEventId: idSchema,
  }).strict(),
]);

export const acceptedTurnRecordSchema: z.ZodType<AcceptedTurnRecord> = z.object({
  id: idSchema,
  worldId: idSchema,
  branchId: idSchema,
  ordinal: z.number().int().min(1),
  playerInput: nonBlankString,
  committedAt: nonBlankString,
  acceptedOperations: z.array(acceptedOperationSchema),
}).strict();

const implicationDispositionKindSchema = z.enum([
  "ephemeral_color",
  "provisional_world_claim",
  "confirmed_world_claim",
  "character_belief",
  "disputed_claim",
  "stub_entity",
  "rejected_assertion",
]);

export const implicationDispositionDraftSchema = z.object({
  text: nonBlankString,
  disposition: implicationDispositionKindSchema,
  reason: nonBlankString,
  claim: draftReferenceSchema.optional(),
  entity: draftReferenceSchema.optional(),
  evidenceClaims: z.array(draftReferenceSchema),
}).strict();

export const implicationDispositionRecordSchema = z.object({
  text: nonBlankString,
  disposition: implicationDispositionKindSchema,
  reason: nonBlankString,
  claimId: idSchema.optional(),
  entityId: idSchema.optional(),
  evidenceClaimIds: z.array(idSchema),
}).strict();

export const contextSelectionSchema = z.object({
  strategy: z.literal("full_compact_state_m3"),
  included: z.array(z.object({
    kind: z.enum([
      "seed",
      "turn",
      "entity",
      "claim",
      "obligation",
      "event",
      "event_link",
      "outcome",
      "narration",
    ]),
    id: idSchema,
    reason: nonBlankString,
  }).strict()),
  omitted: z.tuple([]),
  estimatedInputTokens: z.number().int().min(0),
}).strict();

export const validationResultSchema = z.object({
  tier: z.enum([
    "hard_structural",
    "semantic_review",
    "quality_diagnostic",
  ]),
  code: nonBlankString,
  status: z.enum(["passed", "repaired", "warning"]),
  message: nonBlankString,
}).strict();

export const modelMetadataSchema = z.object({
  provider: nonBlankString,
  model: nonBlankString,
  latencyMs: z.number().min(0),
  inputTokens: z.number().int().min(0).optional(),
  outputTokens: z.number().int().min(0).optional(),
  responseId: nonBlankString.optional(),
}).strict().transform((metadata): ModelMetadata => {
  const parsed: ModelMetadata = {
    provider: metadata.provider,
    model: metadata.model,
    latencyMs: metadata.latencyMs,
  };
  if (metadata.inputTokens !== undefined) {
    parsed.inputTokens = metadata.inputTokens;
  }
  if (metadata.outputTokens !== undefined) {
    parsed.outputTokens = metadata.outputTokens;
  }
  if (metadata.responseId !== undefined) {
    parsed.responseId = metadata.responseId;
  }
  return parsed;
});

export const turnArtifactDraftSchema: z.ZodType<TurnArtifactDraft> = z.object({
  narration: nonBlankString,
  implicationDispositions: z.array(implicationDispositionDraftSchema),
  contextSelection: contextSelectionSchema,
  validationResults: z.array(validationResultSchema),
  modelAttempts: z.array(modelMetadataSchema),
  promptVersion: z.literal(1),
  repairCount: z.union([z.literal(0), z.literal(1)]),
  acceptedResponse: z.json(),
}).strict();

export const turnArtifactRecordSchema: z.ZodType<TurnArtifactRecord> = z.object({
  turnId: idSchema,
  narration: nonBlankString,
  implicationDispositions: z.array(implicationDispositionRecordSchema),
  contextSelection: contextSelectionSchema,
  validationResults: z.array(validationResultSchema),
  modelAttempts: z.array(modelMetadataSchema),
  promptVersion: z.literal(1),
  repairCount: z.union([z.literal(0), z.literal(1)]),
  acceptedResponse: z.json(),
}).strict();

export const committedTurnSchema: z.ZodType<CommittedTurn> = z.object({
  turn: acceptedTurnRecordSchema,
  outcome: outcomeRecordSchema,
  events: z.array(eventRecordSchema),
  eventLinks: z.array(eventLinkRecordSchema),
  entities: z.array(entityRecordSchema),
  claims: z.array(claimRecordSchema),
  obligations: z.array(obligationRecordSchema),
  artifact: turnArtifactRecordSchema.optional(),
  keyMaps: z.object({
    events: z.record(localKeySchema, idSchema),
    entities: z.record(localKeySchema, idSchema),
    claims: z.record(localKeySchema, idSchema),
    obligations: z.record(localKeySchema, idSchema),
  }).strict(),
}).strict();

export const reconstructedStateSchema: z.ZodType<ReconstructedState> = z.object({
  worldId: idSchema,
  branchId: idSchema,
  throughTurnId: idSchema.optional(),
  turns: z.array(acceptedTurnRecordSchema),
  entities: z.array(entityRecordSchema),
  claims: z.array(claimRecordSchema),
  obligations: z.array(obligationRecordSchema),
  events: z.array(eventRecordSchema),
  eventLinks: z.array(eventLinkRecordSchema),
  outcomes: z.array(outcomeRecordSchema),
}).strict();

export const branchInspectionSchema: z.ZodType<BranchInspection> = z.object({
  world: worldRecordSchema,
  lineage: z.array(branchRecordSchema),
  throughTurnId: idSchema.optional(),
  turns: z.array(acceptedTurnRecordSchema),
  transitions: z.array(z.object({
    turn: acceptedTurnRecordSchema,
    operation: acceptedOperationSchema.refine(
      (operation): operation is TransitionOperation =>
        operation.kind === "transition_claim"
        || operation.kind === "transition_obligation",
      "Inspection transitions require a transition operation",
    ),
    causedByEvent: eventRecordSchema,
  }).strict()),
  entities: z.array(entityRecordSchema),
  claims: z.array(claimRecordSchema),
  obligations: z.array(obligationRecordSchema),
  events: z.array(eventRecordSchema),
  outcomes: z.array(z.object({
    outcome: outcomeRecordSchema,
    resultingEvents: z.array(eventRecordSchema),
  }).strict()),
  eventLinks: z.array(z.object({
    type: eventLinkTypeSchema,
    explainedEvent: eventRecordSchema,
    causeEvent: eventRecordSchema,
  }).strict()),
}).strict();
