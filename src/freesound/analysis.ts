import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { getRawSound } from "./sounds.js";
import type { RawAcAnalysis, RawSound, SoundAnalysis } from "./types.js";

export const ANALYSIS_FIELDS = "id,name,duration,ac_analysis";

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
  const raw =
    item.ac_analysis && typeof item.ac_analysis === "object"
      ? (item.ac_analysis as RawAcAnalysis)
      : undefined;

  const analysis: SoundAnalysis = {
    soundId: item.id,
    name: stringOrUndefined(item.name) ?? "",
    duration: numberOrUndefined(item.duration) ?? 0,
    available: raw !== undefined && Object.keys(raw).length > 0,
  };

  if (!raw) {
    return analysis;
  }

  const tempo = numberOrUndefined(raw.ac_tempo);
  if (tempo !== undefined) {
    analysis.tempo = tempo;
  }
  const tempoConfidence = numberOrUndefined(raw.ac_tempo_confidence);
  if (tempoConfidence !== undefined) {
    analysis.tempoConfidence = tempoConfidence;
  }
  const tonality = stringOrUndefined(raw.ac_tonality);
  if (tonality) {
    analysis.tonality = tonality;
  }
  const tonalityConfidence = numberOrUndefined(raw.ac_tonality_confidence);
  if (tonalityConfidence !== undefined) {
    analysis.tonalityConfidence = tonalityConfidence;
  }
  const noteName = stringOrUndefined(raw.ac_note_name);
  if (noteName) {
    analysis.noteName = noteName;
  }
  const noteMidi = numberOrUndefined(raw.ac_note_midi);
  if (noteMidi !== undefined) {
    analysis.noteMidi = noteMidi;
  }
  const noteFrequency = numberOrUndefined(raw.ac_note_frequency);
  if (noteFrequency !== undefined) {
    analysis.noteFrequency = noteFrequency;
  }
  const noteConfidence = numberOrUndefined(raw.ac_note_confidence);
  if (noteConfidence !== undefined) {
    analysis.noteConfidence = noteConfidence;
  }
  const loudness = numberOrUndefined(raw.ac_loudness);
  if (loudness !== undefined) {
    analysis.loudness = loudness;
  }
  const dynamicRange = numberOrUndefined(raw.ac_dynamic_range);
  if (dynamicRange !== undefined) {
    analysis.dynamicRange = dynamicRange;
  }
  const loop = booleanOrUndefined(raw.ac_loop);
  if (loop !== undefined) {
    analysis.loop = loop;
  }
  const singleEvent = booleanOrUndefined(raw.ac_single_event);
  if (singleEvent !== undefined) {
    analysis.singleEvent = singleEvent;
  }
  const brightness = numberOrUndefined(raw.ac_brightness);
  if (brightness !== undefined) {
    analysis.brightness = brightness;
  }
  const warmth = numberOrUndefined(raw.ac_warmth);
  if (warmth !== undefined) {
    analysis.warmth = warmth;
  }
  const hardness = numberOrUndefined(raw.ac_hardness);
  if (hardness !== undefined) {
    analysis.hardness = hardness;
  }
  const depth = numberOrUndefined(raw.ac_depth);
  if (depth !== undefined) {
    analysis.depth = depth;
  }
  const roughness = numberOrUndefined(raw.ac_roughness);
  if (roughness !== undefined) {
    analysis.roughness = roughness;
  }
  const boominess = numberOrUndefined(raw.ac_boominess);
  if (boominess !== undefined) {
    analysis.boominess = boominess;
  }
  const sharpness = numberOrUndefined(raw.ac_sharpness);
  if (sharpness !== undefined) {
    analysis.sharpness = sharpness;
  }
  const reverb = booleanOrUndefined(raw.ac_reverb);
  if (reverb !== undefined) {
    analysis.reverb = reverb;
  }

  return analysis;
}

export async function getSoundAnalysis(
  soundId: number,
  client: FreesoundClient = defaultClient
): Promise<SoundAnalysis> {
  const sound = await getRawSound(soundId, client, ANALYSIS_FIELDS);
  if (!sound || typeof sound.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected sound response.", {
      code: "INVALID_RESPONSE",
    });
  }
  return toSoundAnalysis(sound);
}
