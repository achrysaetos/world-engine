export type EntityKind =
  | "character"
  | "location"
  | "object"
  | "group"
  | "concept"
  | "phenomenon";

export type EntityStatus = "stub" | "materialized" | "inactive";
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

export type BranchRecord = {
  id: string;
  worldId: string;
  name: string;
  parentBranchId?: string | undefined;
  forkedFromTurnId?: string | undefined;
  createdAt: string;
};

export type AcceptedTurnRecord = {
  id: string;
  worldId: string;
  branchId: string;
  turnNumber: number;
  playerInput: string;
  narration: string;
  acceptedAt: string;
};

export type EntityRecord = {
  id: string;
  lineageId: string;
  worldId: string;
  branchId: string;
  type: EntityKind;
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
  worldId: string;
  branchId: string;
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

export type EntityDraft = {
  key: string;
  lineage: EntityLineageDraft;
  type: EntityKind;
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
  holderEntityKey?: string | undefined;
  subjectEntityKeys: string[];
  relationKey?: string | undefined;
  object?: JsonValue | undefined;
  text: string;
  stance: ClaimStance;
  confidence?: ClaimConfidence | undefined;
  status: ClaimStatus;
  visibility: Visibility;
  sourceEventKey: string;
  learnedByEventKey?: string | undefined;
  disclosedByEventKey?: string | undefined;
  validUntilEventKey?: string | undefined;
};

export type ObligationDraftEnvelope = {
  key: string;
  sourceEventKey: string;
  participantEntityKeys: string[];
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
  actorOrForceKey?: string | undefined;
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
  participantEntityKeys: string[];
  locationEntityKey?: string | undefined;
};

export type EventLinkDraft = {
  fromEventKey: string;
  toEventKey: string;
  type: EventLinkType;
};

export type OutcomeDraft = {
  attemptedAction: string;
  resolution: OutcomeResolution;
  enablingClaimKeys: string[];
  obstructingClaimKeys: string[];
  resultingEventKeys: string[];
  justification: string;
};

export type DraftTrigger =
  | { kind: "turn_reached"; turnNumber: number }
  | { kind: "world_time_reached"; timestamp: string }
  | { kind: "location_entered"; locationEntityKey: string }
  | { kind: "entities_present"; entityKeys: string[] }
  | { kind: "claim_changed"; claimKey: string }
  | { kind: "event_occurred"; eventKey: string };

export type DraftCondition = {
  trigger: DraftTrigger;
  polarity: "is_true" | "is_false";
};

export type ClaimTransitionDraft = {
  claimKey: string;
  status: ClaimStatus;
  causalEventKey?: string | undefined;
};

export type ObligationTransitionDraft = {
  obligationKey: string;
  status:
    | ThreadObligation["status"]
    | ScheduledEffectObligation["status"]
    | PressureObligation["status"];
  causalEventKey?: string | undefined;
};

export type AcceptedTurnDraft = {
  worldId: string;
  branchId: string;
  playerInput: string;
  narration: string;
  entities: EntityDraft[];
  claims: ClaimDraft[];
  obligations: ObligationDraft[];
  events: EventDraft[];
  eventLinks: EventLinkDraft[];
  outcome: OutcomeDraft;
  claimTransitions: ClaimTransitionDraft[];
  obligationTransitions: ObligationTransitionDraft[];
};

export type AcceptedOperation =
  | { kind: "entity_created"; entity: EntityRecord }
  | { kind: "claim_created"; claim: ClaimRecord }
  | { kind: "obligation_created"; obligation: ObligationRecord }
  | { kind: "event_created"; event: EventRecord }
  | { kind: "event_linked"; eventLink: EventLinkRecord }
  | { kind: "claim_transitioned"; claimId: string; status: ClaimStatus; causalEventId: string }
  | {
      kind: "obligation_transitioned";
      obligationId: string;
      status: ObligationTransitionDraft["status"];
      causalEventId: string;
    };

export type CommittedTurn = {
  turn: AcceptedTurnRecord;
  operations: AcceptedOperation[];
  outcome: OutcomeRecord;
};

export type ReconstructedState = {
  world: WorldRecord;
  branch: BranchRecord;
  turn?: AcceptedTurnRecord | undefined;
  entities: EntityRecord[];
  claims: ClaimRecord[];
  obligations: ObligationRecord[];
  events: EventRecord[];
  eventLinks: EventLinkRecord[];
  outcomes: OutcomeRecord[];
};

export type BranchInspection = {
  branch: BranchRecord;
  headTurn?: AcceptedTurnRecord | undefined;
  state: ReconstructedState;
};
