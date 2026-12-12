import fs from "node:fs/promises"; import path from "node:path"; import { spawnSync } from "node:child_process";
const root = path.resolve("src"); let files = [];
async function walk(dir) { for (const e of await fs.readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) await walk(p); else if (p.endsWith(".js")) files.push(p); } }
await walk(root); let failed = false;
for (const file of files) { const r = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" }); if (r.status !== 0) { failed = true; console.error(r.stderr || r.stdout); } }
if (failed) process.exit(1); console.log(`Syntax check passed for ${files.length} backend JavaScript files.`);
