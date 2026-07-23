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

  it("persists optional player model metadata with the referee outcome", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Mara nods."]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    const playerModel = {
      provider: "test-player",
      model: "adaptive-player",
      latencyMs: 17,
      inputTokens: 23,
      outputTokens: 8,
      responseId: "player-response-1",
    };

    const updated = await service.play(
      started.id,
      seed,
      "I greet Mara.",
      playerModel,
    );

    expect(updated.turns[0]?.playerModel).toEqual(playerModel);
    expect((await store.load(started.id)).turns[0]?.playerModel).toEqual(
      playerModel,
    );
  });

  it("allows human turns to omit player model metadata", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Mara nods."]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);

    const updated = await service.play(started.id, seed, "I greet Mara.");

    expect(updated.turns[0]).not.toHaveProperty("playerModel");
    expect((await store.load(started.id)).turns[0]).not.toHaveProperty(
      "playerModel",
    );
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

  it("does not append to a completed run or consume its scripted response", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const client = new ScriptedModelClient(["Unused response."]);
    const service = new BaselineService(client, store, () => "run-fixed");
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    const completed = await service.complete(started.id);

    await expect(service.play(started.id, seed, "I greet Mara.")).rejects.toThrow(
      "Run run-fixed is completed and cannot be resumed",
    );
    expect(await store.load(started.id)).toEqual(completed);
    await expect(
      client.complete({ instructions: "", messages: [] }),
    ).resolves.toMatchObject({ text: "Unused response." });
  });

  it("rejects a matching seed id with a different version before generation", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient(["Still available."]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    await store.save({ ...started, worldSeedVersion: 2 });

    await expect(
      service.play(started.id, seed, "I greet Mara."),
    ).rejects.toThrow("Run run-fixed uses salt-archive version 2, not version 1");
    expect(await store.load(started.id)).toMatchObject({
      worldSeedVersion: 2,
      turns: [],
    });

    await store.save(started);
    await expect(service.play(started.id, seed, "I greet Mara.")).resolves.toMatchObject({
      turns: [{ narration: "Still available." }],
    });
  });

  it("resumes only compatible active runs", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const service = new BaselineService(
      new ScriptedModelClient([]),
      store,
      () => "run-fixed",
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    await store.save({ ...started, worldSeedVersion: 2 });

    await expect(service.resume(started.id, seed)).rejects.toThrow(
      "Run run-fixed uses salt-archive version 2, not version 1",
    );
    await store.save(started);
    await expect(service.resume(started.id, seed)).resolves.toEqual(started);

    await service.complete(started.id);

    await expect(service.resume(started.id, seed)).rejects.toThrow(
      "Run run-fixed is completed and cannot be resumed",
    );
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

  it("does not complete an already completed run or change its stored timestamp", async () => {
    const directory = await mkdtemp(join(tmpdir(), "baseline-service-"));
    const store = new FileRunStore(directory);
    const timestamps = [
      new Date("2026-07-23T01:00:00.000Z"),
      new Date("2026-07-23T01:01:00.000Z"),
      new Date("2026-07-23T01:02:00.000Z"),
    ];
    const service = new BaselineService(
      new ScriptedModelClient([]),
      store,
      () => "run-fixed",
      () => timestamps.shift() ?? new Date("2026-07-23T01:03:00.000Z"),
    );
    const seed = await loadWorldSeed("src/worlds/salt-archive.json");
    const started = await service.start(seed);
    const completed = await service.complete(started.id);

    await expect(service.complete(started.id)).rejects.toThrow(
      "Run run-fixed is completed and cannot be completed",
    );
    expect(await store.load(started.id)).toEqual(completed);
  });
});
