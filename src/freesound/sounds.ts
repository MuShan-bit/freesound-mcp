import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { parsePackIdFromUrl } from "./packs.js";
import {
  AUDIO_QUALITIES,
  type AudioQuality,
  type DownloadResult,
  type DownloadSoundInput,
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
  fields?: string
): Promise<RawSound> {
  assertSoundId(soundId);
  return client.getJson<RawSound>(
    `/sounds/${soundId}/`,
    fields ? { params: new URLSearchParams({ fields }) } : {}
  );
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
  client: FreesoundClient = defaultClient
): Promise<SoundDetails> {
  const sound = await getRawSound(soundId, client, DETAIL_FIELDS);
  if (!sound || typeof sound.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected sound response.", {
      code: "INVALID_RESPONSE",
    });
  }
  return toSoundDetails(sound);
}

/**
 * Pick the best preview URL for the requested quality, falling back to the
 * other quality (and then to OGG) when a format is unavailable.
 */
export function pickPreviewUrl(
  sound: RawSound,
  quality: Exclude<AudioQuality, "original">
): string | undefined {
  const previews = sound.previews ?? {};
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

export async function downloadSound(
  input: DownloadSoundInput,
  client: FreesoundClient = defaultClient
): Promise<DownloadResult> {
  const quality = input.quality ?? "lq";
  if (!(AUDIO_QUALITIES as readonly string[]).includes(quality)) {
    throw new FreesoundError(
      `quality must be one of: ${AUDIO_QUALITIES.join(", ")}.`,
      { code: "INVALID_INPUT" }
    );
  }

  const sound = await getRawSound(input.soundId, client, DETAIL_FIELDS);
  if (!sound || typeof sound.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected sound response.", {
      code: "INVALID_RESPONSE",
    });
  }

  let sourceUrl: string;
  let response: Response;
  let format: string;

  if (quality === "original") {
    sourceUrl =
      sound.download ?? `${client.baseUrl}/sounds/${input.soundId}/download/`;
    response = await client.fetch(sourceUrl, { auth: "oauth" });
    format =
      normalizeFormat(sound.type) ??
      formatFromContentType(response.headers.get("content-type")) ??
      "bin";
  } else {
    const previewUrl = pickPreviewUrl(sound, quality);
    if (!previewUrl) {
      throw new FreesoundError(
        `Sound ${input.soundId} does not expose a downloadable preview.`,
        { code: "DOWNLOAD_FAILED" }
      );
    }
    sourceUrl = previewUrl;
    response = await client.fetch(previewUrl, { auth: "none" });
    format = extensionFromUrl(response.url || previewUrl, "mp3");
  }

  const directory = resolveDownloadDir(input.downloadDir);
  await fs.promises.mkdir(directory, { recursive: true });

  const filename = buildDownloadFilename({
    soundId: input.soundId,
    name: sound.name ?? "",
    quality,
    format,
    filename: input.filename,
  });
  const filePath = path.join(directory, filename);
  const tempPath = path.join(
    directory,
    `.${filename}.${process.pid}-${Date.now()}.part`
  );

  if (!response.body) {
    throw new FreesoundError("Freesound returned an empty audio response.", {
      code: "DOWNLOAD_FAILED",
    });
  }

  try {
    await pipeline(
      Readable.fromWeb(
        response.body as unknown as import("node:stream/web").ReadableStream
      ),
      fs.createWriteStream(tempPath)
    );
    await fs.promises.rename(tempPath, filePath);
  } catch (error) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
    throw new FreesoundError(`Failed to save the audio file to ${filePath}.`, {
      code: "DOWNLOAD_FAILED",
      cause: error,
    });
  }

  const stats = await fs.promises.stat(filePath);
  return {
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
}
