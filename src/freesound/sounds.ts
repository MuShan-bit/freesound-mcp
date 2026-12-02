import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { defaultClient, type FreesoundClient } from "./client.js";
import {
  isNonCommercialLicense,
  mergeEntries,
  readAttributionManifest,
  recordAttribution,
  renderCreditsMarkdown,
} from "./credits.js";
import { FreesoundError, requestAbortedError } from "./errors.js";
import { parsePackIdFromUrl } from "./packs.js";
import {
  AUDIO_QUALITIES,
  CONFLICT_STRATEGIES,
  PREVIEW_FORMATS,
  type AttributionEntry,
  type AudioQuality,
  type BatchDownloadErrorItem,
  type BatchDownloadInput,
  type BatchDownloadResult,
  type ConflictStrategy,
  type DownloadResult,
  type DownloadSoundInput,
  type GenerateCreditsInput,
  type GenerateCreditsResult,
  type PreviewFormat,
  type RawSound,
  type SoundDetails,
} from "./types.js";

const DEFAULT_DOWNLOAD_DIR = path.join(os.homedir(), ".freesound-mcp", "downloads");
const MAX_FILENAME_LENGTH = 120;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const CONTENT_TYPE_FORMATS = new Map<string, string>([
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/wave", "wav"],
  ["audio/ogg", "ogg"],
  ["audio/flac", "flac"],
  ["audio/x-flac", "flac"],
  ["audio/mp4", "m4a"],
  ["audio/aiff", "aiff"],
  ["audio/x-aiff", "aiff"],
]);

export const DETAIL_FIELDS = [
  "id",
  "name",
  "description",
  "tags",
  "license",
  "username",
  "duration",
  "type",
  "channels",
  "samplerate",
  "filesize",
  "bitrate",
  "bitdepth",
  "created",
  "url",
  "download",
  "previews",
  "images",
  "num_downloads",
  "avg_rating",
  "num_ratings",
  "num_comments",
  "pack",
  "category",
  "subcategory",
  "gen_ai_preference",
].join(",");

function assertSoundId(soundId: number): void {
  if (!Number.isInteger(soundId) || soundId <= 0) {
    throw new FreesoundError("soundId must be a positive integer.", {
      code: "INVALID_INPUT",
    });
  }
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export async function getRawSound(
  soundId: number,
  client: FreesoundClient = defaultClient,
  fields?: string,
  options: { signal?: AbortSignal } = {}
): Promise<RawSound> {
  assertSoundId(soundId);
  return client.getJson<RawSound>(`/sounds/${soundId}/`, {
    ...(fields ? { params: new URLSearchParams({ fields }) } : {}),
    signal: options.signal,
  });
}

export function toSoundDetails(item: RawSound): SoundDetails {
  const previews = item.previews ?? {};
  const images = item.images ?? {};
  const details: SoundDetails = {
    id: item.id,
    name: stringOrUndefined(item.name) ?? "",
    description: stringOrUndefined(item.description) ?? "",
    tags: Array.isArray(item.tags)
      ? item.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    license: stringOrUndefined(item.license) ?? "",
    username: stringOrUndefined(item.username) ?? "",
    duration: numberOrUndefined(item.duration) ?? 0,
  };

  const type = stringOrUndefined(item.type);
  if (type) {
    details.type = type;
  }
  const channels = numberOrUndefined(item.channels);
  if (channels !== undefined) {
    details.channels = channels;
  }
  const samplerate = numberOrUndefined(item.samplerate);
  if (samplerate !== undefined) {
    details.samplerate = samplerate;
  }
  const filesize = numberOrUndefined(item.filesize);
  if (filesize !== undefined) {
    details.filesize = filesize;
  }
  const bitrate = numberOrUndefined(item.bitrate);
  if (bitrate !== undefined) {
    details.bitrate = bitrate;
  }
  const bitdepth = numberOrUndefined(item.bitdepth);
  if (bitdepth !== undefined) {
    details.bitdepth = bitdepth;
  }
  const created = stringOrUndefined(item.created);
  if (created) {
    details.created = created;
  }
  const url = stringOrUndefined(item.url);
  if (url) {
    details.url = url;
  }
  const download = stringOrUndefined(item.download);
  if (download) {
    details.downloadUrl = download;
  }

  const previewHqMp3 = stringOrUndefined(previews["preview-hq-mp3"]);
  if (previewHqMp3) {
    details.previewHqMp3 = previewHqMp3;
  }
  const previewLqMp3 = stringOrUndefined(previews["preview-lq-mp3"]);
  if (previewLqMp3) {
    details.previewLqMp3 = previewLqMp3;
  }
  const previewHqOgg = stringOrUndefined(previews["preview-hq-ogg"]);
  if (previewHqOgg) {
    details.previewHqOgg = previewHqOgg;
  }
  const previewLqOgg = stringOrUndefined(previews["preview-lq-ogg"]);
  if (previewLqOgg) {
    details.previewLqOgg = previewLqOgg;
  }

  const waveform =
    stringOrUndefined(images.waveform_l) ?? stringOrUndefined(images.waveform_m);
  if (waveform) {
    details.waveformUrl = waveform;
  }
  const spectrogram =
    stringOrUndefined(images.spectral_l) ?? stringOrUndefined(images.spectral_m);
  if (spectrogram) {
    details.spectrogramUrl = spectrogram;
  }

  const downloads = numberOrUndefined(item.num_downloads);
  if (downloads !== undefined) {
    details.downloads = downloads;
  }
  const rating = numberOrUndefined(item.avg_rating);
  if (rating !== undefined) {
    details.rating = rating;
  }
  const numRatings = numberOrUndefined(item.num_ratings);
  if (numRatings !== undefined) {
    details.numRatings = numRatings;
  }
  const numComments = numberOrUndefined(item.num_comments);
  if (numComments !== undefined) {
    details.numComments = numComments;
  }

  const category = stringOrUndefined(item.category);
  if (category) {
    details.category = category;
  }
  const subcategory = stringOrUndefined(item.subcategory);
  if (subcategory) {
    details.subcategory = subcategory;
  }
  const pack = stringOrUndefined(item.pack);
  if (pack) {
    details.pack = pack;
    const packId = parsePackIdFromUrl(pack);
    if (packId !== undefined) {
      details.packId = packId;
    }
  }
  const genAiPreference = stringOrUndefined(item.gen_ai_preference);
  if (genAiPreference) {
    details.genAiPreference = genAiPreference;
  }

  return details;
}

export async function getSound(
  soundId: number,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<SoundDetails> {
  const sound = await getRawSound(soundId, client, DETAIL_FIELDS, options);
  if (!sound || typeof sound.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected sound response.", {
      code: "INVALID_RESPONSE",
    });
  }
  return toSoundDetails(sound);
}

/**
 * Pick the best preview URL for the requested quality and preferred format,
 * falling back to the other quality and format when unavailable.
 */
export function pickPreviewUrl(
  sound: RawSound,
  quality: Exclude<AudioQuality, "original">,
  preferredFormat: PreviewFormat = "mp3"
): string | undefined {
  const previews = sound.previews ?? {};
  if (preferredFormat === "ogg") {
    if (quality === "hq") {
      return (
        previews["preview-hq-ogg"] ??
        previews["preview-lq-ogg"] ??
        previews["preview-hq-mp3"] ??
        previews["preview-lq-mp3"]
      );
    }
    return (
      previews["preview-lq-ogg"] ??
      previews["preview-hq-ogg"] ??
      previews["preview-lq-mp3"] ??
      previews["preview-hq-mp3"]
    );
  }
  if (quality === "hq") {
    return (
      previews["preview-hq-mp3"] ??
      previews["preview-lq-mp3"] ??
      previews["preview-hq-ogg"] ??
      previews["preview-lq-ogg"]
    );
  }
  return (
    previews["preview-lq-mp3"] ??
    previews["preview-hq-mp3"] ??
    previews["preview-lq-ogg"] ??
    previews["preview-hq-ogg"]
  );
}

function normalizeFormat(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase().replace(/^\./, "");
  if (normalized === "aif") {
    return "aiff";
  }
  if (normalized === "mpeg") {
    return "mp3";
  }
  return /^[a-z0-9]{1,5}$/.test(normalized) ? normalized : undefined;
}

function formatFromContentType(contentType: string | null): string | undefined {
  if (!contentType) {
    return undefined;
  }
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  return mediaType ? CONTENT_TYPE_FORMATS.get(mediaType) : undefined;
}

function extensionFromUrl(url: string, fallback: string): string {
  try {
    const extension = path.extname(new URL(url).pathname).slice(1);
    return normalizeFormat(extension) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Strip directory components, control characters, and unsafe characters. */
export function sanitizeFilename(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/"));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"/\\|?*]/g, "_")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, MAX_FILENAME_LENGTH)
    .replace(/[. ]+$/g, "");
  if (!cleaned) {
    return "sound";
  }
  return WINDOWS_RESERVED_NAME.test(cleaned) ? `_${cleaned}` : cleaned;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function buildDownloadFilename(input: {
  soundId: number;
  name: string;
  quality: AudioQuality;
  format: string;
  filename?: string;
}): string {
  if (input.filename) {
    const parsed = path.parse(sanitizeFilename(input.filename));
    const base = parsed.name || "sound";
    return `${base}.${input.format}`;
  }

  const parts = [String(input.soundId)];
  const slug = slugify(input.name);
  if (slug) {
    parts.push(slug);
  }
  parts.push(input.quality === "original" ? "original" : `preview-${input.quality}`);
  return `${parts.join("_")}.${input.format}`;
}

function expandHome(directory: string): string {
  if (directory === "~") {
    return os.homedir();
  }
  if (directory.startsWith("~/") || directory.startsWith("~\\")) {
    return path.join(os.homedir(), directory.slice(2));
  }
  return directory;
}

export function resolveDownloadDir(downloadDir?: string): string {
  const configured =
    downloadDir ?? process.env.FREESOUND_DOWNLOAD_DIR ?? DEFAULT_DOWNLOAD_DIR;
  return path.resolve(expandHome(configured.trim() || DEFAULT_DOWNLOAD_DIR));
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.promises.access(filePath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function resolveUniquePath(filePath: string): Promise<string> {
  if (!(await fileExists(filePath))) {
    return filePath;
  }
  const parsed = path.parse(filePath);
  for (let index = 2; index <= 9999; index += 1) {
    const candidate = path.join(parsed.dir, `${parsed.name}-${index}${parsed.ext}`);
    if (!(await fileExists(candidate))) {
      return candidate;
    }
  }
  throw new FreesoundError(
    `Could not find an available filename for ${parsed.base} in ${parsed.dir}.`,
    { code: "DOWNLOAD_FAILED" }
  );
}

function buildAttributionEntry(
  sound: RawSound,
  result: DownloadResult
): AttributionEntry {
  return {
    soundId: result.soundId,
    name: result.name,
    username: stringOrUndefined(sound.username) ?? "",
    license: result.license,
    url: stringOrUndefined(sound.url) ?? `https://freesound.org/s/${result.soundId}/`,
    fileName: path.basename(result.filePath),
    quality: result.quality,
    format: result.format,
    downloadedAt: new Date().toISOString(),
  };
}

export interface DownloadExecutionOptions {
  signal?: AbortSignal;
  /** Optional per-download timeout in ms covering metadata, fetch, and body streaming. */
  timeoutMs?: number;
}

export interface BatchDownloadProgress {
  completed: number;
  total: number;
  soundId?: number;
  status?: "succeeded" | "skipped" | "failed" | "cancelled";
  message: string;
}

export interface BatchDownloadExecutionOptions {
  signal?: AbortSignal;
  /** Optional overall deadline in ms for the batch; returns partial results cleanly on expiry. */
  batchTimeoutMs?: number;
  /** Optional per-file download timeout in ms. */
  itemTimeoutMs?: number;
  onProgress?: (progress: BatchDownloadProgress) => void | Promise<void>;
}

function parsePositiveIntEnv(name: string): number | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseNonNegativeIntEnv(name: string): number | undefined {
  const raw = process.env[name]?.trim();
  if (!raw) {
    return undefined;
  }
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function createScopedAbort(
  parentSignal: AbortSignal | undefined,
  timeoutMs: number | undefined
): {
  controller: AbortController;
  isTimedOut: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = (): void => {
    controller.abort(parentSignal?.reason);
  };

  if (parentSignal?.aborted) {
    controller.abort(parentSignal.reason);
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  if (timeoutMs !== undefined && Number.isFinite(timeoutMs) && timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(`Timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  }

  return {
    controller,
    isTimedOut: () => timedOut,
    cleanup: () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}

export async function downloadSound(
  input: DownloadSoundInput,
  client: FreesoundClient = defaultClient,
  options: DownloadExecutionOptions = {}
): Promise<DownloadResult> {
  const quality = input.quality ?? "lq";
  if (!(AUDIO_QUALITIES as readonly string[]).includes(quality)) {
    throw new FreesoundError(
      `quality must be one of: ${AUDIO_QUALITIES.join(", ")}.`,
      { code: "INVALID_INPUT" }
    );
  }

  const previewFormat: PreviewFormat = input.previewFormat ?? "mp3";
  if (!(PREVIEW_FORMATS as readonly string[]).includes(previewFormat)) {
    throw new FreesoundError(
      `previewFormat must be one of: ${PREVIEW_FORMATS.join(", ")}.`,
      { code: "INVALID_INPUT" }
    );
  }

  const conflictStrategy: ConflictStrategy = input.conflictStrategy ?? "overwrite";
  if (!(CONFLICT_STRATEGIES as readonly string[]).includes(conflictStrategy)) {
    throw new FreesoundError(
      `conflictStrategy must be one of: ${CONFLICT_STRATEGIES.join(", ")}.`,
      { code: "INVALID_INPUT" }
    );
  }

  if (
    options.timeoutMs !== undefined &&
    (!Number.isInteger(options.timeoutMs) || options.timeoutMs <= 0)
  ) {
    throw new FreesoundError("timeoutMs must be a positive integer in milliseconds.", {
      code: "INVALID_INPUT",
    });
  }

  const downloadTimeoutMs =
    options.timeoutMs ?? parsePositiveIntEnv("FREESOUND_DOWNLOAD_TIMEOUT_MS");
  const scope = createScopedAbort(options.signal, downloadTimeoutMs);
  const signal = scope.controller.signal;

  const throwIfAborted = (cause?: unknown): void => {
    if (!signal.aborted) {
      return;
    }
    if (scope.isTimedOut() && !options.signal?.aborted) {
      throw new FreesoundError(
        `Downloading sound ${input.soundId} timed out after ${downloadTimeoutMs}ms.`,
        { code: "TIMEOUT", retryable: true, cause }
      );
    }
    throw requestAbortedError(cause ?? signal.reason);
  };

  try {
    throwIfAborted();

    const sound = await getRawSound(input.soundId, client, DETAIL_FIELDS, { signal });
    if (!sound || typeof sound.id !== "number") {
      throw new FreesoundError("Freesound returned an unexpected sound response.", {
        code: "INVALID_RESPONSE",
      });
    }

    const directory = resolveDownloadDir(input.downloadDir);

    let sourceUrl: string;
    let format: string | undefined;

    if (quality === "original") {
      sourceUrl =
        sound.download ?? `${client.baseUrl}/sounds/${input.soundId}/download/`;
      format = normalizeFormat(sound.type);
    } else {
      const previewUrl = pickPreviewUrl(sound, quality, previewFormat);
      if (!previewUrl) {
        throw new FreesoundError(
          `Sound ${input.soundId} does not expose a downloadable preview.`,
          { code: "DOWNLOAD_FAILED" }
        );
      }
      sourceUrl = previewUrl;
      format = extensionFromUrl(previewUrl, previewFormat);
    }

    if (conflictStrategy === "skip" && format) {
      const existingName = buildDownloadFilename({
        soundId: input.soundId,
        name: sound.name ?? "",
        quality,
        format,
        filename: input.filename,
      });
      const existingPath = path.join(directory, existingName);
      if (await fileExists(existingPath)) {
        const stats = await fs.promises.stat(existingPath);
        const skippedResult: DownloadResult = {
          filePath: existingPath,
          soundId: input.soundId,
          name: sound.name ?? "",
          quality,
          format,
          bytes: stats.size,
          duration: sound.duration ?? 0,
          license: sound.license ?? "",
          sourceUrl,
          skipped: true,
        };
        const username = stringOrUndefined(sound.username);
        if (username) {
          skippedResult.username = username;
        }
        const pageUrl = stringOrUndefined(sound.url);
        if (pageUrl) {
          skippedResult.pageUrl = pageUrl;
        }
        if (input.writeAttribution) {
          const attribution = await recordAttribution(directory, [
            buildAttributionEntry(sound, skippedResult),
          ]);
          skippedResult.creditsPath = attribution.creditsPath;
          skippedResult.manifestPath = attribution.manifestPath;
        }
        return skippedResult;
      }
    }

    let response: Response;
    if (quality === "original") {
      response = await client.fetch(sourceUrl, {
        auth: "oauth",
        signal,
        timeoutMs: downloadTimeoutMs,
      });
      format =
        format ??
        formatFromContentType(response.headers.get("content-type")) ??
        "bin";
    } else {
      response = await client.fetch(sourceUrl, {
        auth: "none",
        signal,
        timeoutMs: downloadTimeoutMs,
      });
      format = extensionFromUrl(response.url || sourceUrl, format ?? "mp3");
    }

    const filename = buildDownloadFilename({
      soundId: input.soundId,
      name: sound.name ?? "",
      quality,
      format,
      filename: input.filename,
    });
    let filePath = path.join(directory, filename);

    if (conflictStrategy === "skip" && (await fileExists(filePath))) {
      if (response.body) {
        await response.body.cancel().catch(() => undefined);
      }
      const stats = await fs.promises.stat(filePath);
      const skippedResult: DownloadResult = {
        filePath,
        soundId: input.soundId,
        name: sound.name ?? "",
        quality,
        format,
        bytes: stats.size,
        duration: sound.duration ?? 0,
        license: sound.license ?? "",
        sourceUrl,
        skipped: true,
      };
      const username = stringOrUndefined(sound.username);
      if (username) {
        skippedResult.username = username;
      }
      const pageUrl = stringOrUndefined(sound.url);
      if (pageUrl) {
        skippedResult.pageUrl = pageUrl;
      }
      if (input.writeAttribution) {
        const attribution = await recordAttribution(directory, [
          buildAttributionEntry(sound, skippedResult),
        ]);
        skippedResult.creditsPath = attribution.creditsPath;
        skippedResult.manifestPath = attribution.manifestPath;
      }
      return skippedResult;
    }

    if (conflictStrategy === "rename") {
      filePath = await resolveUniquePath(filePath);
    }

    await fs.promises.mkdir(directory, { recursive: true });

    const finalFilename = path.basename(filePath);
    const tempPath = path.join(
      directory,
      `.${finalFilename}.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.part`
    );

    if (!response.body) {
      throw new FreesoundError("Freesound returned an empty audio response.", {
        code: "DOWNLOAD_FAILED",
      });
    }

    const writeStream = fs.createWriteStream(tempPath);
    try {
      await pipeline(
        Readable.fromWeb(
          response.body as unknown as import("node:stream/web").ReadableStream
        ),
        writeStream,
        { signal }
      );
      throwIfAborted();
      await fs.promises.rename(tempPath, filePath);
    } catch (error) {
      writeStream.destroy();
      await response.body.cancel().catch(() => undefined);
      await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
      if (error instanceof FreesoundError) {
        throw error;
      }
      if (signal.aborted) {
        throwIfAborted(error);
      }
      throw new FreesoundError(`Failed to save the audio file to ${filePath}.`, {
        code: "DOWNLOAD_FAILED",
        cause: error,
      });
    }

    const stats = await fs.promises.stat(filePath);
    const result: DownloadResult = {
      filePath,
      soundId: input.soundId,
      name: sound.name ?? "",
      quality,
      format,
      bytes: stats.size,
      duration: sound.duration ?? 0,
      license: sound.license ?? "",
      sourceUrl,
    };

    const username = stringOrUndefined(sound.username);
    if (username) {
      result.username = username;
    }
    const pageUrl = stringOrUndefined(sound.url);
    if (pageUrl) {
      result.pageUrl = pageUrl;
    }

    if (input.writeAttribution) {
      const attribution = await recordAttribution(directory, [
        buildAttributionEntry(sound, result),
      ]);
      result.creditsPath = attribution.creditsPath;
      result.manifestPath = attribution.manifestPath;
    }

    return result;
  } catch (error) {
    if (
      error instanceof FreesoundError &&
      error.code === "ABORTED" &&
      scope.isTimedOut() &&
      !options.signal?.aborted
    ) {
      throw new FreesoundError(
        `Downloading sound ${input.soundId} timed out after ${downloadTimeoutMs}ms.`,
        { code: "TIMEOUT", retryable: true, cause: error }
      );
    }
    throw error;
  } finally {
    scope.cleanup();
  }
}

const MAX_BATCH_SIZE = 25;
const MAX_BATCH_CONCURRENCY = 5;
const DEFAULT_BATCH_CONCURRENCY = 3;
export const DEFAULT_BATCH_TIMEOUT_MS = 45_000;

/**
 * Resolve the effective soft deadline for a batch download.
 *
 * Explicit `timeoutMs` wins; otherwise `FREESOUND_BATCH_TIMEOUT_MS` is honoured
 * (`0` explicitly disables the default deadline); otherwise falls back to
 * {@link DEFAULT_BATCH_TIMEOUT_MS} (45 s) so default MCP calls return partial
 * results cleanly before typical 60 s client timeouts (-32001).
 */
export function resolveBatchTimeoutMs(
  requestedTimeoutMs?: number
): number | undefined {
  if (requestedTimeoutMs !== undefined) {
    if (!Number.isInteger(requestedTimeoutMs) || requestedTimeoutMs <= 0) {
      throw new FreesoundError("timeoutMs must be a positive integer in milliseconds.", {
        code: "INVALID_INPUT",
      });
    }
    return requestedTimeoutMs;
  }

  const envValue = parseNonNegativeIntEnv("FREESOUND_BATCH_TIMEOUT_MS");
  if (envValue !== undefined) {
    return envValue === 0 ? undefined : envValue;
  }
  return DEFAULT_BATCH_TIMEOUT_MS;
}

export async function batchDownloadSounds(
  input: BatchDownloadInput,
  client: FreesoundClient = defaultClient,
  options: BatchDownloadExecutionOptions = {}
): Promise<BatchDownloadResult> {
  if (!Array.isArray(input.soundIds) || input.soundIds.length === 0) {
    throw new FreesoundError("soundIds must contain at least one sound ID.", {
      code: "INVALID_INPUT",
    });
  }

  const uniqueIds: number[] = [];
  const seen = new Set<number>();
  for (const id of input.soundIds) {
    assertSoundId(id);
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  if (uniqueIds.length > MAX_BATCH_SIZE) {
    throw new FreesoundError(
      `soundIds must contain at most ${MAX_BATCH_SIZE} unique sound IDs per batch.`,
      { code: "INVALID_INPUT" }
    );
  }

  const concurrency = input.concurrency ?? DEFAULT_BATCH_CONCURRENCY;
  if (
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > MAX_BATCH_CONCURRENCY
  ) {
    throw new FreesoundError(
      `concurrency must be an integer between 1 and ${MAX_BATCH_CONCURRENCY}.`,
      { code: "INVALID_INPUT" }
    );
  }

  const batchTimeoutMs = resolveBatchTimeoutMs(
    input.timeoutMs ?? options.batchTimeoutMs
  );

  const directory = resolveDownloadDir(input.downloadDir);
  const scope = createScopedAbort(options.signal, batchTimeoutMs);
  const batchSignal = scope.controller.signal;

  const outcomes: Array<
    | { ok: true; result: DownloadResult }
    | { ok: false; error: BatchDownloadErrorItem }
    | undefined
  > = new Array(uniqueIds.length);

  let completed = 0;
  const emitProgress = async (progress: BatchDownloadProgress): Promise<void> => {
    if (!options.onProgress) {
      return;
    }
    try {
      await options.onProgress(progress);
    } catch {
      // Never let progress notification failures break downloads.
    }
  };

  await emitProgress({
    completed: 0,
    total: uniqueIds.length,
    message: `Starting batch download of ${uniqueIds.length} ${
      uniqueIds.length === 1 ? "sound" : "sounds"
    }...`,
  });

  let nextIndex = 0;
  const workerCount = Math.min(concurrency, uniqueIds.length);
  const workers = Array.from({ length: workerCount }, async () => {
    for (;;) {
      if (batchSignal.aborted) {
        return;
      }
      const current = nextIndex;
      if (current >= uniqueIds.length) {
        return;
      }
      nextIndex += 1;
      const soundId = uniqueIds[current]!;
      try {
        const result = await downloadSound(
          {
            soundId,
            quality: input.quality,
            previewFormat: input.previewFormat,
            downloadDir: directory,
            conflictStrategy: input.conflictStrategy,
            writeAttribution: false,
          },
          client,
          { signal: batchSignal, timeoutMs: options.itemTimeoutMs }
        );
        outcomes[current] = { ok: true, result };
        completed += 1;
        await emitProgress({
          completed,
          total: uniqueIds.length,
          soundId,
          status: result.skipped ? "skipped" : "succeeded",
          message: result.skipped
            ? `Skipped existing sound #${soundId} (${completed}/${uniqueIds.length})`
            : `Downloaded sound #${soundId} (${completed}/${uniqueIds.length})`,
        });
      } catch (error) {
        const isTimedOut = scope.isTimedOut() && !options.signal?.aborted;
        const isCancelled = batchSignal.aborted;
        const message = isTimedOut
          ? `Batch download timed out after ${batchTimeoutMs}ms while downloading sound #${soundId}.`
          : isCancelled
            ? `Cancelled while downloading sound #${soundId}.`
            : error instanceof Error
              ? error.message
              : String(error);
        outcomes[current] = {
          ok: false,
          error: { soundId, error: message },
        };
        completed += 1;
        await emitProgress({
          completed,
          total: uniqueIds.length,
          soundId,
          status: isCancelled ? "cancelled" : "failed",
          message: isCancelled
            ? `Cancelled sound #${soundId} (${completed}/${uniqueIds.length})`
            : `Failed sound #${soundId}: ${message} (${completed}/${uniqueIds.length})`,
        });
      }
    }
  });

  try {
    await Promise.all(workers);
  } finally {
    scope.cleanup();
  }

  const timedOut = scope.isTimedOut() && !options.signal?.aborted;
  const cancelled = Boolean(options.signal?.aborted);

  const results: DownloadResult[] = [];
  const errors: BatchDownloadErrorItem[] = [];
  let skipped = 0;

  for (let index = 0; index < uniqueIds.length; index += 1) {
    const outcome = outcomes[index];
    if (!outcome) {
      const soundId = uniqueIds[index]!;
      errors.push({
        soundId,
        error: timedOut
          ? `Batch download timed out after ${batchTimeoutMs}ms before starting sound #${soundId}.`
          : `Cancelled before starting sound #${soundId}.`,
      });
      continue;
    }
    if (outcome.ok) {
      results.push(outcome.result);
      if (outcome.result.skipped) {
        skipped += 1;
      }
    } else {
      errors.push(outcome.error);
    }
  }

  const batchResult: BatchDownloadResult = {
    downloadDir: directory,
    total: uniqueIds.length,
    succeeded: results.length,
    failed: errors.length,
    skipped,
    results,
    errors,
  };
  if (cancelled) {
    batchResult.cancelled = true;
  }
  if (timedOut) {
    batchResult.timedOut = true;
  }

  const writeAttribution = input.writeAttribution ?? true;
  if (writeAttribution && results.length > 0) {
    const entries: AttributionEntry[] = results.map((item) => ({
      soundId: item.soundId,
      name: item.name,
      username: item.username ?? "",
      license: item.license,
      url: item.pageUrl ?? `https://freesound.org/s/${item.soundId}/`,
      fileName: path.basename(item.filePath),
      quality: item.quality,
      format: item.format,
      downloadedAt: new Date().toISOString(),
    }));
    const attribution = await recordAttribution(directory, entries);
    batchResult.creditsPath = attribution.creditsPath;
    batchResult.manifestPath = attribution.manifestPath;
  }

  return batchResult;
}

export async function generateCredits(
  input: GenerateCreditsInput,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<GenerateCreditsResult> {
  const hasSoundIds = Array.isArray(input.soundIds) && input.soundIds.length > 0;
  const directory = input.downloadDir ? resolveDownloadDir(input.downloadDir) : undefined;

  if (!hasSoundIds && !directory) {
    throw new FreesoundError(
      "Provide soundIds, downloadDir, or both to generate attribution credits.",
      { code: "INVALID_INPUT" }
    );
  }

  const fetchedEntries: AttributionEntry[] = [];
  if (hasSoundIds) {
    const uniqueIds: number[] = [];
    const seen = new Set<number>();
    for (const id of input.soundIds!) {
      assertSoundId(id);
      if (!seen.has(id)) {
        seen.add(id);
        uniqueIds.push(id);
      }
    }
    if (uniqueIds.length > MAX_BATCH_SIZE) {
      throw new FreesoundError(
        `soundIds must contain at most ${MAX_BATCH_SIZE} unique sound IDs.`,
        { code: "INVALID_INPUT" }
      );
    }
    for (const id of uniqueIds) {
      const details = await getSound(id, client, options);
      fetchedEntries.push({
        soundId: details.id,
        name: details.name,
        username: details.username,
        license: details.license,
        url: details.url ?? `https://freesound.org/s/${details.id}/`,
      });
    }
  }

  const shouldWrite = input.writeFiles ?? Boolean(directory);

  if (shouldWrite) {
    const targetDir = directory ?? resolveDownloadDir();
    const recorded = await recordAttribution(targetDir, fetchedEntries);
    return {
      entries: recorded.entries,
      markdown: recorded.markdown,
      hasNonCommercial: recorded.entries.some((entry) =>
        isNonCommercialLicense(entry.license)
      ),
      creditsPath: recorded.creditsPath,
      manifestPath: recorded.manifestPath,
    };
  }

  const existing = directory ? await readAttributionManifest(directory) : [];
  const entries = mergeEntries(existing, fetchedEntries);
  const markdown = renderCreditsMarkdown(entries);
  return {
    entries,
    markdown,
    hasNonCommercial: entries.some((entry) => isNonCommercialLicense(entry.license)),
  };
}
