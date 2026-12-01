import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
}

const pkg = readJson("package.json");
const server = readJson("server.json");
const lhm = readJson("lhm.plugin.json");

const expected = pkg.version;
const checks = [
  ["package.json", pkg.version],
  ["server.json (version)", server.version],
  ["server.json (packages[0].version)", server.packages?.[0]?.version],
  ["lhm.plugin.json", lhm.version],
];

const tagArg = process.argv[2]?.trim();
if (tagArg) {
  checks.push(["git tag", tagArg.replace(/^v/, "")]);
}

const mismatches = checks.filter(([, version]) => version !== expected);
if (mismatches.length > 0) {
  console.error(`Version mismatch detected (package.json is ${expected}):`);
  for (const [label, version] of mismatches) {
    console.error(`  - ${label}: ${version ?? "<missing>"}`);
  }
  process.exit(1);
}

console.log(`All release metadata versions match ${expected}.`);
