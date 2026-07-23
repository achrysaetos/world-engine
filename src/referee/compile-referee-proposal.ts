import { acceptedTurnDraftSchema } from "../kernel/schemas.js";
import type {
  AcceptedTurnDraft,
  ClaimDraft,
  DraftReference,
  DraftTrigger,
  ImplicationDispositionDraft,
  JsonValue,
  ValidationResult,
} from "../kernel/types.js";
import { refereeTurnProposalSchema } from "./schemas.js";
import type {
  CompileRefereeProposalInput,
  CompiledRefereeProposal,
  ModelClaimDraft,
  ModelEntityDraft,
  ModelEventDraft,
  ModelObligationDraft,
  NormalizedRefereeProposal,
  RefereeTurnProposal,
  ValidationIssue,
} from "./types.js";

const issue = (
  code: string,
  message: string,
  path: Array<string | number> = [],
): ValidationIssue => ({ code, message, path });

const canonicalize = (value: unknown): JsonValue => {
  if (
    value === null
    || typeof value === "string"
    || typeof value === "boolean"
  ) {
    return value;
  }
  if (typeof value === "number") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  throw new Error("Cannot canonicalize a non-JSON value");
};

const normalizeEntity = (entity: ModelEntityDraft) => ({
  key: entity.key,
  lineage: entity.lineage,
  type: entity.type,
  ...(entity.role === null ? {} : { role: entity.role }),
  ...(entity.canonicalName === null
    ? {}
    : { canonicalName: entity.canonicalName }),
  aliases: entity.aliases,
  status: entity.status,
  ...(entity.description === null ? {} : { description: entity.description }),
  introducedByEventKey: entity.introducedByEventKey,
  ...(entity.validUntilEventKey === null
    ? {}
    : { validUntilEventKey: entity.validUntilEventKey }),
});

const normalizeClaim = (claim: ModelClaimDraft): ClaimDraft => ({
  key: claim.key,
  scope: claim.scope,
  ...(claim.holderEntity === null
    ? {}
    : { holderEntity: claim.holderEntity }),
  subjectEntities: claim.subjectEntities,
  ...(claim.relationKey === null ? {} : { relationKey: claim.relationKey }),
  ...(claim.object === null ? {} : { object: claim.object }),
  text: claim.text,
  stance: claim.stance,
  ...(claim.confidence === null ? {} : { confidence: claim.confidence }),
  status: claim.status,
  visibility: claim.visibility,
  sourceEvent: claim.sourceEvent,
  ...(claim.learnedByEvent === null
    ? {}
    : { learnedByEvent: claim.learnedByEvent }),
  ...(claim.disclosedByEvent === null
    ? {}
    : { disclosedByEvent: claim.disclosedByEvent }),
  ...(claim.validUntilEvent === null
    ? {}
    : { validUntilEvent: claim.validUntilEvent }),
});

const normalizeObligation = (
  obligation: ModelObligationDraft,
): AcceptedTurnDraft["obligations"][number] => {
  if (obligation.kind !== "pressure") return obligation;
  const {
    actorOrForce,
    ...required
  } = obligation;
  return {
    ...required,
    ...(actorOrForce === null ? {} : { actorOrForce }),
  };
};

const normalizeEvent = (event: ModelEventDraft) => ({
  key: event.key,
  summary: event.summary,
  participantEntities: event.participantEntities,
  ...(event.locationEntity === null
    ? {}
    : { locationEntity: event.locationEntity }),
});

const buildImplicationDispositions = (
  proposal: RefereeTurnProposal,
): ImplicationDispositionDraft[] => proposal.implications.map(
  (implication) => ({
    text: implication.text,
    disposition: implication.disposition,
    reason: implication.reason,
    ...(implication.claimKey === null
      ? {}
      : { claim: { source: "draft" as const, key: implication.claimKey } }),
    ...(implication.entityKey === null
      ? {}
      : { entity: { source: "draft" as const, key: implication.entityKey } }),
    evidenceClaims: implication.evidenceClaims,
  }),
);

export const normalizeRefereeProposal = (
  proposal: RefereeTurnProposal,
  serverFields: Pick<
    CompileRefereeProposalInput,
    "worldId" | "branchId" | "expectedHeadTurnId" | "playerInput"
  >,
): NormalizedRefereeProposal => ({
  draft: {
    worldId: serverFields.worldId,
    branchId: serverFields.branchId,
    expectedHeadTurnId: serverFields.expectedHeadTurnId,
    playerInput: serverFields.playerInput,
    entities: proposal.mutations.entities.map(normalizeEntity),
    claims: proposal.mutations.claims.map(normalizeClaim),
    obligations: proposal.mutations.obligations.map(normalizeObligation),
    events: proposal.mutations.events.map(normalizeEvent),
    eventLinks: proposal.mutations.eventLinks,
    outcome: proposal.outcome,
    claimTransitions: proposal.mutations.claimTransitions,
    obligationTransitions: proposal.mutations.obligationTransitions,
  },
  implicationDispositions: buildImplicationDispositions(proposal),
  lockedPayload: canonicalize({
    interpretation: proposal.interpretation,
    implications: proposal.implications,
    mutations: proposal.mutations,
    outcome: proposal.outcome,
  }),
});

const checkTriggerReferences = (
  trigger: DraftTrigger,
  checkReference: (
    reference: DraftReference,
    kind: "entity" | "claim" | "event",
    path: Array<string | number>,
  ) => void,
  path: Array<string | number>,
): void => {
  switch (trigger.kind) {
    case "location_entered":
      checkReference(
        trigger.locationEntity,
        "entity",
        [...path, "locationEntity"],
      );
      break;
    case "entities_present":
      trigger.entities.forEach((reference, index) =>
        checkReference(reference, "entity", [...path, "entities", index]));
      break;
    case "claim_changed":
      checkReference(trigger.claim, "claim", [...path, "claim"]);
      break;
    case "event_occurred":
      checkReference(trigger.event, "event", [...path, "event"]);
      break;
    default:
      break;
  }
};

const validateVisibleReferences = (
  input: CompileRefereeProposalInput,
  proposal: RefereeTurnProposal,
  draft: AcceptedTurnDraft,
): ValidationIssue[] => {
  const issues: ValidationIssue[] = [];
  const visible = {
    entity: new Set(input.visibleRecords.entities.map(({ id }) => id)),
    claim: new Set(input.visibleRecords.claims.map(({ id }) => id)),
    obligation: new Set(input.visibleRecords.obligations.map(({ id }) => id)),
    event: new Set(input.visibleRecords.events.map(({ id }) => id)),
  };
  const codes = {
    entity: "existing_entity_not_visible",
    claim: "existing_claim_not_visible",
    obligation: "existing_obligation_not_visible",
    event: "existing_event_not_visible",
  } as const;
  const checkReference = (
    reference: DraftReference,
    kind: keyof typeof visible,
    path: Array<string | number>,
  ) => {
    if (reference.source === "existing" && !visible[kind].has(reference.id)) {
      issues.push(issue(
        codes[kind],
        `Referenced ${kind} is not visible on this branch.`,
        path,
      ));
    }
  };

  proposal.interpretation.referencedEntityIds.forEach((entityId, index) => {
    if (!visible.entity.has(entityId)) {
      issues.push(issue(
        "interpreted_entity_not_visible",
        "An interpreted entity is not visible on this branch.",
        ["interpretation", "referencedEntityIds", index],
      ));
    }
  });
  checkReference(
    proposal.interpretation.playerCharacterEntity,
    "entity",
    ["interpretation", "playerCharacterEntity"],
  );

  draft.entities.forEach((entity, index) => {
    if (
      entity.lineage.source === "existing"
      && !visible.entity.has(entity.lineage.entityId)
    ) {
      issues.push(issue(
        "entity_lineage_not_visible",
        "Entity lineage source is not visible on this branch.",
        ["mutations", "entities", index, "lineage"],
      ));
    }
  });
  draft.claims.forEach((claim, index) => {
    claim.subjectEntities.forEach((reference, subjectIndex) =>
      checkReference(reference, "entity", [
        "mutations", "claims", index, "subjectEntities", subjectIndex,
      ]));
    if (claim.holderEntity) {
      checkReference(claim.holderEntity, "entity", [
        "mutations", "claims", index, "holderEntity",
      ]);
    }
    checkReference(claim.sourceEvent, "event", [
      "mutations", "claims", index, "sourceEvent",
    ]);
    for (const field of [
      "learnedByEvent",
      "disclosedByEvent",
      "validUntilEvent",
    ] as const) {
      const reference = claim[field];
      if (reference) {
        checkReference(reference, "event", [
          "mutations", "claims", index, field,
        ]);
      }
    }
  });
  draft.obligations.forEach((obligation, index) => {
    checkReference(obligation.sourceEvent, "event", [
      "mutations", "obligations", index, "sourceEvent",
    ]);
    obligation.participantEntities.forEach((reference, participantIndex) =>
      checkReference(reference, "entity", [
        "mutations", "obligations", index,
        "participantEntities", participantIndex,
      ]));
    if (obligation.kind === "pressure" && obligation.actorOrForce) {
      checkReference(obligation.actorOrForce, "entity", [
        "mutations", "obligations", index, "actorOrForce",
      ]);
    }
    if (obligation.kind === "scheduled_effect") {
      checkTriggerReferences(
        obligation.trigger,
        checkReference,
        ["mutations", "obligations", index, "trigger"],
      );
      obligation.preventionConditions.forEach((condition, conditionIndex) =>
        checkTriggerReferences(
          condition.trigger,
          checkReference,
          [
            "mutations", "obligations", index,
            "preventionConditions", conditionIndex, "trigger",
          ],
        ));
    }
    if (obligation.kind === "pressure") {
      for (const [field, conditions] of [
        ["advancementConditions", obligation.advancementConditions],
        ["preventionConditions", obligation.preventionConditions],
      ] as const) {
        conditions.forEach((condition, conditionIndex) =>
          checkTriggerReferences(
            condition.trigger,
            checkReference,
            [
              "mutations", "obligations", index,
              field, conditionIndex, "trigger",
            ],
          ));
      }
    }
  });
  draft.events.forEach((event, index) => {
    event.participantEntities.forEach((reference, participantIndex) =>
      checkReference(reference, "entity", [
        "mutations", "events", index,
        "participantEntities", participantIndex,
      ]));
    if (event.locationEntity) {
      checkReference(event.locationEntity, "entity", [
        "mutations", "events", index, "locationEntity",
      ]);
    }
  });
  draft.eventLinks.forEach((link, index) => {
    checkReference(link.toEvent, "event", [
      "mutations", "eventLinks", index, "toEvent",
    ]);
  });
  draft.outcome.enablingClaims.forEach((reference, index) =>
    checkReference(reference, "claim", ["outcome", "enablingClaims", index]));
  draft.outcome.obstructingClaims.forEach((reference, index) =>
    checkReference(
      reference,
      "claim",
      ["outcome", "obstructingClaims", index],
    ));
  draft.claimTransitions.forEach((transition, index) => {
    checkReference(transition.claim, "claim", [
      "mutations", "claimTransitions", index, "claim",
    ]);
    checkReference(transition.causedByEvent, "event", [
      "mutations", "claimTransitions", index, "causedByEvent",
    ]);
  });
  draft.obligationTransitions.forEach((transition, index) => {
    checkReference(transition.obligation, "obligation", [
      "mutations", "obligationTransitions", index, "obligation",
    ]);
    checkReference(transition.causedByEvent, "event", [
      "mutations", "obligationTransitions", index, "causedByEvent",
    ]);
  });
  const draftClaimKeys = new Set(draft.claims.map(({ key }) => key));
  proposal.implications.forEach((implication, index) => {
    implication.evidenceClaims.forEach((reference, evidenceIndex) => {
      const path = [
        "implications", index, "evidenceClaims", evidenceIndex,
      ];
      if (
        reference.source === "draft"
        && !draftClaimKeys.has(reference.key)
      ) {
        issues.push(issue(
          "implication_evidence_invalid",
          "Implication evidence does not reference a declared claim.",
          path,
        ));
      } else {
        checkReference(reference, "claim", path);
      }
    });
  });

  return issues;
};

const validatePlayerCharacter = (
  input: CompileRefereeProposalInput,
  proposal: RefereeTurnProposal,
  draft: AcceptedTurnDraft,
): ValidationIssue[] => {
  const visiblePlayers = input.visibleRecords.entities.filter(
    ({ role }) => role === "player_character",
  );
  const draftPlayers = draft.entities.filter(
    ({ role }) => role === "player_character",
  );
  const reference = proposal.interpretation.playerCharacterEntity;
  if (visiblePlayers.length === 0) {
    if (
      draftPlayers.length !== 1
      || reference.source !== "draft"
      || reference.key !== draftPlayers[0]?.key
    ) {
      return [issue(
        "player_character_invalid",
        "The first turn must identify its sole draft player character.",
        ["interpretation", "playerCharacterEntity"],
      )];
    }
    return [];
  }
  if (
    visiblePlayers.length !== 1
    || reference.source !== "existing"
    || reference.id !== visiblePlayers[0]?.id
  ) {
    return [issue(
      "player_character_invalid",
      "The proposal must identify the sole visible player character.",
      ["interpretation", "playerCharacterEntity"],
    )];
  }

  const playerLineage = visiblePlayers[0].lineageId;
  const visibleById = new Map(
    input.visibleRecords.entities.map((entity) => [entity.id, entity]),
  );
  if (draftPlayers.some((entity) =>
    entity.lineage.source === "new"
    || visibleById.get(entity.lineage.entityId)?.lineageId !== playerLineage
  )) {
    return [issue(
      "player_character_invalid",
      "A different player-character lineage is already visible.",
      ["mutations", "entities"],
    )];
  }
  return [];
};

const validateDispositionTargets = (
  proposal: RefereeTurnProposal,
  draft: AcceptedTurnDraft,
): ValidationIssue[] => {
  const claims = new Map(draft.claims.map((claim) => [claim.key, claim]));
  const entities = new Map(draft.entities.map((entity) => [entity.key, entity]));
  const issues: ValidationIssue[] = [];
  proposal.implications.forEach((implication, index) => {
    const claim = implication.claimKey === null
      ? undefined
      : claims.get(implication.claimKey);
    const entity = implication.entityKey === null
      ? undefined
      : entities.get(implication.entityKey);
    let valid = false;
    switch (implication.disposition) {
      case "ephemeral_color":
      case "rejected_assertion":
        valid = implication.claimKey === null && implication.entityKey === null;
        break;
      case "provisional_world_claim":
        valid = claim?.scope === "world"
          && claim.status === "provisional"
          && implication.entityKey === null;
        break;
      case "confirmed_world_claim":
        valid = claim?.scope === "world"
          && claim.status === "confirmed"
          && implication.entityKey === null;
        break;
      case "character_belief":
        valid = claim?.scope === "belief"
          && claim.holderEntity !== undefined
          && implication.entityKey === null;
        break;
      case "disputed_claim":
        valid = claim?.status === "disputed"
          && implication.entityKey === null;
        break;
      case "stub_entity":
        valid = entity?.status === "stub" && implication.claimKey === null;
        break;
    }
    if (!valid) {
      issues.push(issue(
        "implication_target_invalid",
        `Disposition ${implication.disposition} has an invalid persisted target.`,
        ["implications", index],
      ));
    }
  });
  return issues;
};

const canonicalString = (value: unknown): string =>
  value === undefined ? "{\"$undefined\":true}" : JSON.stringify(
    canonicalize(value),
  );

const resolvedSubjects = (
  claim: ClaimDraft,
  draft: AcceptedTurnDraft,
): string[] => {
  const entities = new Map(draft.entities.map((entity) => [entity.key, entity]));
  return claim.subjectEntities.map((reference) => {
    if (reference.source === "existing") return reference.id;
    const entity = entities.get(reference.key);
    return entity?.lineage.source === "existing"
      ? entity.lineage.entityId
      : `draft:${reference.key}`;
  }).sort();
};

const validateConfirmedClaimCompatibility = (
  input: CompileRefereeProposalInput,
  draft: AcceptedTurnDraft,
): ValidationIssue[] => {
  const finalTransitions = new Map<string, {
    status: ClaimDraft["status"];
    index: number;
  }>();
  draft.claimTransitions.forEach((transition, index) => {
    const key = transition.claim.source === "existing"
      ? `existing:${transition.claim.id}`
      : `draft:${transition.claim.key}`;
    finalTransitions.set(key, { status: transition.status, index });
  });
  const structuredClaim = (
    identity: string,
    subjectEntityIds: string[],
    relationKey: string | undefined,
    object: unknown,
    path: Array<string | number>,
  ) => ({
    identity,
    subjectEntityIds,
    relationKey,
    object,
    path,
  });
  const unchangedConfirmed = input.visibleRecords.claims
    .filter((claim) =>
      claim.scope === "world"
      && claim.status === "confirmed"
      && (finalTransitions.get(`existing:${claim.id}`)?.status ?? claim.status)
        === "confirmed")
    .map((claim) => structuredClaim(
      `existing:${claim.id}`,
      claim.subjectEntityIds,
      claim.relationKey,
      claim.object,
      [],
    ));
  const newlyConfirmed = [
    ...input.visibleRecords.claims
      .filter((claim) =>
        claim.scope === "world"
        && claim.status !== "confirmed"
        && finalTransitions.get(`existing:${claim.id}`)?.status === "confirmed")
      .map((claim) => structuredClaim(
        `existing:${claim.id}`,
        claim.subjectEntityIds,
        claim.relationKey,
        claim.object,
        [
          "mutations",
          "claimTransitions",
          finalTransitions.get(`existing:${claim.id}`)!.index,
        ],
      )),
    ...draft.claims.flatMap((claim, index) =>
      claim.scope === "world"
        && (finalTransitions.get(`draft:${claim.key}`)?.status ?? claim.status)
          === "confirmed"
        ? [structuredClaim(
            `draft:${claim.key}`,
            resolvedSubjects(claim, draft),
            claim.relationKey,
            claim.object,
            ["mutations", "claims", index],
          )]
        : []),
  ];
  const issues: ValidationIssue[] = [];
  for (const claim of newlyConfirmed) {
    const conflict = unchangedConfirmed.find((confirmedClaim) =>
      confirmedClaim.identity !== claim.identity
      && canonicalString([...confirmedClaim.subjectEntityIds].sort())
        === canonicalString([...claim.subjectEntityIds].sort())
      && confirmedClaim.relationKey === claim.relationKey
      && canonicalString(confirmedClaim.object) !== canonicalString(claim.object)
    );
    if (conflict) {
      issues.push(issue(
        "confirmed_claim_conflict",
        "A confirmed claim conflicts with visible structured canon.",
        claim.path,
      ));
    }
    unchangedConfirmed.push(claim);
  }
  return issues;
};

const operationCount = (draft: AcceptedTurnDraft): number =>
  draft.entities.length
  + draft.claims.length
  + draft.obligations.length
  + draft.events.length
  + draft.eventLinks.length
  + draft.claimTransitions.length
  + draft.obligationTransitions.length;

const passed = (
  tier: ValidationResult["tier"],
  code: string,
  message: string,
): ValidationResult => ({
  tier,
  code,
  status: "passed",
  message,
});

export function compileRefereeProposal(
  input: CompileRefereeProposalInput,
): CompiledRefereeProposal {
  const proposalResult = refereeTurnProposalSchema.safeParse(input.proposal);
  if (!proposalResult.success) {
    return {
      status: "invalid",
      issues: proposalResult.error.issues.map((zodIssue) => issue(
        "proposal_schema_invalid",
        zodIssue.message,
        zodIssue.path.map((part) =>
          typeof part === "symbol" ? String(part) : part),
      )),
    };
  }

  const proposal = proposalResult.data;
  const normalized = normalizeRefereeProposal(proposal, input);
  const draftResult = acceptedTurnDraftSchema.safeParse(normalized.draft);
  if (!draftResult.success) {
    return {
      status: "invalid",
      issues: draftResult.error.issues.map((zodIssue) => issue(
        "kernel_draft_invalid",
        zodIssue.message,
        zodIssue.path.map((part) =>
          typeof part === "symbol" ? String(part) : part),
      )),
    };
  }
  const draft = draftResult.data;

  const nonNarrationIssues = [
    ...validateVisibleReferences(input, proposal, draft),
    ...validatePlayerCharacter(input, proposal, draft),
    ...validateDispositionTargets(proposal, draft),
    ...validateConfirmedClaimCompatibility(input, draft),
  ];
  if (
    (draft.outcome.resolution === "fails"
      || draft.outcome.resolution === "succeeds_with_cost")
    && draft.outcome.obstructingClaims.length === 0
  ) {
    nonNarrationIssues.push(issue(
      "obstructing_claim_required",
      "Failure or cost requires at least one obstructing claim.",
      ["outcome", "obstructingClaims"],
    ));
  }
  const count = operationCount(draft);
  if (count > 64) {
    nonNarrationIssues.push(issue(
      "pathological_output",
      "Proposal exceeds the hard limit of 64 mutations and links.",
      ["mutations"],
    ));
  }
  if (nonNarrationIssues.length > 0) {
    return { status: "invalid", issues: nonNarrationIssues };
  }

  const validationResults: ValidationResult[] = [
    passed(
      "hard_structural",
      "accepted_turn_valid",
      "The proposal satisfies the accepted-turn kernel contract.",
    ),
    passed(
      "hard_structural",
      "visible_references_valid",
      "All existing references are visible on the target branch.",
    ),
    passed(
      "semantic_review",
      "implication_dispositions_valid",
      "Every implication disposition has the required target.",
    ),
    passed(
      "semantic_review",
      "player_character_valid",
      "The proposal identifies the branch player character.",
    ),
    passed(
      "semantic_review",
      "confirmed_claims_compatible",
      "New confirmed claims do not conflict with visible structured canon.",
    ),
    passed(
      "semantic_review",
      "outcome_evidence_valid",
      "The outcome cites required evidence.",
    ),
  ];
  if (count > 12) {
    validationResults.push({
      tier: "quality_diagnostic",
      code: "output_soft_budget_exceeded",
      status: "warning",
      message: "Proposal exceeds the normal soft budget of 12 mutations and links.",
    });
  }

  const narrationIssues: ValidationIssue[] = [];
  if (proposal.narrationBinding.resolution !== draft.outcome.resolution) {
    narrationIssues.push(issue(
      "narration_resolution_mismatch",
      "Narration binding resolution does not match the accepted outcome.",
      ["narrationBinding", "resolution"],
    ));
  }
  const boundEvents = [...new Set(
    proposal.narrationBinding.resultingEventKeys,
  )].sort();
  const outcomeEvents = [...new Set(
    draft.outcome.resultingEvents.map(({ key }) => key),
  )].sort();
  if (canonicalString(boundEvents) !== canonicalString(outcomeEvents)) {
    narrationIssues.push(issue(
      "narration_events_mismatch",
      "Narration binding events do not match the accepted outcome.",
      ["narrationBinding", "resultingEventKeys"],
    ));
  }
  if (narrationIssues.length > 0) {
    return {
      status: "narration_invalid",
      draft,
      implicationDispositions: normalized.implicationDispositions,
      validationResults,
      lockedPayload: normalized.lockedPayload,
      issues: narrationIssues,
    };
  }

  validationResults.push(passed(
    "hard_structural",
    "narration_binding_valid",
    "Narration binding matches the accepted outcome.",
  ));
  return {
    status: "accepted",
    draft,
    implicationDispositions: normalized.implicationDispositions,
    validationResults,
    lockedPayload: normalized.lockedPayload,
  };
}
