import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { ANALYSIS_FIELDS, getSoundAnalysis } from "../build/freesound/analysis.js";
import { jsonResponse } from "./support/helpers.js";

test("getSoundAnalysis requests ac_analysis and maps acoustic descriptors", async () => {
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
        ac_analysis: {
          ac_tempo: 120,
          ac_tempo_confidence: 0.94,
          ac_tonality: "A minor",
          ac_tonality_confidence: 0.85,
          ac_note_name: "A3",
          ac_note_midi: 57,
          ac_note_frequency: 220,
          ac_note_confidence: 0.78,
          ac_loudness: -14.2,
          ac_dynamic_range: 6.5,
          ac_loop: true,
          ac_single_event: false,
          ac_brightness: 62.3,
          ac_warmth: 48.1,
          ac_hardness: 35.0,
          ac_depth: 54.4,
          ac_roughness: 21.2,
          ac_boominess: 40.5,
          ac_sharpness: 33.7,
          ac_reverb: true,
        },
      });
    },
  });

  const analysis = await getSoundAnalysis(88, client);
  assert.equal(requestedFields, ANALYSIS_FIELDS);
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

test("getSoundAnalysis reports available: false when ac_analysis is absent", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({
        id: 89,
        name: "Short Click",
        duration: 0.05,
        ac_analysis: null,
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

test("getSoundAnalysis rejects invalid sound IDs", async () => {
  const client = new FreesoundClient({ apiKey: "key" });
  await assert.rejects(getSoundAnalysis(-5, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
});
