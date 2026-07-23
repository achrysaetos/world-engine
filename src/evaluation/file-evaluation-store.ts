import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { EvaluationResult } from "./run-evaluation-case.js";

export class FileEvaluationStore {
  constructor(private readonly rootDirectory: string) {}

  async save(result: EvaluationResult): Promise<void> {
    const path = this.pathFor(result.id);
    await mkdir(this.rootDirectory, { recursive: true });
    try {
      await writeFile(path, `${JSON.stringify(result, null, 2)}\n`, {
        encoding: "utf8",
        flag: "wx",
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") {
        throw new Error(`Evaluation result ${result.id} already exists`);
      }
      throw error;
    }
  }

  async list(): Promise<EvaluationResult[]> {
    await mkdir(this.rootDirectory, { recursive: true });
    const files = (await readdir(this.rootDirectory))
      .filter((file) => file.endsWith(".json"))
      .sort();
    return Promise.all(
      files.map(async (file) => {
        const source = await readFile(join(this.rootDirectory, file), "utf8");
        return JSON.parse(source) as EvaluationResult;
      }),
    );
  }

  private pathFor(id: string): string {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error(`Invalid evaluation result id: ${id}`);
    }
    return join(this.rootDirectory, `${id}.json`);
  }
}
