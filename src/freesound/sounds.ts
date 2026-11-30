import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import type {
  AudioQuality,
  DownloadSoundInput,
  RawSound,
  SoundDetails,
} from "./types.js";

const DEFAULT_DOWNLOAD_DIR = path.join(os.homedir(), ".freesound-mcp", "downloads");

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
    name: item.name ?? "",
    description: item.description ?? "",
    tags: Array.isArray(item.tags)
      ? item.tags.filter((tag): tag is string => typeof tag === "string")
      : [],
    license: item.license ?? "",
    username: item.username ?? "",
    duration: item.duration ?? 0,
  };

  if (item.type) {
    details.type = item.type;
  }
  if (item.channels !== undefined) {
    details.channels = item.channels;
  }
  if (item.samplerate !== undefined) {
    details.samplerate = item.samplerate;
  }
  if (item.filesize !== undefined) {
    details.filesize = item.filesize;
  }
  if (item.bitrate !== undefined) {
    details.bitrate = item.bitrate;
  }
  if (item.bitdepth !== undefined) {
    details.bitdepth = item.bitdepth;
  }
  if (item.created) {
    details.created = item.created;
  }
  if (item.url) {
    details.url = item.url;
  }
  if (item.download) {
    details.downloadUrl = item.download;
  }

  if (previews["preview-hq-mp3"]) {
    details.previewHqMp3 = previews["preview-hq-mp3"];
  }
  if (previews["preview-lq-mp3"]) {
    details.previewLqMp3 = previews["preview-lq-mp3"];
  }
  if (previews["preview-hq-ogg"]) {
    details.previewHqOgg = previews["preview-hq-ogg"];
  }
  if (previews["preview-lq-ogg"]) {
    details.previewLqOgg = previews["preview-lq-ogg"];
  }

  const waveform = images.waveform_l ?? images.waveform_m;
  if (waveform) {
    details.waveformUrl = waveform;
  }
  const spectrogram = images.spectral_l ?? images.spectral_m;
  if (spectrogram) {
    details.spectrogramUrl = spectrogram;
  }

  if (item.num_downloads !== undefined) {
    details.downloads = item.num_downloads;
  }
  if (item.avg_rating !== undefined) {
    details.rating = item.avg_rating;
  }
  if (item.num_ratings !== undefined) {
    details.numRatings = item.num_ratings;
  }
  if (item.num_comments !== undefined) {
    details.numComments = item.num_comments;
  }
  if (item.category) {
    details.category = item.category;
  }
  if (item.subcategory) {
    details.subcategory = item.subcategory;
  }
  if (item.pack) {
    details.pack = item.pack;
  }
  if (item.gen_ai_preference) {
    details.genAiPreference = item.gen_ai_preference;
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
export function pickPreviewUrl(sound: RawSound, quality: AudioQuality): string | undefined {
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

export function resolveDownloadDir(downloadDir?: string): string {
  return downloadDir || DEFAULT_DOWNLOAD_DIR;
}

export async function downloadSound(
  input: DownloadSoundInput,
  client: FreesoundClient = defaultClient
): Promise<string> {
  const quality = input.quality ?? "lq";
  const sound = await getRawSound(input.soundId, client);
  const previewUrl = pickPreviewUrl(sound, quality);
  if (!previewUrl) {
    throw new FreesoundError(
      `Sound ${input.soundId} does not expose a downloadable preview.`,
      { code: "DOWNLOAD_FAILED" }
    );
  }

  const response = await client.fetch(previewUrl, { auth: "none" });
  const directory = resolveDownloadDir(input.downloadDir);
  fs.mkdirSync(directory, { recursive: true });

  const filePath = path.join(directory, `${input.soundId}_preview_${quality}.mp3`);
  const buffer = await response.arrayBuffer();
  fs.writeFileSync(filePath, new Uint8Array(buffer));
  return filePath;
}
