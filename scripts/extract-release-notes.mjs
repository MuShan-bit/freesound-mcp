import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rawVersion = process.argv[2]?.trim();

if (!rawVersion) {
  console.error("Usage: node scripts/extract-release-notes.mjs <version-or-tag>");
  process.exit(1);
}

const version = rawVersion.replace(/^v/, "");
const changelog = readFileSync(path.join(root, "CHANGELOG.md"), "utf8");
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const headingPattern = new RegExp(`^## \\[${escaped}\\][^\\n]*\\n`, "m");
const match = headingPattern.exec(changelog);

if (!match) {
  console.error(`Could not find CHANGELOG.md section for version ${version}.`);
  process.exit(1);
}

const start = match.index + match[0].length;
const rest = changelog.slice(start);
const nextHeading = rest.search(/^## \[|^\[[^\]]+\]: /m);
const body = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim();

if (!body) {
  console.error(`CHANGELOG.md section for version ${version} is empty.`);
  process.exit(1);
}

process.stdout.write(`${body}\n`);
