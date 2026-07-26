import { resolveMockTurn } from "./mock-referee.mjs";

// Provider boundary: replace this adapter when a real server-side model
// transport exists. The play screen depends only on this small contract.
export const referee = Object.freeze({
  mode: "mock",
  label: "Local demo",
  resolveTurn: resolveMockTurn,
});
