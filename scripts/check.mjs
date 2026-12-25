import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const roots = ["src", "test", "scripts", "public"];
const files = [];

async function collect(directory) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if ((entry.isFile() && path.endsWith(".js")) || (entry.isFile() && path.endsWith(".mjs"))) {
      files.push(path);
    }
  }
}

for (const root of roots) await collect(root);

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    process.stderr.write(result.stderr || `Syntax check failed: ${file}\n`);
    process.exit(result.status ?? 1);
  }
}

process.stdout.write(`Syntax check passed for ${files.length} JavaScript files.\n`);
