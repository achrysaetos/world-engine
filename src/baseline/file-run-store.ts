import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BaselineRun } from "./types.js";

type TemporaryFileWriter = (path: string, contents: string) => Promise<void>;

export class FileRunStore {
  constructor(
    private readonly rootDirectory: string,
    private readonly writeTemporaryFile: TemporaryFileWriter = (path, contents) =>
      writeFile(path, contents, "utf8"),
  ) {}

  async create(run: BaselineRun): Promise<void> {
    const destination = this.pathFor(run.id);
    await mkdir(this.rootDirectory, { recursive: true });

    const temporary = await this.writeTemporary(run, destination);
    try {
      await link(temporary, destination);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") {
        throw new Error(`Run ${run.id} already exists`);
      }
      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  async load(id: string): Promise<BaselineRun> {
    const source = await readFile(this.pathFor(id), "utf8");
    return JSON.parse(source) as BaselineRun;
  }

  async save(run: BaselineRun): Promise<void> {
    const destination = this.pathFor(run.id);
    await mkdir(this.rootDirectory, { recursive: true });

    const temporary = await this.writeTemporary(run, destination);
    try {
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  private pathFor(id: string): string {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error(`Invalid run id: ${id}`);
    }
    return join(this.rootDirectory, `${id}.json`);
  }

  private async writeTemporary(
    run: BaselineRun,
    destination: string,
  ): Promise<string> {
    const temporary = `${destination}.${randomUUID()}.tmp`;
    try {
      await this.writeTemporaryFile(
        temporary,
        `${JSON.stringify(run, null, 2)}\n`,
      );
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
    return temporary;
  }
}
