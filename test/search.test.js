import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { buildSearchParams, searchSounds } from "../build/freesound/search.js";
import { jsonResponse } from "./support/helpers.js";

test("buildSearchParams sends the query and requested fields", () => {
  const params = buildSearchParams({ query: "rain forest" });
  assert.equal(params.get("query"), "rain forest");
  assert.equal(params.get("fields"), "id,name,duration,previews,license");
  assert.equal(params.getAll("filter").length, 0);
});

test("buildSearchParams adds a duration filter", () => {
  const params = buildSearchParams({ query: "rain", maxDuration: 30 });
  assert.deepEqual(params.getAll("filter"), ["duration:[0 TO 30]"]);
});

test("searchSounds maps Freesound results into compact sounds", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      assert.match(url, /\/search\/text\//);
      return jsonResponse({
        count: 1,
        results: [
          {
            id: 1,
            name: "Rain",
            duration: 3.5,
            license: "Creative Commons 0",
            previews: {
              "preview-hq-mp3": "https://cdn.example/1-hq.mp3",
              "preview-lq-mp3": "https://cdn.example/1-lq.mp3",
            },
          },
        ],
      });
    },
  });

  const sounds = await searchSounds({ query: "rain" }, client);
  assert.deepEqual(sounds, [
    {
      id: 1,
      name: "Rain",
      duration: 3.5,
      license: "Creative Commons 0",
      preview: "https://cdn.example/1-hq.mp3",
    },
  ]);
});

test("searchSounds falls back to the LQ and OGG previews", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({
        results: [
          {
            id: 2,
            name: "Wind",
            previews: { "preview-lq-ogg": "https://cdn.example/2.ogg" },
          },
        ],
      }),
  });

  const sounds = await searchSounds({ query: "wind" }, client);
  assert.equal(sounds[0].preview, "https://cdn.example/2.ogg");
  assert.equal(sounds[0].duration, 0);
  assert.equal(sounds[0].license, "");
});

test("searchSounds rejects malformed payloads", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => jsonResponse({ results: "not-an-array" }),
  });

  await assert.rejects(searchSounds({ query: "rain" }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });
});
