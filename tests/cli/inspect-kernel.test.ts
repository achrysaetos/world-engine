import {
  existsSync,
  mkdtempSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runInspectKernel } from "../../src/cli/inspect-kernel.js";
import { SqliteWorldLedger } from "../../src/kernel/sqlite-world-ledger.js";
import type { AcceptedTurnDraft } from "../../src/kernel/types.js";

const createDatabase = () => {
  const directory = mkdtempSync(join(tmpdir(), "inspect-kernel-cli-"));
  const path = join(directory, "kernel.sqlite");
  let generatedIds = 0;
  const ledger = new SqliteWorldLedger(path, {
    now: () => "2026-07-23T00:00:00.000Z",
    generateId: () => `generated-${++generatedIds}`,
  });
  const created = ledger.createWorld({
    seedId: "salt-archive",
    seedVersion: 1,
    title: "The Salt Archive",
    rootBranchName: "main",
  });
  const draft: AcceptedTurnDraft = {
    worldId: created.world.id,
    branchId: created.rootBranch.id,
    expectedHeadTurnId: null,
    playerInput: "I open the archive.",
    entities: [],
    claims: [],
    obligations: [],
    events: [{
      key: "archive-opened",
      summary: "The archive opens.",
      participantEntities: [],
    }],
    eventLinks: [],
    outcome: {
      attemptedAction: "Open the archive.",
      resolution: "succeeds",
      enablingClaims: [],
      obstructingClaims: [],
      resultingEvents: [{ source: "draft", key: "archive-opened" }],
      justification: "The door is unlocked.",
    },
    claimTransitions: [],
    obligationTransitions: [],
  };
  const committed = ledger.commitAcceptedTurn(draft);
  ledger.close();
  return { path, created, committed };
};

const captureStdout = () => {
  let output = "";
  return {
    stdout: {
      write(chunk: string) {
        output += chunk;
        return true;
      },
    },
    output: () => output,
  };
};

describe("runInspectKernel", () => {
  it("prints stable two-space JSON for required and optional arguments", () => {
    const { path, created, committed } = createDatabase();
    const capture = captureStdout();

    runInspectKernel([
      "--db",
      path,
      "--world",
      created.world.id,
      "--branch",
      created.rootBranch.id,
      "--through",
      committed.turn.id,
    ], capture.stdout);

    const parsed = JSON.parse(capture.output()) as Record<string, unknown>;
    expect(parsed).toMatchObject({
      world: created.world,
      lineage: [created.rootBranch],
      throughTurnId: committed.turn.id,
      turns: [committed.turn],
    });
    expect(capture.output()).toBe(`${JSON.stringify(parsed, null, 2)}\n`);
  });

  it("requires world and branch values and rejects unsupported arguments", () => {
    const capture = captureStdout();

    expect(() => runInspectKernel([], capture.stdout)).toThrow(
      "--world is required",
    );
    expect(() => runInspectKernel(
      ["--world", "world-1"],
      capture.stdout,
    )).toThrow("--branch is required");
    expect(() => runInspectKernel(
      ["--world", "--branch", "branch-1"],
      capture.stdout,
    )).toThrow("--world requires a value");
    expect(() => runInspectKernel(
      ["--world", "world-1", "--branch", "branch-1", "--other", "x"],
      capture.stdout,
    )).toThrow("Unknown argument: --other");
  });

  it("defaults the database path without creating a missing database", () => {
    const directory = mkdtempSync(join(tmpdir(), "inspect-kernel-missing-"));
    const originalDirectory = process.cwd();
    const explicitPath = join(directory, "missing.sqlite");
    const capture = captureStdout();

    try {
      process.chdir(directory);
      expect(() => runInspectKernel([
        "--world",
        "world-1",
        "--branch",
        "branch-1",
      ], capture.stdout)).toThrow(/missing database read-only/i);
      expect(existsSync(join(
        directory,
        ".world-engine",
        "kernel.sqlite",
      ))).toBe(false);
    } finally {
      process.chdir(originalDirectory);
    }

    expect(() => runInspectKernel(
      ["--db", explicitPath, "--world", "world-1", "--branch", "branch-1"],
      capture.stdout,
    )).toThrow(/missing database read-only/i);
    expect(existsSync(explicitPath)).toBe(false);
  });

  it("opens read-only, leaves database contents unchanged, and closes in finally", () => {
    const { path, created } = createDatabase();
    const before = readFileSync(path);
    const capture = captureStdout();

    runInspectKernel([
      "--db",
      path,
      "--world",
      created.world.id,
      "--branch",
      created.rootBranch.id,
    ], capture.stdout);

    expect(readFileSync(path)).toEqual(before);

    const close = vi.spyOn(SqliteWorldLedger.prototype, "close");
    expect(() => runInspectKernel([
      "--db",
      path,
      "--world",
      "missing-world",
      "--branch",
      created.rootBranch.id,
    ], capture.stdout)).toThrow(/missing-world.*does not exist/i);
    expect(close).toHaveBeenCalledOnce();
    close.mockRestore();
  });
});
