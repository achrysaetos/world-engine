import { describe, expect, it } from "vitest";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";

const createWorldInput = () => ({
  seedId: "salt-archive",
  seedVersion: 1,
  title: "The Salt Archive",
  rootBranchName: "main",
});

describe("SqliteWorldLedger world lifecycle", () => {
  it("creates and persists a world with its root branch", () => {
    const ids = ["world-1", "branch-1"];
    const ledger = new SqliteWorldLedger(":memory:", {
      now: () => "2026-07-23T00:00:00.000Z",
      generateId: () => ids.shift()!,
    });

    const created = ledger.createWorld(createWorldInput());

    expect(created).toEqual({
      world: {
        id: "world-1",
        seedId: "salt-archive",
        seedVersion: 1,
        title: "The Salt Archive",
        createdAt: "2026-07-23T00:00:00.000Z",
      },
      rootBranch: {
        id: "branch-1",
        worldId: "world-1",
        name: "main",
        createdAt: "2026-07-23T00:00:00.000Z",
      },
    });
    expect(ledger.getWorld("world-1")).toEqual(created.world);
    expect(ledger.getBranch("branch-1")).toEqual(created.rootBranch);

    ledger.close();
  });

  it("rolls back the world when its root branch insert fails", () => {
    const ids = ["world-1", "branch-1", "world-2", "branch-1"];
    const ledger = new SqliteWorldLedger(":memory:", {
      now: () => "2026-07-23T00:00:00.000Z",
      generateId: () => ids.shift()!,
    });

    ledger.createWorld(createWorldInput());

    expect(() => ledger.createWorld({ ...createWorldInput(), title: "Second Archive" })).toThrow();
    expect(ledger.getWorld("world-2")).toBeUndefined();

    ledger.close();
  });

  it("rejects blank inputs before allocating IDs", () => {
    let generatedIds = 0;
    const ledger = new SqliteWorldLedger(":memory:", {
      generateId: () => {
        generatedIds += 1;
        return `generated-${generatedIds}`;
      },
    });

    expect(() => ledger.createWorld({ ...createWorldInput(), rootBranchName: "   " })).toThrow();
    expect(generatedIds).toBe(0);

    ledger.close();
  });
});
