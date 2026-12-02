import fs from "node:fs";
import path from "node:path";
import type { AttributionEntry, AudioQuality } from "./types.js";

export const CREDITS_FILENAME = "CREDITS.md";
export const MANIFEST_FILENAME = "freesound-manifest.json";

interface ManifestPayload {
  schemaVersion: 1;
  updatedAt: string;
  sounds: AttributionEntry[];
}

export function isNonCommercialLicense(license: string): boolean {
  return /noncommercial|by-nc/i.test(license);
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

export function formatOneLineCredit(entry: AttributionEntry): string {
  const author = entry.username || "unknown";
  const license = entry.license || "Creative Commons";
  const url = entry.url || `https://freesound.org/s/${entry.soundId}/`;
  return `"${entry.name}" by ${author}, licensed under ${license}, via Freesound (${url}).`;
}

export function renderCreditsMarkdown(entries: AttributionEntry[]): string {
  const sorted = [...entries].sort((a, b) => a.soundId - b.soundId);
  const hasNonCommercial = sorted.some((entry) =>
    isNonCommercialLicense(entry.license)
  );

  const lines: string[] = [
    "# Sound Credits",
    "",
    `Audio assets sourced from [Freesound](https://freesound.org/) (${sorted.length} ${
      sorted.length === 1 ? "sound" : "sounds"
    }).`,
    "",
  ];

  if (hasNonCommercial) {
    lines.push(
      "> **Commercial use notice:** One or more sounds below use an **Attribution NonCommercial** license and must not be used in commercial projects without separate permission.",
      ""
    );
  }

  if (sorted.length === 0) {
    lines.push("_No sounds recorded yet._", "");
    return lines.join("\n");
  }

  lines.push(
    "| File | Sound | Author | License | Source |",
    "| --- | --- | --- | --- | --- |"
  );

  for (const entry of sorted) {
    const fileCell = entry.fileName ? `\`${escapeMarkdownCell(entry.fileName)}\`` : "—";
    const soundCell = `${escapeMarkdownCell(entry.name || `Sound #${entry.soundId}`)} (#${entry.soundId})`;
    const authorCell = escapeMarkdownCell(entry.username || "unknown");
    const licenseCell = escapeMarkdownCell(entry.license || "Unknown");
    const url = entry.url || `https://freesound.org/s/${entry.soundId}/`;
    lines.push(
      `| ${fileCell} | ${soundCell} | ${authorCell} | ${licenseCell} | [Freesound](${url}) |`
    );
  }

  lines.push("", "## Attribution lines", "");
  for (const entry of sorted) {
    lines.push(`- ${formatOneLineCredit(entry)}`);
  }
  lines.push("");

  return lines.join("\n");
}

function normalizeEntry(raw: unknown): AttributionEntry | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const item = raw as Record<string, unknown>;
  if (typeof item.soundId !== "number" || !Number.isInteger(item.soundId) || item.soundId <= 0) {
    return undefined;
  }

  const entry: AttributionEntry = {
    soundId: item.soundId,
    name: typeof item.name === "string" ? item.name : "",
    username: typeof item.username === "string" ? item.username : "",
    license: typeof item.license === "string" ? item.license : "",
    url:
      typeof item.url === "string" && item.url.length > 0
        ? item.url
        : `https://freesound.org/s/${item.soundId}/`,
  };

  if (typeof item.fileName === "string" && item.fileName.length > 0) {
    entry.fileName = item.fileName;
  }
  if (
    item.quality === "hq" ||
    item.quality === "lq" ||
    item.quality === "original"
  ) {
    entry.quality = item.quality as AudioQuality;
  }
  if (typeof item.format === "string" && item.format.length > 0) {
    entry.format = item.format;
  }
  if (typeof item.downloadedAt === "string" && item.downloadedAt.length > 0) {
    entry.downloadedAt = item.downloadedAt;
  }

  return entry;
}

export async function readAttributionManifest(
  downloadDir: string
): Promise<AttributionEntry[]> {
  const manifestPath = path.join(downloadDir, MANIFEST_FILENAME);
  try {
    const raw = await fs.promises.readFile(manifestPath, "utf8");
    const parsed = JSON.parse(raw) as { sounds?: unknown };
    if (!Array.isArray(parsed.sounds)) {
      return [];
    }
    return parsed.sounds
      .map(normalizeEntry)
      .filter((entry): entry is AttributionEntry => entry !== undefined);
  } catch {
    return [];
  }
}

function mergeMetadata(
  base: AttributionEntry,
  update: AttributionEntry
): AttributionEntry {
  return {
    ...base,
    name: update.name || base.name,
    username: update.username || base.username,
    license: update.license || base.license,
    url: update.url || base.url,
    ...(update.fileName ? { fileName: update.fileName } : {}),
    ...(update.quality ? { quality: update.quality } : {}),
    ...(update.format ? { format: update.format } : {}),
    ...(update.downloadedAt ? { downloadedAt: update.downloadedAt } : {}),
  };
}

export function mergeEntries(
  existing: AttributionEntry[],
  incoming: AttributionEntry[]
): AttributionEntry[] {
  const byKey = new Map<string, AttributionEntry>();

  const applyEntry = (entry: AttributionEntry): void => {
    const bareKey = String(entry.soundId);
    if (entry.fileName) {
      const fileKey = `${entry.soundId}:${entry.fileName}`;
      const priorBare = byKey.get(bareKey);
      if (priorBare) {
        byKey.delete(bareKey);
      }
      const priorFile = byKey.get(fileKey) ?? priorBare;
      byKey.set(fileKey, priorFile ? mergeMetadata(priorFile, entry) : entry);
      return;
    }

    const prefix = `${entry.soundId}:`;
    const matchingFileKeys: string[] = [];
    for (const key of byKey.keys()) {
      if (key.startsWith(prefix)) {
        matchingFileKeys.push(key);
      }
    }
    if (matchingFileKeys.length > 0) {
      for (const key of matchingFileKeys) {
        const current = byKey.get(key)!;
        byKey.set(key, mergeMetadata(current, entry));
      }
      return;
    }

    const priorBare = byKey.get(bareKey);
    byKey.set(bareKey, priorBare ? mergeMetadata(priorBare, entry) : entry);
  };

  for (const entry of existing) {
    applyEntry(entry);
  }

  for (const entry of incoming) {
    applyEntry(entry);
  }

  return [...byKey.values()].sort(
    (a, b) => a.soundId - b.soundId || (a.fileName ?? "").localeCompare(b.fileName ?? "")
  );
}

async function writeFileAtomically(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tempPath = path.join(
    dir,
    `.${base}.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.tmp`
  );
  try {
    await fs.promises.writeFile(tempPath, content, "utf8");
    await fs.promises.rename(tempPath, filePath);
  } catch (error) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export async function recordAttribution(
  downloadDir: string,
  newEntries: AttributionEntry[]
): Promise<{
  creditsPath: string;
  manifestPath: string;
  entries: AttributionEntry[];
  markdown: string;
}> {
  await fs.promises.mkdir(downloadDir, { recursive: true });
  const existing = await readAttributionManifest(downloadDir);
  const merged = mergeEntries(existing, newEntries);
  const markdown = renderCreditsMarkdown(merged);

  const manifestPath = path.join(downloadDir, MANIFEST_FILENAME);
  const creditsPath = path.join(downloadDir, CREDITS_FILENAME);
  const payload: ManifestPayload = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    sounds: merged,
  };

  await writeFileAtomically(manifestPath, `${JSON.stringify(payload, null, 2)}\n`);
  await writeFileAtomically(creditsPath, markdown);

  return {
    creditsPath,
    manifestPath,
    entries: merged,
    markdown,
  };
}
