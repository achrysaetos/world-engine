import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  HumanRatingSchema,
  type HumanRating,
} from "./human-rating.js";

export class FileRatingStore {
  constructor(private readonly rootDirectory: string) {}

  async save(input: HumanRating): Promise<void> {
    const rating = HumanRatingSchema.parse(input);
    const path = this.pathFor(rating.id);
    await mkdir(this.rootDirectory, { recursive: true });
    try {
      await writeFile(path, `${JSON.stringify(rating, null, 2)}\n`, {
        encoding: "utf8",
        flag: "wx",
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "EEXIST") {
        throw new Error(`Rating ${rating.id} already exists`);
      }
      throw error;
    }
  }

  async list(): Promise<HumanRating[]> {
    await mkdir(this.rootDirectory, { recursive: true });
    const files = (await readdir(this.rootDirectory))
      .filter((file) => file.endsWith(".json"))
      .sort();
    return Promise.all(
      files.map(async (file) =>
        HumanRatingSchema.parse(
          JSON.parse(await readFile(join(this.rootDirectory, file), "utf8")),
        ),
      ),
    );
  }

  private pathFor(id: string): string {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error(`Invalid rating id: ${id}`);
    }
    return join(this.rootDirectory, `${id}.json`);
  }
}
