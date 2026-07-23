import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { JsonSchemaResponseFormat } from "../model/model-client.js";
import type { RefereeTurnProposal } from "./types.js";

const nonBlankString = z.string().trim().min(1);
const localKey = nonBlankString;
const id = nonBlankString;

const draftOnlyReferenceSchema = z.object({
  source: z.literal("draft"),
  key: localKey,
}).strict();

const draftReferenceSchema = z.discriminatedUnion("source", [
  draftOnlyReferenceSchema,
  z.object({
    source: z.literal("existing"),
    id,
  }).strict(),
]);

const entityLineageSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("new") }).strict(),
  z.object({
    source: z.literal("existing"),
    entityId: id,
  }).strict(),
]);

const triggerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("turn_reached"),
    turnNumber: z.number().int().min(1),
  }).strict(),
  z.object({
    kind: z.literal("world_time_reached"),
    timestamp: nonBlankString,
  }).strict(),
  z.object({
    kind: z.literal("location_entered"),
    locationEntity: draftReferenceSchema,
  }).strict(),
  z.object({
    kind: z.literal("entities_present"),
    entities: z.array(draftReferenceSchema),
  }).strict(),
  z.object({
    kind: z.literal("claim_changed"),
    claim: draftReferenceSchema,
  }).strict(),
  z.object({
    kind: z.literal("event_occurred"),
    event: draftReferenceSchema,
  }).strict(),
]);

const conditionSchema = z.object({
  trigger: triggerSchema,
  polarity: z.enum(["is_true", "is_false"]),
}).strict();

const pressureStageSchema = z.object({
  description: nonBlankString,
  signals: z.array(nonBlankString),
  consequences: z.array(nonBlankString),
}).strict();

const modelEntityDraftSchema = z.object({
  key: localKey,
  lineage: entityLineageSchema,
  type: z.enum([
    "character",
    "location",
    "object",
    "group",
    "concept",
    "phenomenon",
  ]),
  role: z.literal("player_character").nullable(),
  canonicalName: nonBlankString.nullable(),
  aliases: z.array(nonBlankString),
  status: z.enum(["stub", "materialized", "inactive"]),
  description: nonBlankString.nullable(),
  introducedByEventKey: localKey,
  validUntilEventKey: localKey.nullable(),
}).strict();

const jsonScalarSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const modelClaimDraftSchema = z.object({
  key: localKey,
  scope: z.enum(["world", "belief"]),
  holderEntity: draftReferenceSchema.nullable(),
  subjectEntities: z.array(draftReferenceSchema),
  relationKey: nonBlankString.nullable(),
  object: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(jsonScalarSchema),
  ]).nullable(),
  text: nonBlankString,
  stance: z.enum(["accepts", "rejects", "uncertain"]),
  confidence: z.enum([
    "hearsay",
    "suspected",
    "likely",
    "certain",
  ]).nullable(),
  status: z.enum(["provisional", "confirmed", "disputed", "invalidated"]),
  visibility: z.enum(["hidden", "player_known"]),
  sourceEvent: draftReferenceSchema,
  learnedByEvent: draftReferenceSchema.nullable(),
  disclosedByEvent: draftReferenceSchema.nullable(),
  validUntilEvent: draftReferenceSchema.nullable(),
}).strict();

const obligationEnvelope = {
  key: localKey,
  sourceEvent: draftReferenceSchema,
  participantEntities: z.array(draftReferenceSchema),
};

const modelObligationDraftSchema = z.discriminatedUnion("kind", [
  z.object({
    ...obligationEnvelope,
    kind: z.literal("thread"),
    causalStrength: z.literal("optional"),
    description: nonBlankString,
    salience: z.enum(["low", "medium", "high"]),
    status: z.enum(["open", "resolved", "discarded"]),
  }).strict(),
  z.object({
    ...obligationEnvelope,
    kind: z.literal("scheduled_effect"),
    causalStrength: z.literal("committed"),
    description: nonBlankString,
    trigger: triggerSchema,
    preventionConditions: z.array(conditionSchema),
    status: z.enum(["pending", "due", "occurred", "prevented"]),
  }).strict(),
  z.object({
    ...obligationEnvelope,
    kind: z.literal("pressure"),
    causalStrength: z.literal("process"),
    name: nonBlankString,
    actorOrForce: draftReferenceSchema.nullable(),
    objective: nonBlankString,
    stage: z.number().int().min(0),
    stages: z.array(pressureStageSchema).min(1),
    advancementConditions: z.array(conditionSchema),
    preventionConditions: z.array(conditionSchema),
    status: z.enum(["active", "resolved", "collapsed"]),
  }).strict(),
]);

const modelEventDraftSchema = z.object({
  key: localKey,
  summary: nonBlankString,
  participantEntities: z.array(draftReferenceSchema),
  locationEntity: draftReferenceSchema.nullable(),
}).strict();

const eventLinkDraftSchema = z.object({
  fromEvent: draftOnlyReferenceSchema,
  toEvent: draftReferenceSchema,
  type: z.enum([
    "caused_by",
    "enabled_by",
    "motivated_by",
    "revealed_by",
    "prevented_by",
  ]),
}).strict();

const claimTransitionDraftSchema = z.object({
  claim: draftReferenceSchema,
  status: z.enum(["provisional", "confirmed", "disputed", "invalidated"]),
  causedByEvent: draftReferenceSchema,
}).strict();

const obligationTransitionDraftSchema = z.object({
  obligation: draftReferenceSchema,
  status: z.enum([
    "open",
    "resolved",
    "discarded",
    "pending",
    "due",
    "occurred",
    "prevented",
    "active",
    "collapsed",
  ]),
  causedByEvent: draftReferenceSchema,
}).strict();

const outcomeResolutionSchema = z.enum([
  "succeeds",
  "succeeds_with_cost",
  "fails",
  "remains_unresolved",
]);

const outcomeDraftSchema = z.object({
  attemptedAction: nonBlankString,
  resolution: outcomeResolutionSchema,
  enablingClaims: z.array(draftReferenceSchema),
  obstructingClaims: z.array(draftReferenceSchema),
  resultingEvents: z.array(draftOnlyReferenceSchema),
  justification: nonBlankString,
}).strict();

const implicationSchema = z.object({
  text: nonBlankString,
  disposition: z.enum([
    "ephemeral_color",
    "provisional_world_claim",
    "confirmed_world_claim",
    "character_belief",
    "disputed_claim",
    "stub_entity",
    "rejected_assertion",
  ]),
  reason: nonBlankString,
  claimKey: localKey.nullable(),
  entityKey: localKey.nullable(),
  evidenceClaims: z.array(draftReferenceSchema),
}).strict();

export const refereeTurnProposalSchema: z.ZodType<RefereeTurnProposal> = z
  .object({
    interpretation: z.object({
      attemptedAction: nonBlankString,
      explicitAssertions: z.array(nonBlankString),
      impliedLocalFacts: z.array(nonBlankString),
      characterMemoryClaims: z.array(nonBlankString),
      referencedEntityIds: z.array(id),
      playerCharacterEntity: draftReferenceSchema,
      materialAmbiguity: nonBlankString.nullable(),
      requestedScope: z.enum(["self", "scene", "local"]),
    }).strict(),
    implications: z.array(implicationSchema),
    mutations: z.object({
      entities: z.array(modelEntityDraftSchema),
      claims: z.array(modelClaimDraftSchema),
      obligations: z.array(modelObligationDraftSchema),
      events: z.array(modelEventDraftSchema),
      eventLinks: z.array(eventLinkDraftSchema),
      claimTransitions: z.array(claimTransitionDraftSchema),
      obligationTransitions: z.array(obligationTransitionDraftSchema),
    }).strict(),
    outcome: outcomeDraftSchema,
    narrationBinding: z.object({
      resolution: outcomeResolutionSchema,
      resultingEventKeys: z.array(localKey),
    }).strict(),
    narration: nonBlankString,
  })
  .strict()
  .superRefine((proposal, context) => {
    const claimKeys = new Set<string>();
    const entityKeys = new Set<string>();
    proposal.implications.forEach((implication, index) => {
      if (implication.claimKey) {
        if (claimKeys.has(implication.claimKey)) {
          context.addIssue({
            code: "custom",
            path: ["implications", index, "claimKey"],
            message: "Duplicate implication claim target",
          });
        }
        claimKeys.add(implication.claimKey);
      }
      if (implication.entityKey) {
        if (entityKeys.has(implication.entityKey)) {
          context.addIssue({
            code: "custom",
            path: ["implications", index, "entityKey"],
            message: "Duplicate implication entity target",
          });
        }
        entityKeys.add(implication.entityKey);
      }
    });
  });

const generatedResponseFormat = zodTextFormat(
  refereeTurnProposalSchema,
  "referee_turn",
);

export const refereeTurnResponseFormat: JsonSchemaResponseFormat = {
  type: "json_schema",
  name: generatedResponseFormat.name,
  schema: generatedResponseFormat.schema as Record<string, unknown>,
  strict: true,
};
