export function parseArgs(argv: string[]): Map<string, string | true> {
  const parsed = new Map<string, string | true>();

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token?.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token ?? ""}`);
    }

    const key = token.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      parsed.set(key, next);
      index += 1;
    } else {
      parsed.set(key, true);
    }
  }

  return parsed;
}

export function stringArg(
  args: Map<string, string | true>,
  key: string,
): string | undefined {
  const value = args.get(key);
  return typeof value === "string" ? value : undefined;
}
