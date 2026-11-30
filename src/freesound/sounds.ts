import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import type { AudioQuality, DownloadSoundInput, RawSound } from "./types.js";

const DEFAULT_DOWNLOAD_DIR = path.join(os.homedir(), ".freesound-mcp", "downloads");

export async function getRawSound(
  soundId: number,
  client: FreesoundClient = defaultClient
): Promise<RawSound> {
  if (!Number.isInteger(soundId) || soundId <= 0) {
    throw new FreesoundError("soundId must be a positive integer.", {
      code: "INVALID_INPUT",
    });
  }
  return client.getJson<RawSound>(`/sounds/${soundId}/`);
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
