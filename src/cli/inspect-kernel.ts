import { stdout as processStdout } from "node:process";
import { pathToFileURL } from "node:url";
import { SqliteWorldLedger } from "../kernel/sqlite-world-ledger.js";

type InspectStdout = {
  write(chunk: string): unknown;
};

const allowedArguments = new Set(["db", "world", "branch", "through"]);

const parseInspectArguments = (argv: string[]): Map<string, string> => {
  const argumentsByName = new Map<string, string>();

  for (let index = 0; index < argv.length; index += 2) {
    const token = argv[index];
    if (!token?.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token ?? ""}`);
    }
    const name = token.slice(2);
    if (!allowedArguments.has(name)) {
      throw new Error(`Unknown argument: ${token}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      throw new Error(`${token} requires a value`);
    }
    argumentsByName.set(name, value);
  }

  return argumentsByName;
};

export function runInspectKernel(
  argv: string[],
  stdout: InspectStdout,
): void {
  const args = parseInspectArguments(argv);
  const worldId = args.get("world");
  const branchId = args.get("branch");
  if (!worldId) {
    throw new Error("--world is required");
  }
  if (!branchId) {
    throw new Error("--branch is required");
  }

  const ledger = new SqliteWorldLedger(
    args.get("db") ?? ".world-engine/kernel.sqlite",
    { mode: "read-only" },
  );
  try {
    const inspection = ledger.inspectBranch({
      worldId,
      branchId,
      ...(args.has("through")
        ? { throughTurnId: args.get("through")! }
        : {}),
    });
    stdout.write(`${JSON.stringify(inspection, null, 2)}\n`);
  } finally {
    ledger.close();
  }
}

if (
  process.argv[1] !== undefined
  && import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runInspectKernel(process.argv.slice(2), processStdout);
}
