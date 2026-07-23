import type {
  AcceptedTurnDraft,
  ClaimConfidence,
  ClaimDraft,
  ClaimRecord,
  ClaimReference,
  ClaimStance,
  ClaimStatus,
  DraftCondition,
  DraftReference,
  DraftTrigger,
  EntityDraft,
  EntityKind,
  EntityRecord,
  EntityRole,
  EntityStatus,
  EventLinkDraft,
  EventRecord,
  ImplicationDispositionDraft,
  ImplicationDispositionKind,
  JsonValue,
  ObligationRecord,
  ObligationTransitionDraft,
  OutcomeDraft,
  OutcomeResolution,
  PressureStage,
  ValidationResult,
  Visibility,
  ClaimTransitionDraft,
} from "../kernel/types.js";

export type ModelEntityDraft = {
  key: string;
  lineage: EntityDraft["lineage"];
  type: EntityKind;
  role: EntityRole | null;
  canonicalName: string | null;
  aliases: string[];
  status: EntityStatus;
  description: string | null;
  introducedByEventKey: string;
  validUntilEventKey: string | null;
};

export type ModelClaimObject =
  | string
  | number
  | boolean
  | null
  | Array<string | number | boolean | null>;

export type ModelClaimDraft = {
  key: string;
  scope: ClaimDraft["scope"];
  holderEntity: DraftReference | null;
  subjectEntities: DraftReference[];
  relationKey: string | null;
  object: ModelClaimObject;
  text: string;
  stance: ClaimStance;
  confidence: ClaimConfidence | null;
  status: ClaimStatus;
  visibility: Visibility;
  sourceEvent: DraftReference;
  learnedByEvent: DraftReference | null;
  disclosedByEvent: DraftReference | null;
  validUntilEvent: DraftReference | null;
};

export type ModelThreadObligationDraft = {
  key: string;
  kind: "thread";
  causalStrength: "optional";
  description: string;
  salience: "low" | "medium" | "high";
  status: "open" | "resolved" | "discarded";
  sourceEvent: DraftReference;
  participantEntities: DraftReference[];
};

export type ModelScheduledEffectObligationDraft = {
  key: string;
  kind: "scheduled_effect";
  causalStrength: "committed";
  description: string;
  trigger: DraftTrigger;
  preventionConditions: DraftCondition[];
  status: "pending" | "due" | "occurred" | "prevented";
  sourceEvent: DraftReference;
  participantEntities: DraftReference[];
};

export type ModelPressureObligationDraft = {
  key: string;
  kind: "pressure";
  causalStrength: "process";
  name: string;
  actorOrForce: DraftReference | null;
  objective: string;
  stage: number;
  stages: PressureStage[];
  advancementConditions: DraftCondition[];
  preventionConditions: DraftCondition[];
  status: "active" | "resolved" | "collapsed";
  sourceEvent: DraftReference;
  participantEntities: DraftReference[];
};

export type ModelObligationDraft =
  | ModelThreadObligationDraft
  | ModelScheduledEffectObligationDraft
  | ModelPressureObligationDraft;

export type ModelEventDraft = {
  key: string;
  summary: string;
  participantEntities: DraftReference[];
  locationEntity: DraftReference | null;
};

export type RefereeTurnProposal = {
  interpretation: {
    attemptedAction: string;
    explicitAssertions: string[];
    impliedLocalFacts: string[];
    characterMemoryClaims: string[];
    referencedEntityIds: string[];
    playerCharacterEntity: DraftReference;
    materialAmbiguity: string | null;
    requestedScope: "self" | "scene" | "local";
  };
  implications: Array<{
    text: string;
    disposition: ImplicationDispositionKind;
    reason: string;
    claimKey: string | null;
    entityKey: string | null;
    evidenceClaims: ClaimReference[];
  }>;
  mutations: {
    entities: ModelEntityDraft[];
    claims: ModelClaimDraft[];
    obligations: ModelObligationDraft[];
    events: ModelEventDraft[];
    eventLinks: EventLinkDraft[];
    claimTransitions: ClaimTransitionDraft[];
    obligationTransitions: ObligationTransitionDraft[];
  };
  outcome: OutcomeDraft;
  narrationBinding: {
    resolution: OutcomeResolution;
    resultingEventKeys: string[];
  };
  narration: string;
};

export type ValidationIssue = {
  code: string;
  message: string;
  path: Array<string | number>;
};

export type CompileRefereeProposalInput = {
  proposal: RefereeTurnProposal;
  worldId: string;
  branchId: string;
  expectedHeadTurnId: string | null;
  playerInput: string;
  visibleRecords: {
    entities: EntityRecord[];
    claims: ClaimRecord[];
    obligations: ObligationRecord[];
    events: EventRecord[];
  };
};

export type CompiledRefereeProposal = {
  status: "accepted";
  draft: AcceptedTurnDraft;
  implicationDispositions: ImplicationDispositionDraft[];
  validationResults: ValidationResult[];
  lockedPayload: JsonValue;
} | {
  status: "narration_invalid";
  draft: AcceptedTurnDraft;
  implicationDispositions: ImplicationDispositionDraft[];
  validationResults: ValidationResult[];
  lockedPayload: JsonValue;
  issues: ValidationIssue[];
} | {
  status: "invalid";
  issues: ValidationIssue[];
};

export type NormalizedRefereeProposal = {
  draft: AcceptedTurnDraft;
  implicationDispositions: ImplicationDispositionDraft[];
  lockedPayload: JsonValue;
};
