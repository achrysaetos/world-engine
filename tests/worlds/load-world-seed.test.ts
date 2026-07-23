import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("loadWorldSeed", () => {
  it("loads the authored Salt Archive seed", async () => {
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    expect(seed.id).toBe("salt-archive");
    expect(seed.immutableRules).toHaveLength(2);
    expect(seed.knownNpc.name).toBe("Mara Venn");
  });

  it("rejects a seed without an opening", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-seed-"));
    const path = join(directory, "invalid.json");
    await writeFile(path, JSON.stringify({ id: "invalid" }), "utf8");

    await expect(loadWorldSeed(path)).rejects.toThrow("opening");
  });
});
