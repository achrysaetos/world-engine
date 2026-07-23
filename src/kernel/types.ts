import type { ModelMetadata } from "../model/model-client.js";

export type EntityKind =
  | "character"
  | "location"
  | "object"
  | "group"
  | "concept"
  | "phenomenon";

export type EntityStatus = "stub" | "materialized" | "inactive";
export type EntityRole = "player_character";
export type ClaimScope = "world" | "belief";
export type ClaimStance = "accepts" | "rejects" | "uncertain";
export type ClaimConfidence = "hearsay" | "suspected" | "likely" | "certain";
export type ClaimStatus = "provisional" | "confirmed" | "disputed" | "invalidated";
export type Visibility = "hidden" | "player_known";
export type EventLinkType =
  | "caused_by"
  | "enabled_by"
  | "motivated_by"
  | "revealed_by"
  | "prevented_by";
export type OutcomeResolution =
  | "succeeds"
  | "succeeds_with_cost"
  | "fails"
  | "remains_unresolved";

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type Trigger =
  | { kind: "turn_reached"; turnNumber: number }
  | { kind: "world_time_reached"; timestamp: string }
  | { kind: "location_entered"; locationId: string }
  | { kind: "entities_present"; entityIds: string[] }
  | { kind: "claim_changed"; claimId: string }
  | { kind: "event_occurred"; eventId: string };

export type Condition = {
  trigger: Trigger;
  polarity: "is_true" | "is_false";
};

export type PressureStage = {
  description: string;
  signals: string[];
  consequences: string[];
};

export type WorldRecord = {
  id: string;
  seedId: string;
  seedVersion: number;
  title: string;
  createdAt: string;
};

export type CreateWorldInput = {
  seedId: string;
  seedVersion: number;
  title: string;
  rootBranchName: string;
};

export type BranchRecord = {
  id: string;
  worldId: string;
  name: string;
  parentBranchId?: string | undefined;
  forkedFromTurnId?: string | undefined;
  createdAt: string;
};

export type BranchCommitContextInput = {
  worldId: string;
  branchId: string;
};

export type BranchCommitContext = {
  headTurnId: string | null;
  nextOrdinal: number;
};

export type ForkBranchInput = {
  worldId: string;
  sourceBranchId: string;
  throughTurnId: string | null;
  name: string;
};

export type ForkBeforeTurnInput = {
  worldId: string;
  sourceBranchId: string;
  turnId: string;
  name: string;
};

export type CreatedWorld = {
  world: WorldRecord;
  rootBranch: BranchRecord;
};

export type AcceptedTurnRecord = {
  id: string;
  worldId: string;
  branchId: string;
  ordinal: number;
  playerInput: string;
  committedAt: string;
  acceptedOperations: AcceptedOperation[];
};

export type EntityRecord = {
  id: string;
  lineageId: string;
  worldId: string;
  branchId: string;
  type: EntityKind;
  role?: EntityRole | undefined;
  canonicalName?: string | undefined;
  aliases: string[];
  status: EntityStatus;
  description?: string | undefined;
  introducedByEventId: string;
  validUntilEventId?: string | undefined;
};

export type ClaimRecord = {
  id: string;
  worldId: string;
  branchId: string;
  scope: ClaimScope;
  holderId?: string | undefined;
  subjectEntityIds: string[];
  relationKey?: string | undefined;
  object?: unknown | undefined;
  text: string;
  stance: ClaimStance;
  confidence?: ClaimConfidence | undefined;
  status: ClaimStatus;
  visibility: Visibility;
  sourceEventId: string;
  learnedByEventId?: string | undefined;
  disclosedByEventId?: string | undefined;
  validUntilEventId?: string | undefined;
};

export type ObligationEnvelope = {
  id: string;
  worldId: string;
  branchId: string;
  sourceEventId: string;
  participantEntityIds: string[];
};

export type ThreadObligation = ObligationEnvelope & {
  kind: "thread";
  causalStrength: "optional";
  description: string;
  salience: "low" | "medium" | "high";
  status: "open" | "resolved" | "discarded";
};

export type ScheduledEffectObligation = ObligationEnvelope & {
  kind: "scheduled_effect";
  causalStrength: "committed";
  description: string;
  trigger: Trigger;
  preventionConditions: Condition[];
  status: "pending" | "due" | "occurred" | "prevented";
};

export type PressureObligation = ObligationEnvelope & {
  kind: "pressure";
  causalStrength: "process";
  name: string;
  actorOrForceId?: string | undefined;
  objective: string;
  stage: number;
  stages: PressureStage[];
  advancementConditions: Condition[];
  preventionConditions: Condition[];
  status: "active" | "resolved" | "collapsed";
};

export type ObligationRecord =
  | ThreadObligation
  | ScheduledEffectObligation
  | PressureObligation;

export type EventRecord = {
  id: string;
  worldId: string;
  branchId: string;
  turnId: string;
  summary: string;
  participantIds: string[];
  locationId?: string | undefined;
};

export type EventLinkRecord = {
  fromEventId: string;
  toEventId: string;
  type: EventLinkType;
};

export type OutcomeRecord = {
  id: string;
  worldId: string;
  branchId: string;
  turnId: string;
  attemptedAction: string;
  resolution: OutcomeResolution;
  enablingClaimIds: string[];
  obstructingClaimIds: string[];
  resultingEventIds: string[];
  justification: string;
};

export type EntityLineageDraft =
  | { source: "new" }
  | { source: "existing"; entityId: string };

export type DraftOnlyReference = { source: "draft"; key: string };

export type DraftReference =
  | DraftOnlyReference
  | { source: "existing"; id: string };

export type EntityReference = DraftReference;
export type ClaimReference = DraftReference;
export type EventReference = DraftReference;
export type ObligationReference = DraftReference;

export type EntityDraft = {
  key: string;
  lineage: EntityLineageDraft;
  type: EntityKind;
  role?: EntityRole | undefined;
  canonicalName?: string | undefined;
  aliases: string[];
  status: EntityStatus;
  description?: string | undefined;
  introducedByEventKey: string;
  validUntilEventKey?: string | undefined;
};

export type ClaimDraft = {
  key: string;
  scope: ClaimScope;
  holderEntity?: EntityReference | undefined;
  subjectEntities: EntityReference[];
  relationKey?: string | undefined;
  object?: JsonValue | undefined;
  text: string;
  stance: ClaimStance;
  confidence?: ClaimConfidence | undefined;
  status: ClaimStatus;
  visibility: Visibility;
  sourceEvent: EventReference;
  learnedByEvent?: EventReference | undefined;
  disclosedByEvent?: EventReference | undefined;
  validUntilEvent?: EventReference | undefined;
};

export type ObligationDraftEnvelope = {
  key: string;
  sourceEvent: EventReference;
  participantEntities: EntityReference[];
};

export type ThreadObligationDraft = ObligationDraftEnvelope & {
  kind: "thread";
  causalStrength: "optional";
  description: string;
  salience: "low" | "medium" | "high";
  status: "open" | "resolved" | "discarded";
};

export type ScheduledEffectObligationDraft = ObligationDraftEnvelope & {
  kind: "scheduled_effect";
  causalStrength: "committed";
  description: string;
  trigger: DraftTrigger;
  preventionConditions: DraftCondition[];
  status: "pending" | "due" | "occurred" | "prevented";
};

export type PressureObligationDraft = ObligationDraftEnvelope & {
  kind: "pressure";
  causalStrength: "process";
  name: string;
  actorOrForce?: EntityReference | undefined;
  objective: string;
  stage: number;
  stages: PressureStage[];
  advancementConditions: DraftCondition[];
  preventionConditions: DraftCondition[];
  status: "active" | "resolved" | "collapsed";
};

export type ObligationDraft =
  | ThreadObligationDraft
  | ScheduledEffectObligationDraft
  | PressureObligationDraft;

export type EventDraft = {
  key: string;
  summary: string;
  participantEntities: EntityReference[];
  locationEntity?: EntityReference | undefined;
};

export type EventLinkDraft = {
  fromEvent: DraftOnlyReference;
  toEvent: EventReference;
  type: EventLinkType;
};

export type OutcomeDraft = {
  attemptedAction: string;
  resolution: OutcomeResolution;
  enablingClaims: ClaimReference[];
  obstructingClaims: ClaimReference[];
  resultingEvents: DraftOnlyReference[];
  justification: string;
};

export type DraftTrigger =
  | { kind: "turn_reached"; turnNumber: number }
  | { kind: "world_time_reached"; timestamp: string }
  | { kind: "location_entered"; locationEntity: EntityReference }
  | { kind: "entities_present"; entities: EntityReference[] }
  | { kind: "claim_changed"; claim: ClaimReference }
  | { kind: "event_occurred"; event: EventReference };

export type DraftCondition = {
  trigger: DraftTrigger;
  polarity: "is_true" | "is_false";
};

export type ClaimTransitionDraft = {
  claim: ClaimReference;
  status: ClaimStatus;
  causedByEvent: EventReference;
};

export type ObligationTransitionDraft = {
  obligation: ObligationReference;
  status:
    | ThreadObligation["status"]
    | ScheduledEffectObligation["status"]
    | PressureObligation["status"];
  causedByEvent: EventReference;
};

export type AcceptedTurnDraft = {
  worldId: string;
  branchId: string;
  expectedHeadTurnId: string | null;
  playerInput: string;
  entities: EntityDraft[];
  claims: ClaimDraft[];
  obligations: ObligationDraft[];
  events: EventDraft[];
  eventLinks: EventLinkDraft[];
  outcome: OutcomeDraft;
  claimTransitions: ClaimTransitionDraft[];
  obligationTransitions: ObligationTransitionDraft[];
};

export type ImplicationDispositionKind =
  | "ephemeral_color"
  | "provisional_world_claim"
  | "confirmed_world_claim"
  | "character_belief"
  | "disputed_claim"
  | "stub_entity"
  | "rejected_assertion";

export type ImplicationDispositionDraft = {
  text: string;
  disposition: ImplicationDispositionKind;
  reason: string;
  claim?: ClaimReference | undefined;
  entity?: EntityReference | undefined;
  evidenceClaims: ClaimReference[];
};

export type ImplicationDispositionRecord = {
  text: string;
  disposition: ImplicationDispositionKind;
  reason: string;
  claimId?: string | undefined;
  entityId?: string | undefined;
  evidenceClaimIds: string[];
};

export type ContextSelection = {
  strategy: "full_compact_state_m3";
  included: Array<{
    kind:
      | "seed"
      | "turn"
      | "entity"
      | "claim"
      | "obligation"
      | "event"
      | "event_link"
      | "outcome"
      | "narration";
    id: string;
    reason: string;
  }>;
  omitted: [];
  estimatedInputTokens: number;
};

export type ValidationResult = {
  tier: "hard_structural" | "semantic_review" | "quality_diagnostic";
  code: string;
  status: "passed" | "repaired" | "warning";
  message: string;
};

export type TurnArtifactDraft = {
  narration: string;
  implicationDispositions: ImplicationDispositionDraft[];
  contextSelection: ContextSelection;
  validationResults: ValidationResult[];
  modelAttempts: ModelMetadata[];
  promptVersion: 1;
  repairCount: 0 | 1;
  acceptedResponse: JsonValue;
};

export type TurnArtifactRecord = Omit<
  TurnArtifactDraft,
  "implicationDispositions"
> & {
  turnId: string;
  implicationDispositions: ImplicationDispositionRecord[];
};

export type AcceptedOperation =
  | { kind: "put_entity"; entity: EntityRecord }
  | { kind: "put_claim"; claim: ClaimRecord }
  | {
      kind: "transition_claim";
      claimId: string;
      status: ClaimStatus;
      causedByEventId: string;
      validUntilEventId?: string | undefined;
    }
  | { kind: "put_obligation"; obligation: ObligationRecord }
  | {
      kind: "transition_obligation";
      obligationId: string;
      status: ObligationTransitionDraft["status"];
      causedByEventId: string;
    };

export type CommittedTurn = {
  turn: AcceptedTurnRecord;
  outcome: OutcomeRecord;
  events: EventRecord[];
  eventLinks: EventLinkRecord[];
  entities: EntityRecord[];
  claims: ClaimRecord[];
  obligations: ObligationRecord[];
  artifact?: TurnArtifactRecord | undefined;
  keyMaps: {
    events: Record<string, string>;
    entities: Record<string, string>;
    claims: Record<string, string>;
    obligations: Record<string, string>;
  };
};

export type ReconstructedState = {
  worldId: string;
  branchId: string;
  throughTurnId?: string | undefined;
  turns: AcceptedTurnRecord[];
  entities: EntityRecord[];
  claims: ClaimRecord[];
  obligations: ObligationRecord[];
  events: EventRecord[];
  eventLinks: EventLinkRecord[];
  outcomes: OutcomeRecord[];
};

export type TransitionOperation = Extract<
  AcceptedOperation,
  { kind: "transition_claim" } | { kind: "transition_obligation" }
>;

export type InspectedTransition = {
  turn: AcceptedTurnRecord;
  operation: TransitionOperation;
  causedByEvent: EventRecord;
};

export type InspectedEventLink = {
  type: EventLinkType;
  explainedEvent: EventRecord;
  causeEvent: EventRecord;
};

export type InspectedOutcome = {
  outcome: OutcomeRecord;
  resultingEvents: EventRecord[];
};

export type BranchInspection = {
  world: WorldRecord;
  lineage: BranchRecord[];
  throughTurnId?: string | undefined;
  turns: AcceptedTurnRecord[];
  transitions: InspectedTransition[];
  entities: EntityRecord[];
  claims: ClaimRecord[];
  obligations: ObligationRecord[];
  events: EventRecord[];
  outcomes: InspectedOutcome[];
  eventLinks: InspectedEventLink[];
};
