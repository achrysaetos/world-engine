import { branchInspectionSchema } from "./schemas.js";
import type {
  BranchInspection,
  BranchRecord,
  EventRecord,
  ReconstructedState,
  TransitionOperation,
  WorldRecord,
} from "./types.js";

export type InspectBranchInput = {
  world: WorldRecord;
  lineage: BranchRecord[];
  state: ReconstructedState;
};

const isTransition = (
  operation: ReconstructedState["turns"][number]["acceptedOperations"][number],
): operation is TransitionOperation =>
  operation.kind === "transition_claim"
  || operation.kind === "transition_obligation";

export function inspectBranch(input: InspectBranchInput): BranchInspection {
  const eventsById = new Map(
    input.state.events.map((event) => [event.id, event]),
  );
  const eventPositions = new Map(
    input.state.events.map((event, index) => [event.id, index]),
  );
  const requireEvent = (eventId: string, context: string): EventRecord => {
    const event = eventsById.get(eventId);
    if (!event) {
      throw new Error(`${context} ${eventId} is not a visible event`);
    }
    return event;
  };

  const transitions = input.state.turns.flatMap((turn) =>
    turn.acceptedOperations
      .filter(isTransition)
      .map((operation) => ({
        turn,
        operation,
        causedByEvent: requireEvent(
          operation.causedByEventId,
          "Transition cause",
        ),
      })));
  const outcomes = input.state.outcomes.map((outcome) => ({
    outcome,
    resultingEvents: outcome.resultingEventIds.map((eventId) =>
      requireEvent(eventId, "Outcome result")),
  }));
  const eventLinks = input.state.eventLinks.map((link) => {
    const explainedEvent = requireEvent(
      link.fromEventId,
      "Event link explained event",
    );
    const causeEvent = requireEvent(link.toEventId, "Event link cause");
    if (
      eventPositions.get(causeEvent.id)!
      >= eventPositions.get(explainedEvent.id)!
    ) {
      throw new Error(
        `Event link cause ${causeEvent.id} must occur earlier than explained event ${explainedEvent.id}`,
      );
    }
    return {
      type: link.type,
      explainedEvent,
      causeEvent,
    };
  });

  return branchInspectionSchema.parse({
    world: input.world,
    lineage: input.lineage,
    ...(input.state.throughTurnId
      ? { throughTurnId: input.state.throughTurnId }
      : {}),
    turns: input.state.turns,
    transitions,
    entities: input.state.entities,
    claims: input.state.claims,
    obligations: input.state.obligations,
    events: input.state.events,
    outcomes,
    eventLinks,
  });
}
