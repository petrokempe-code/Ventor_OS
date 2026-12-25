import { cp, mkdir, rm } from "node:fs/promises";

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("src", "dist/src", { recursive: true });
await cp("public", "dist/public", { recursive: true });
process.stdout.write("Build completed: source modules and dashboard assets copied to dist/.\n");
