import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { getRawSound } from "./sounds.js";
import type { RawSound, SoundAnalysis } from "./types.js";

const ANALYSIS_DESCRIPTOR_FIELDS = [
  "bpm",
  "bpm_confidence",
  "tonality",
  "tonality_confidence",
  "note_name",
  "note_midi",
  "pitch",
  "note_confidence",
  "loudness",
  "dynamic_range",
  "loopable",
  "single_event",
  "brightness",
  "warmth",
  "hardness",
  "depth",
  "roughness",
  "boominess",
  "sharpness",
  "reverbness",
] as const;

export const ANALYSIS_FIELDS = [
  "id",
  "name",
  "duration",
  ...ANALYSIS_DESCRIPTOR_FIELDS,
].join(",");

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function booleanOrUndefined(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export function toSoundAnalysis(item: RawSound): SoundAnalysis {
  const analysis: SoundAnalysis = {
    soundId: item.id,
    name: stringOrUndefined(item.name) ?? "",
    duration: numberOrUndefined(item.duration) ?? 0,
    available: false,
  };

  let hasDescriptor = false;

  const tempo = numberOrUndefined(item.bpm);
  if (tempo !== undefined) {
    analysis.tempo = tempo;
    hasDescriptor = true;
  }
  const tempoConfidence = numberOrUndefined(item.bpm_confidence);
  if (tempoConfidence !== undefined) {
    analysis.tempoConfidence = tempoConfidence;
    hasDescriptor = true;
  }
  const tonality = stringOrUndefined(item.tonality);
  if (tonality) {
    analysis.tonality = tonality;
    hasDescriptor = true;
  }
  const tonalityConfidence = numberOrUndefined(item.tonality_confidence);
  if (tonalityConfidence !== undefined) {
    analysis.tonalityConfidence = tonalityConfidence;
    hasDescriptor = true;
  }
  const noteName = stringOrUndefined(item.note_name);
  if (noteName) {
    analysis.noteName = noteName;
    hasDescriptor = true;
  }
  const noteMidi = numberOrUndefined(item.note_midi);
  if (noteMidi !== undefined) {
    analysis.noteMidi = noteMidi;
    hasDescriptor = true;
  }
  const noteFrequency = numberOrUndefined(item.pitch);
  if (noteFrequency !== undefined) {
    analysis.noteFrequency = noteFrequency;
    hasDescriptor = true;
  }
  const noteConfidence = numberOrUndefined(item.note_confidence);
  if (noteConfidence !== undefined) {
    analysis.noteConfidence = noteConfidence;
    hasDescriptor = true;
  }
  const loudness = numberOrUndefined(item.loudness);
  if (loudness !== undefined) {
    analysis.loudness = loudness;
    hasDescriptor = true;
  }
  const dynamicRange = numberOrUndefined(item.dynamic_range);
  if (dynamicRange !== undefined) {
    analysis.dynamicRange = dynamicRange;
    hasDescriptor = true;
  }
  const loop = booleanOrUndefined(item.loopable);
  if (loop !== undefined) {
    analysis.loop = loop;
    hasDescriptor = true;
  }
  const singleEvent = booleanOrUndefined(item.single_event);
  if (singleEvent !== undefined) {
    analysis.singleEvent = singleEvent;
    hasDescriptor = true;
  }
  const brightness = numberOrUndefined(item.brightness);
  if (brightness !== undefined) {
    analysis.brightness = brightness;
    hasDescriptor = true;
  }
  const warmth = numberOrUndefined(item.warmth);
  if (warmth !== undefined) {
    analysis.warmth = warmth;
    hasDescriptor = true;
  }
  const hardness = numberOrUndefined(item.hardness);
  if (hardness !== undefined) {
    analysis.hardness = hardness;
    hasDescriptor = true;
  }
  const depth = numberOrUndefined(item.depth);
  if (depth !== undefined) {
    analysis.depth = depth;
    hasDescriptor = true;
  }
  const roughness = numberOrUndefined(item.roughness);
  if (roughness !== undefined) {
    analysis.roughness = roughness;
    hasDescriptor = true;
  }
  const boominess = numberOrUndefined(item.boominess);
  if (boominess !== undefined) {
    analysis.boominess = boominess;
    hasDescriptor = true;
  }
  const sharpness = numberOrUndefined(item.sharpness);
  if (sharpness !== undefined) {
    analysis.sharpness = sharpness;
    hasDescriptor = true;
  }
  const reverb = booleanOrUndefined(item.reverbness);
  if (reverb !== undefined) {
    analysis.reverb = reverb;
    hasDescriptor = true;
  }

  analysis.available = hasDescriptor;
  return analysis;
}

export async function getSoundAnalysis(
  soundId: number,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<SoundAnalysis> {
  const sound = await getRawSound(soundId, client, ANALYSIS_FIELDS, options);
  if (!sound || typeof sound.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected sound response.", {
      code: "INVALID_RESPONSE",
    });
  }
  return toSoundAnalysis(sound);
}
