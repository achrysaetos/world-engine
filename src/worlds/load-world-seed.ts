import { readFile } from "node:fs/promises";
import { WorldSeedSchema, type WorldSeed } from "../domain/world-seed.js";

export async function loadWorldSeed(path: string): Promise<WorldSeed> {
  const source = await readFile(path, "utf8");
  return WorldSeedSchema.parse(JSON.parse(source));
}
