import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileRunStore } from "../../src/baseline/file-run-store.js";
import type { BaselineRun } from "../../src/baseline/types.js";

const run: BaselineRun = {
  schemaVersion: 1,
  id: "run-1",
  engine: "baseline",
  promptVersion: "baseline-v1",
  worldSeedId: "salt-archive",
  worldSeedVersion: 1,
  worldTitle: "The Salt Archive",
  opening: "Opening",
  createdAt: "2026-07-23T00:00:00.000Z",
  updatedAt: "2026-07-23T00:00:00.000Z",
  status: "active",
  turns: [],
};

describe("FileRunStore", () => {
  it("creates, loads, and replaces a run without leftover temp files", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await store.create(run);
    const loaded = await store.load("run-1");
    await store.save({ ...loaded, status: "completed" });

    expect((await store.load("run-1")).status).toBe("completed");
    expect(await readdir(directory)).toEqual(["run-1.json"]);
  });

  it("rejects unsafe run identifiers", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await expect(store.load("../secret")).rejects.toThrow("Invalid run id");
  });

  it("does not overwrite an existing run during create", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    await store.create(run);
    await expect(store.create(run)).rejects.toThrow("already exists");
  });

  it("allows only one concurrent create for an id", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const store = new FileRunStore(directory);

    const results = await Promise.allSettled([store.create(run), store.create(run)]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(await readdir(directory)).toEqual(["run-1.json"]);
  });

  it("removes a partial temporary file when writing it fails", async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-runs-"));
    const writeError = new Error("disk full");
    const store = new FileRunStore(directory, async (path, contents) => {
      await writeFile(path, contents, "utf8");
      throw writeError;
    });

    await expect(store.save(run)).rejects.toBe(writeError);
    expect(await readdir(directory)).toEqual([]);
  });
});
