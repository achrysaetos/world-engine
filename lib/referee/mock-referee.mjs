export const openingTurn = Object.freeze({
  id: "world-opening",
  speaker: "world",
  eyebrow: "Vesper Station · 11:47 p.m.",
  body:
    "Rain rattles the glass roof of Vesper Station hard enough to blur the city lights. The last train has been cancelled, and everyone but the night clerk has gone.\n\n" +
    "A cream envelope rests in your hand. Its seal is unbroken. Across the front, in ink gone soft at the edges, someone has written: “Mara Venn — before midnight.”\n\n" +
    "Behind the brass grille of the claims window, Mara Venn looks up from a ledger. The station clock clicks forward. “Can I help you?” she asks.",
});

const nextBeats = [
  {
    body:
      "The station clock clicks to 11:48. Mara closes the ledger but keeps one finger between its pages. “We lock the concourse in twelve minutes,” she says. Her eyes settle on the envelope, then return to you.",
  },
  {
    body:
      "A gust presses rain beneath the west doors. Mara reaches under the counter and switches off one of the two desk lamps. The remaining pool of light makes the name on the envelope impossible to miss.",
  },
  {
    body:
      "Somewhere beyond the locked platform gate, metal knocks once against metal. Mara turns toward the sound. When she looks back, her patience has sharpened into concern.",
  },
];

const skipBeats = [
  {
    body:
      "You let the remaining minutes pass without intervening. At midnight, Mara shutters the claims window and steps into the empty concourse with her coat over one arm. Then she sees her name on the envelope in your hand.\n\nShe stops several paces away. “Where did you get that?”",
  },
  {
    body:
      "You decline the openings the moment offers. Mara finishes closing the station, and the concourse falls dark one lamp at a time. At the west doors she pauses, waiting for you to leave before she turns the key.",
  },
];

function actionBeat(action) {
  const normalized = action.toLocaleLowerCase();

  if (normalized.includes("envelope") || normalized.includes("letter")) {
    return {
      body:
        "Under the desk lamp, the envelope shows more than it did at first glance: the paper has been folded around something narrow and rigid, and the red wax seal bears the same winged-wheel mark stamped into Mara’s ledger.\n\nMara sees you notice it. “That mark hasn’t been used here in nine years,” she says.",
    };
  }

  if (
    normalized.includes("mara") ||
    normalized.includes("clerk") ||
    normalized.includes("ask") ||
    normalized.includes("tell")
  ) {
    return {
      body:
        "Mara listens without interrupting. At the mention of the delivery, her hand leaves the ledger and disappears below the counter. She does not look frightened, exactly, but her next words are careful.\n\n“Before I answer, tell me who sent you.”",
    };
  }

  if (
    normalized.includes("door") ||
    normalized.includes("gate") ||
    normalized.includes("platform") ||
    normalized.includes("leave")
  ) {
    return {
      body:
        "The west doors are chained against the storm, but the platform gate is held by an ordinary brass lock. A damp line of footprints crosses the tiles toward it—fresh enough that their edges still shine.\n\n“Passengers aren’t allowed back there,” Mara calls from the window.",
    };
  }

  return {
    body:
      "Your movement breaks the stillness of the concourse. Mara tracks it, weighing whether to leave the shelter of the claims window. The rain grows louder overhead.\n\n“Whatever you came to do,” she says, “you have eleven minutes.”",
  };
}

export async function resolveMockTurn({ action, kind, turnNumber }) {
  if (!["action", "next", "skip"].includes(kind)) {
    throw new Error(`Unsupported referee command: ${kind}`);
  }

  const beat =
    kind === "next"
      ? nextBeats[(turnNumber - 1) % nextBeats.length]
      : kind === "skip"
        ? skipBeats[(turnNumber - 1) % skipBeats.length]
        : actionBeat(action);

  return {
    id: `world-${turnNumber}`,
    speaker: "world",
    eyebrow: `Local referee · turn ${turnNumber}`,
    body: beat.body,
  };
}
