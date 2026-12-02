import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  ANALYSIS_FIELDS,
  getSoundAnalysis,
  toSoundAnalysis,
} from "../build/freesound/analysis.js";
import { jsonResponse } from "./support/helpers.js";

test("getSoundAnalysis requests flat descriptor fields and maps acoustic descriptors", async () => {
  let requestedFields;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      assert.equal(parsed.pathname, "/apiv2/sounds/88/");
      requestedFields = parsed.searchParams.get("fields");
      return jsonResponse({
        id: 88,
        name: "Synth Loop 120",
        duration: 8.0,
        bpm: 120,
        bpm_confidence: 0.94,
        tonality: "A minor",
        tonality_confidence: 0.85,
        note_name: "A3",
        note_midi: 57,
        pitch: 220,
        note_confidence: 0.78,
        loudness: -14.2,
        dynamic_range: 6.5,
        loopable: true,
        single_event: false,
        brightness: 62.3,
        warmth: 48.1,
        hardness: 35.0,
        depth: 54.4,
        roughness: 21.2,
        boominess: 40.5,
        sharpness: 33.7,
        reverbness: true,
      });
    },
  });

  const analysis = await getSoundAnalysis(88, client);
  assert.equal(requestedFields, ANALYSIS_FIELDS);
  assert.equal(ANALYSIS_FIELDS.includes("ac_analysis"), false);
  assert.match(ANALYSIS_FIELDS, /\bbpm\b/);
  assert.match(ANALYSIS_FIELDS, /\bloopable\b/);
  assert.match(ANALYSIS_FIELDS, /\breverbness\b/);
  assert.match(ANALYSIS_FIELDS, /\bpitch\b/);
  assert.deepEqual(analysis, {
    soundId: 88,
    name: "Synth Loop 120",
    duration: 8.0,
    available: true,
    tempo: 120,
    tempoConfidence: 0.94,
    tonality: "A minor",
    tonalityConfidence: 0.85,
    noteName: "A3",
    noteMidi: 57,
    noteFrequency: 220,
    noteConfidence: 0.78,
    loudness: -14.2,
    dynamicRange: 6.5,
    loop: true,
    singleEvent: false,
    brightness: 62.3,
    warmth: 48.1,
    hardness: 35.0,
    depth: 54.4,
    roughness: 21.2,
    boominess: 40.5,
    sharpness: 33.7,
    reverb: true,
  });
});

test("getSoundAnalysis marks available: true when bpm is null but other descriptors exist", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({
        id: 467177,
        name: "Ambience Field",
        duration: 45.2,
        bpm: null,
        bpm_confidence: null,
        loudness: -18.035,
        loopable: false,
        brightness: 0,
      }),
  });

  const analysis = await getSoundAnalysis(467177, client);
  assert.deepEqual(analysis, {
    soundId: 467177,
    name: "Ambience Field",
    duration: 45.2,
    available: true,
    loudness: -18.035,
    loop: false,
    brightness: 0,
  });
});

test("getSoundAnalysis reports available: false when all descriptor fields are absent or null", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({
        id: 89,
        name: "Short Click",
        duration: 0.05,
        bpm: null,
        loudness: null,
        loopable: null,
        reverbness: null,
      }),
  });

  const analysis = await getSoundAnalysis(89, client);
  assert.deepEqual(analysis, {
    soundId: 89,
    name: "Short Click",
    duration: 0.05,
    available: false,
  });
});

test("toSoundAnalysis ignores non-finite, empty, and wrong-typed descriptor values", () => {
  const analysis = toSoundAnalysis({
    id: 90,
    name: null,
    duration: Number.NaN,
    bpm: Number.POSITIVE_INFINITY,
    tonality: "",
    note_name: "",
    pitch: "440",
    loopable: "true",
    reverbness: 1,
    loudness: Number.NaN,
  });
  assert.deepEqual(analysis, {
    soundId: 90,
    name: "",
    duration: 0,
    available: false,
  });
});

test("getSoundAnalysis rejects invalid sound IDs, malformed payloads, and upstream 404", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/apiv2/sounds/999/") {
        return jsonResponse({ detail: "Not found" }, { status: 404 });
      }
      return jsonResponse({ name: "missing id" });
    },
  });

  for (const invalidId of [0, -5, 1.5, Number.NaN]) {
    await assert.rejects(getSoundAnalysis(invalidId, client), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }

  await assert.rejects(getSoundAnalysis(1, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });

  await assert.rejects(getSoundAnalysis(999, client), (error) => {
    assert.equal(error.code, "NOT_FOUND");
    return true;
  });
});
