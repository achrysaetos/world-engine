import { describe, expect, it } from "vitest";
import { parseArgs, stringArg } from "../../src/cli/parse-args.js";

describe("parseArgs", () => {
  it("parses named values and flags", () => {
    expect(
      parseArgs([
        "--world",
        "src/worlds/salt-archive.json",
        "--resume",
        "run-1",
        "--verbose",
      ]),
    ).toEqual(
      new Map<string, string | true>([
        ["world", "src/worlds/salt-archive.json"],
        ["resume", "run-1"],
        ["verbose", true],
      ]),
    );
  });

  it("rejects positional arguments", () => {
    expect(() => parseArgs(["unexpected"])).toThrow(
      "Unexpected argument: unexpected",
    );
  });

  it("returns only named string values", () => {
    const args = parseArgs(["--world", "world.json", "--verbose"]);

    expect(stringArg(args, "world")).toBe("world.json");
    expect(stringArg(args, "verbose")).toBeUndefined();
  });
});
