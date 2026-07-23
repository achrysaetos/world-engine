import type { WorldSeed } from "../domain/world-seed.js";
import { SqliteWorldLedger } from "../kernel/sqlite-world-ledger.js";
import type {
  CommittedTurn,
  ImplicationDispositionRecord,
  JsonValue,
  ReconstructedState,
  TurnArtifactRecord,
  ValidationResult,
} from "../kernel/types.js";
import type {
  ModelClient,
  ModelMetadata,
  ModelRequest,
  ModelResponse,
} from "../model/model-client.js";
import { buildRefereeRequest } from "./build-referee-request.js";
import { compileRefereeContext } from "./compile-referee-context.js";
import { compileRefereeProposal } from "./compile-referee-proposal.js";
import { refereeTurnProposalSchema } from "./schemas.js";
import type {
  CompiledRefereeProposal,
  RefereeTurnProposal,
  ValidationIssue,
} from "./types.js";

export type RefereeTurnErrorKind =
  | "invalid_model_response"
  | "repair_failed"
  | "stale_branch"
  | "authoritative_state_unavailable";

const errorMessages: Record<RefereeTurnErrorKind, string> = {
  invalid_model_response: "The referee model did not return a usable response.",
  repair_failed: "The referee model could not repair its response.",
  stale_branch: "The branch changed while the referee turn was resolving.",
  authoritative_state_unavailable:
    "Authoritative world state is unavailable for this turn.",
};

export class RefereeTurnError extends Error {
  readonly name = "RefereeTurnError";

  constructor(
    readonly kind: RefereeTurnErrorKind,
    readonly playerInput: string,
    readonly issues: ValidationIssue[],
  ) {
    super(errorMessages[kind]);
  }
}

export type PlayRefereeTurnInput = {
  seed: WorldSeed;
  worldId: string;
  branchId: string;
  playerInput: string;
};

export type PlayedRefereeTurn = {
  committed: CommittedTurn;
  narration: string;
  implications: ImplicationDispositionRecord[];
};

type EvaluatedAttempt = {
  proposal?: RefereeTurnProposal | undefined;
  compiled?: CompiledRefereeProposal | undefined;
  issues: ValidationIssue[];
};

const issue = (
  code: string,
  message: string,
  path: Array<string | number> = [],
): ValidationIssue => ({ code, message, path });

const zodIssues = (
  issues: Array<{
    message: string;
    path: PropertyKey[];
  }>,
): ValidationIssue[] => issues.map((zodIssue) => issue(
  "proposal_schema_invalid",
  zodIssue.message,
  zodIssue.path.map((part) =>
    typeof part === "symbol" ? String(part) : part),
));

const evaluateAttempt = (
  response: ModelResponse,
  scope: {
    worldId: string;
    branchId: string;
    expectedHeadTurnId: string | null;
    playerInput: string;
    state: ReconstructedState;
  },
): EvaluatedAttempt => {
  let decoded: unknown;
  try {
    decoded = JSON.parse(response.text);
  } catch {
    return {
      issues: [issue(
        "invalid_json",
        "Response was not valid JSON.",
      )],
    };
  }

  const parsed = refereeTurnProposalSchema.safeParse(decoded);
  if (!parsed.success) {
    return { issues: zodIssues(parsed.error.issues) };
  }

  const proposal = parsed.data;
  const compiled = compileRefereeProposal({
    proposal,
    worldId: scope.worldId,
    branchId: scope.branchId,
    expectedHeadTurnId: scope.expectedHeadTurnId,
    playerInput: scope.playerInput,
    visibleRecords: {
      entities: scope.state.entities,
      claims: scope.state.claims,
      obligations: scope.state.obligations,
      events: scope.state.events,
    },
  });
  return {
    proposal,
    compiled,
    issues: compiled.status === "accepted" ? [] : compiled.issues,
  };
};

const buildRepairRequest = (
  initialRequest: ModelRequest,
  initialResponse: ModelResponse,
  issues: ValidationIssue[],
  narrationLock?: Extract<
    CompiledRefereeProposal,
    { status: "narration_invalid" }
  >,
): ModelRequest => ({
  ...initialRequest,
  instructions: [
    initialRequest.instructions,
    "Repair the response using the supplied validation issues. Return one complete replacement response conforming to the same strict schema.",
    ...(narrationLock
      ? [
          "This is a narration-only repair. Keep interpretation, implications, mutations, and outcome byte-identical to the supplied canonical locked payload; change only narration and narrationBinding.",
        ]
      : []),
  ].join("\n\n"),
  messages: [
    ...initialRequest.messages,
    { role: "assistant", content: initialResponse.text },
    {
      role: "user",
      content: JSON.stringify({
        repair: {
          issues,
          returnCompleteResponse: true,
          ...(narrationLock
            ? { lockedPayload: narrationLock.lockedPayload }
            : {}),
        },
      }),
    },
  ],
});

const repairedIssueTiers: Record<string, ValidationResult["tier"]> = {
  narration_resolution_mismatch: "semantic_review",
  narration_events_mismatch: "semantic_review",
  implication_target_invalid: "semantic_review",
  player_character_invalid: "semantic_review",
  obstructing_claim_required: "semantic_review",
};

const repairedValidationResults = (
  issues: ValidationIssue[],
): ValidationResult[] => issues.map((validationIssue) => ({
  tier: repairedIssueTiers[validationIssue.code] ?? "hard_structural",
  code: validationIssue.code,
  status: "repaired",
  message: validationIssue.message,
}));

const asJson = (proposal: RefereeTurnProposal): JsonValue =>
  JSON.parse(JSON.stringify(proposal)) as JsonValue;

const recentArtifacts = (
  ledger: SqliteWorldLedger,
  state: ReconstructedState,
): TurnArtifactRecord[] => state.turns
  .slice(-8)
  .flatMap((turn) => {
    const artifact = ledger.getTurnArtifact(turn.id);
    return artifact ? [artifact] : [];
  });

export class RefereeTurnService {
  constructor(
    private readonly model: ModelClient,
    private readonly ledger: SqliteWorldLedger,
  ) {}

  async play(input: PlayRefereeTurnInput): Promise<PlayedRefereeTurn> {
    const playerInput = input.playerInput.trim();
    if (!playerInput) {
      throw new RefereeTurnError(
        "authoritative_state_unavailable",
        input.playerInput,
        [issue("player_input_blank", "Player input cannot be blank.")],
      );
    }

    let state: ReconstructedState;
    let expectedHeadTurnId: string | null;
    let context: ReturnType<typeof compileRefereeContext>;
    try {
      const world = this.ledger.getWorld(input.worldId);
      if (
        !world
        || world.seedId !== input.seed.id
        || world.seedVersion !== input.seed.version
      ) {
        throw new RefereeTurnError(
          "authoritative_state_unavailable",
          input.playerInput,
          [issue(
            "world_seed_mismatch",
            "The supplied seed does not match the ledger world.",
          )],
        );
      }
      const snapshotHeadTurnId = this.ledger.getBranchCommitContext({
        worldId: input.worldId,
        branchId: input.branchId,
      }).headTurnId;
      state = this.ledger.reconstruct({
        worldId: input.worldId,
        branchId: input.branchId,
      });
      context = compileRefereeContext({
        seed: input.seed,
        state,
        recentArtifacts: recentArtifacts(this.ledger, state),
      });
      expectedHeadTurnId = this.ledger.getBranchCommitContext({
        worldId: input.worldId,
        branchId: input.branchId,
      }).headTurnId;
      if (expectedHeadTurnId !== snapshotHeadTurnId) {
        throw new RefereeTurnError(
          "stale_branch",
          input.playerInput,
          [issue(
            "branch_head_changed",
            "The branch head changed while reconstructing authoritative state.",
          )],
        );
      }
    } catch (error) {
      if (error instanceof RefereeTurnError) throw error;
      throw new RefereeTurnError(
        "authoritative_state_unavailable",
        input.playerInput,
        [issue(
          "authoritative_state_unavailable",
          "The effective branch state could not be reconstructed.",
        )],
      );
    }

    const request = buildRefereeRequest(context, playerInput);
    const modelAttempts: ModelMetadata[] = [];
    let initialResponse: ModelResponse;
    try {
      initialResponse = await this.model.complete(request);
      modelAttempts.push(initialResponse.metadata);
    } catch {
      throw new RefereeTurnError(
        "invalid_model_response",
        input.playerInput,
        [issue(
          "model_call_failed",
          "The initial referee model call failed.",
        )],
      );
    }

    const scope = {
      worldId: input.worldId,
      branchId: input.branchId,
      expectedHeadTurnId,
      playerInput,
      state,
    };
    const initial = evaluateAttempt(initialResponse, scope);
    const narrationLock = initial.compiled?.status === "narration_invalid"
      ? initial.compiled
      : undefined;
    let accepted = initial.compiled?.status === "accepted"
      ? initial.compiled
      : undefined;
    let acceptedProposal = accepted ? initial.proposal : undefined;
    let repairCount: 0 | 1 = 0;

    if (!accepted) {
      repairCount = 1;
      let repairResponse: ModelResponse;
      try {
        repairResponse = await this.model.complete(buildRepairRequest(
          request,
          initialResponse,
          initial.issues,
          narrationLock,
        ));
        modelAttempts.push(repairResponse.metadata);
      } catch {
        throw new RefereeTurnError(
          "repair_failed",
          input.playerInput,
          [issue("repair_call_failed", "The repair model call failed.")],
        );
      }

      const repaired = evaluateAttempt(repairResponse, scope);
      if (
        repaired.compiled?.status !== "accepted"
        || repaired.proposal === undefined
      ) {
        throw new RefereeTurnError(
          "repair_failed",
          input.playerInput,
          repaired.issues,
        );
      }
      if (
        narrationLock
        && JSON.stringify(repaired.compiled.lockedPayload)
          !== JSON.stringify(narrationLock.lockedPayload)
      ) {
        throw new RefereeTurnError(
          "repair_failed",
          input.playerInput,
          [issue(
            "locked_payload_changed",
            "Narration repair changed protected interpretation, implications, mutations, or outcome.",
          )],
        );
      }
      accepted = repaired.compiled;
      acceptedProposal = repaired.proposal;
    }

    const artifact = {
      narration: acceptedProposal!.narration,
      implicationDispositions: accepted.implicationDispositions,
      contextSelection: context.contextSelection,
      validationResults: [
        ...(repairCount === 1
          ? repairedValidationResults(initial.issues)
          : []),
        ...accepted.validationResults,
      ],
      modelAttempts,
      promptVersion: 1 as const,
      repairCount,
      acceptedResponse: asJson(acceptedProposal!),
    };

    let committed: CommittedTurn;
    try {
      committed = this.ledger.commitAcceptedTurn(accepted.draft, artifact);
    } catch {
      let currentHeadTurnId: string | null;
      try {
        currentHeadTurnId = this.ledger.getBranchCommitContext({
          worldId: input.worldId,
          branchId: input.branchId,
        }).headTurnId;
      } catch {
        throw new RefereeTurnError(
          "authoritative_state_unavailable",
          input.playerInput,
          [issue(
            "commit_failed",
            "The accepted turn could not be committed.",
          )],
        );
      }
      if (currentHeadTurnId !== expectedHeadTurnId) {
        throw new RefereeTurnError(
          "stale_branch",
          input.playerInput,
          [issue(
            "branch_head_changed",
            "The branch head changed before commit.",
          )],
        );
      }
      throw new RefereeTurnError(
        "authoritative_state_unavailable",
        input.playerInput,
        [issue(
          "commit_failed",
          "The accepted turn could not be committed.",
        )],
      );
    }

    return {
      committed,
      narration: committed.artifact!.narration,
      implications: committed.artifact!.implicationDispositions,
    };
  }
}
