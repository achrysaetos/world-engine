import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { buildEvaluationReport } from "../evaluation/build-report.js";
import { FileRatingStore } from "../evaluation/file-rating-store.js";
import { parseArgs, stringArg } from "./parse-args.js";

const args = parseArgs(process.argv.slice(2));
const output =
  stringArg(args, "output") ?? ".world-engine/reports/baseline.md";
const ratings = await new FileRatingStore(".world-engine/ratings").list();
const report = buildEvaluationReport(ratings);

await mkdir(dirname(output), { recursive: true });
await writeFile(output, report, "utf8");
console.log(`Wrote ${output}.`);
