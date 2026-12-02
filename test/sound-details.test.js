import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { DETAIL_FIELDS, getSound } from "../build/freesound/sounds.js";
import { jsonResponse } from "./support/helpers.js";

const RAW_SOUND = {
  id: 123,
  name: "Rain",
  description: "Heavy rain on a roof",
  tags: ["rain", "nature"],
  license: "Attribution",
  username: "alice",
  duration: 12.3,
  type: "wav",
  channels: 2,
  samplerate: 44100,
  filesize: 1024,
  bitrate: 1411,
  bitdepth: 16,
  created: "2020-01-01T00:00:00",
  url: "https://freesound.org/s/123/",
  download: "https://freesound.org/apiv2/sounds/123/download/",
  previews: {
    "preview-hq-mp3": "https://cdn.example/123-hq.mp3",
    "preview-lq-mp3": "https://cdn.example/123-lq.mp3",
    "preview-hq-ogg": "https://cdn.example/123-hq.ogg",
    "preview-lq-ogg": "https://cdn.example/123-lq.ogg",
  },
  images: {
    waveform_l: "https://cdn.example/123-wave.png",
    spectral_m: "https://cdn.example/123-spectral.png",
  },
  num_downloads: 5,
  avg_rating: 4.2,
  num_ratings: 3,
  num_comments: 1,
  category: "Nature sounds",
  subcategory: "Rain",
  pack: "https://freesound.org/apiv2/packs/1/",
  gen_ai_preference: "no-gen-ai",
};

test("getSound requests detail fields and maps the response", async () => {
  let requestedFields;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      assert.match(parsed.pathname, /\/sounds\/123\/$/);
      requestedFields = parsed.searchParams.get("fields");
      return jsonResponse(RAW_SOUND);
    },
  });

  const details = await getSound(123, client);
  assert.equal(requestedFields, DETAIL_FIELDS);
  assert.deepEqual(details, {
    id: 123,
    name: "Rain",
    description: "Heavy rain on a roof",
    tags: ["rain", "nature"],
    license: "Attribution",
    username: "alice",
    duration: 12.3,
    type: "wav",
    channels: 2,
    samplerate: 44100,
    filesize: 1024,
    bitrate: 1411,
    bitdepth: 16,
    created: "2020-01-01T00:00:00",
    url: "https://freesound.org/s/123/",
    downloadUrl: "https://freesound.org/apiv2/sounds/123/download/",
    previewHqMp3: "https://cdn.example/123-hq.mp3",
    previewLqMp3: "https://cdn.example/123-lq.mp3",
    previewHqOgg: "https://cdn.example/123-hq.ogg",
    previewLqOgg: "https://cdn.example/123-lq.ogg",
    waveformUrl: "https://cdn.example/123-wave.png",
    spectrogramUrl: "https://cdn.example/123-spectral.png",
    downloads: 5,
    rating: 4.2,
    numRatings: 3,
    numComments: 1,
    category: "Nature sounds",
    subcategory: "Rain",
    pack: "https://freesound.org/apiv2/packs/1/",
    packId: 1,
    genAiPreference: "no-gen-ai",
  });
});

test("getSound omits optional fields that the API does not return", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => jsonResponse({ id: 1 }),
  });

  const details = await getSound(1, client);
  assert.deepEqual(details, {
    id: 1,
    name: "",
    description: "",
    tags: [],
    license: "",
    username: "",
    duration: 0,
  });
});


test("getSound ignores null and non-numeric optional fields", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({
        id: 2,
        name: null,
        description: null,
        tags: null,
        license: null,
        username: null,
        duration: null,
        type: null,
        channels: null,
        samplerate: "44100",
        filesize: null,
        bitrate: null,
        bitdepth: null,
        created: null,
        url: null,
        download: null,
        previews: null,
        images: null,
        num_downloads: null,
        avg_rating: null,
        num_ratings: null,
        num_comments: null,
        pack: null,
        gen_ai_preference: null,
      }),
  });

  const details = await getSound(2, client);
  assert.deepEqual(details, {
    id: 2,
    name: "",
    description: "",
    tags: [],
    license: "",
    username: "",
    duration: 0,
  });
});

test("getSound rejects invalid IDs before calling the API", async () => {
  let called = false;
  const client = new FreesoundClient({
    apiKey: "key",
    fetchImpl: async () => {
      called = true;
      return jsonResponse({});
    },
  });

  await assert.rejects(getSound(-1, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
  assert.equal(called, false);
});

test("getSound rejects malformed responses", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => jsonResponse({ name: "missing id" }),
  });

  await assert.rejects(getSound(1, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });
});

test("getSound handles image fallbacks, non-string tags, unparseable pack URLs, 404, and abort", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/apiv2/sounds/77/") {
        return jsonResponse({
          id: 77,
          name: "Mixed",
          tags: ["rain", 123, null, "forest"],
          images: {
            waveform_m: "https://cdn.example/77-wave-m.png",
            spectral_l: "https://cdn.example/77-spec-l.png",
            spectral_m: "https://cdn.example/77-spec-m.png",
          },
          pack: "https://freesound.org/apiv2/packs/not-numeric/",
        });
      }
      return jsonResponse({ detail: "Not found" }, { status: 404 });
    },
  });

  const details = await getSound(77, client);
  assert.deepEqual(details.tags, ["rain", "forest"]);
  assert.equal(details.waveformUrl, "https://cdn.example/77-wave-m.png");
  assert.equal(details.spectrogramUrl, "https://cdn.example/77-spec-l.png");
  assert.equal(details.pack, "https://freesound.org/apiv2/packs/not-numeric/");
  assert.equal("packId" in details, false);

  for (const invalidId of [0, 1.5, Number.NaN]) {
    await assert.rejects(getSound(invalidId, client), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }

  await assert.rejects(getSound(404, client), (error) => {
    assert.equal(error.code, "NOT_FOUND");
    return true;
  });

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(getSound(77, client, { signal: controller.signal }), (error) => {
    assert.equal(error.code, "ABORTED");
    return true;
  });
});
