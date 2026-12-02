import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { buildSimilarParams, getSimilarSounds } from "../build/freesound/similar.js";
import { jsonResponse } from "./support/helpers.js";

test("buildSimilarParams sends pagination defaults", () => {
  const params = buildSimilarParams({ soundId: 5 });
  assert.equal(params.get("page"), "1");
  assert.equal(params.get("page_size"), "15");
  assert.equal(params.get("similarity_space"), null);
  assert.match(params.get("fields"), /id,name,duration/);
});

test("buildSimilarParams forwards pagination and similarity space", () => {
  const params = buildSimilarParams({
    soundId: 5,
    page: 3,
    pageSize: 10,
    similaritySpace: "freesound_classic",
  });
  assert.equal(params.get("page"), "3");
  assert.equal(params.get("page_size"), "10");
  assert.equal(params.get("similarity_space"), "freesound_classic");
});

test("buildSimilarParams validates IDs, pagination, and spaces", () => {
  const invalidInputs = [
    { soundId: 0 },
    { soundId: -3 },
    { soundId: 1.5 },
    { soundId: 5, page: 0 },
    { soundId: 5, pageSize: 151 },
    { soundId: 5, similaritySpace: "not-a-space" },
  ];

  for (const input of invalidInputs) {
    assert.throws(() => buildSimilarParams(input), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }
});

test("getSimilarSounds maps results and returns pagination metadata", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      assert.equal(parsed.pathname, "/apiv2/sounds/5/similar/");
      assert.equal(parsed.searchParams.get("page"), "2");
      assert.equal(parsed.searchParams.get("similarity_space"), "laion_clap");
      return jsonResponse({
        count: 31,
        results: [
          {
            id: 9,
            name: "Rain on leaves",
            duration: 4.2,
            license: "Creative Commons 0",
            score: 0.91,
            previews: { "preview-hq-mp3": "https://cdn.example/9.mp3" },
          },
        ],
      });
    },
  });

  const result = await getSimilarSounds(
    { soundId: 5, page: 2, pageSize: 10, similaritySpace: "laion_clap" },
    client
  );

  assert.deepEqual(result, {
    count: 31,
    page: 2,
    pageSize: 10,
    totalPages: 4,
    results: [
      {
        id: 9,
        name: "Rain on leaves",
        duration: 4.2,
        license: "Creative Commons 0",
        preview: "https://cdn.example/9.mp3",
        score: 0.91,
      },
    ],
  });
});

test("getSimilarSounds throws NOT_FOUND when empty results correspond to a missing reference sound", async () => {
  const paths = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      paths.push(parsed.pathname);
      if (parsed.pathname === "/apiv2/sounds/999999999/similar/") {
        return jsonResponse({ count: 0, results: [] });
      }
      if (parsed.pathname === "/apiv2/sounds/999999999/") {
        assert.equal(parsed.searchParams.get("fields"), "id");
        return jsonResponse({ detail: "Not found." }, { status: 404 });
      }
      return new Response("", { status: 404 });
    },
  });

  await assert.rejects(
    getSimilarSounds({ soundId: 999999999 }, client),
    (error) => {
      assert.equal(error.code, "NOT_FOUND");
      assert.equal(error.status, 404);
      return true;
    }
  );
  assert.deepEqual(paths, [
    "/apiv2/sounds/999999999/similar/",
    "/apiv2/sounds/999999999/",
  ]);
});

test("getSimilarSounds returns empty result when reference sound exists but has no similar sounds", async () => {
  const paths = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      paths.push(parsed.pathname);
      if (parsed.pathname === "/apiv2/sounds/42/similar/") {
        return jsonResponse({ count: 0, results: [] });
      }
      if (parsed.pathname === "/apiv2/sounds/42/") {
        return jsonResponse({ id: 42 });
      }
      return new Response("", { status: 404 });
    },
  });

  const result = await getSimilarSounds({ soundId: 42 }, client);
  assert.deepEqual(result, {
    count: 0,
    page: 1,
    pageSize: 15,
    totalPages: 0,
    results: [],
  });
  assert.deepEqual(paths, ["/apiv2/sounds/42/similar/", "/apiv2/sounds/42/"]);
});

test("getSimilarSounds skips reference check on empty trailing page when count > 0", async () => {
  const paths = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      paths.push(parsed.pathname);
      return jsonResponse({ count: 5, results: [] });
    },
  });

  const result = await getSimilarSounds({ soundId: 42, page: 3, pageSize: 5 }, client);
  assert.equal(result.count, 5);
  assert.equal(result.totalPages, 1);
  assert.deepEqual(result.results, []);
  assert.deepEqual(paths, ["/apiv2/sounds/42/similar/"]);
});

test("getSimilarSounds rejects malformed payloads", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => jsonResponse({ results: null }),
  });

  await assert.rejects(getSimilarSounds({ soundId: 5 }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });
});
