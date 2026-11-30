import { readFile } from "node:fs/promises";
import { hashDataset } from "./datasets.ts";

const [path, ...extra] = process.argv.slice(2);

try {
  if (!path || extra.length) throw new Error("Usage: npm run dataset:hash -- <file-path>");
  console.log(hashDataset(await readFile(path)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
