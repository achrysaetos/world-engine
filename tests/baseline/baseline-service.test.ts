import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BaselineService } from "../../src/baseline/baseline-service.js";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import { ScriptedModelClient } from "../../src/model/scripted-model-client.js";
import { loadWorldSeed } from "../../src/worlds/load-world-seed.js";

describe("BaselineService", () => {
  it("starts a run and appends sequential turns", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Mara nods."]),
      store,
      () => "run-fixed",
      () => new Date("2026-07-23T01:00:00.000Z"),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");

    const started = await service.start(seed);
    const updated = await service.play(started.id, seed, "I greet Mara.");

    expect(started).toMatchObject({
      promptVersion: "baseline-v1",
      worldSeedId: seed.id,
      worldSeedVersion: seed.version,
    });
    expect(updated.turns).toHaveLength(1);
    expect(updated.turns[0]).toMatchObject({
      index: 1,
      narration: "Mara nods.",
      model: {
        provider: "scripted",
        model: "scripted-model",
      },
    });
    expect((await store.load("run-fixed")).turns).toEqual(updated.turns);
  });

  it("rejects a seed other than the run seed", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Unused response."]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);

    await expect(
      service.play(started.id, { ...seed, id: "other-world" }, "I greet Mara."),
    ).rejects.toThrow("Run run-fixed uses salt-archive, not other-world");
  });

  it("does not persist a turn when generation fails", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient([]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);

    await expect(service.play(started.id, seed, "I greet Mara.")).rejects.toThrow(
      "No scripted model response remains",
    );
    expect(await store.load(started.id)).toEqual(started);
  });

  it("does not complete an evaluation before its horizon", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Mara nods."]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed, {
      objective: "Investigate Vault Nine.",
      horizon: 2,
    });

    await expect(service.complete(started.id)).rejects.toThrow(
      "Run run-fixed has 0 of 2 evaluation turns",
    );
    expect((await store.load(started.id)).status).toBe("active");
  });
});
