import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  buildFilter,
  buildSearchParams,
  quoteFilterValue,
  searchSounds,
  toSolrRating,
} from "../build/freesound/search.js";
import { jsonResponse } from "./support/helpers.js";

test("buildSearchParams sends pagination defaults", () => {
  const params = buildSearchParams({ query: "rain forest" });
  assert.equal(params.get("query"), "rain forest");
  assert.equal(
    params.get("fields"),
    "id,name,duration,license,previews,username,tags,type,channels,samplerate,filesize,num_downloads,avg_rating,score"
  );
  assert.equal(params.get("page"), "1");
  assert.equal(params.get("page_size"), "15");
  assert.equal(params.get("sort"), "score");
  assert.equal(params.get("filter"), null);
  assert.equal(params.get("group_by_pack"), null);
});

test("buildSearchParams forwards pagination, sorting, and pack grouping", () => {
  const params = buildSearchParams({
    query: "rain",
    page: 2,
    pageSize: 50,
    sort: "duration_desc",
    groupByPack: true,
  });

  assert.equal(params.get("page"), "2");
  assert.equal(params.get("page_size"), "50");
  assert.equal(params.get("sort"), "duration_desc");
  assert.equal(params.get("group_by_pack"), "1");
});

test("combines every condition into one filter parameter", () => {
  const params = buildSearchParams({
    query: "rain",
    minDuration: 1.5,
    maxDuration: 30,
    license: "Creative Commons 0",
    tags: ["nature", "rain forest"],
    type: "wav",
    category: "Nature sounds",
    username: "alice",
  });

  assert.deepEqual(params.getAll("filter"), [
    'duration:[1.5 TO 30] license:"Creative Commons 0" tag:nature tag:"rain forest" type:wav category:"Nature sounds" username:alice',
  ]);
});

test("buildFilter supports open-ended duration ranges", () => {
  assert.equal(buildFilter({ query: "rain", minDuration: 5 }), "duration:[5 TO *]");
  assert.equal(buildFilter({ query: "rain", maxDuration: 30 }), "duration:[* TO 30]");
});

test("buildFilter supports technical, acoustic, and raw filters", () => {
  assert.equal(
    buildFilter({
      query: "drums",
      excludeTags: ["speech", "human voice"],
      channels: 2,
      minSamplerate: 48000,
      minRating: 4,
      minDownloads: 50,
      minTempo: 110,
      maxTempo: 130,
      tonality: "C major",
      loop: true,
      singleEvent: false,
      isGeotagged: true,
      rawFilter: "bitdepth:24",
    }),
    '-tag:speech -tag:"human voice" channels:2 samplerate:[48000 TO *] avg_rating:[8 TO *] num_downloads:[50 TO *] bpm:[110 TO 130] tonality:"C major" loopable:true single_event:false is_geotagged:true bitdepth:24'
  );
  assert.equal(buildFilter({ query: "synth", minTempo: 90 }), "bpm:[90 TO *]");
  assert.equal(buildFilter({ query: "synth", maxTempo: 140 }), "bpm:[* TO 140]");
});

test("scales minRating from 0-5 to Freesound's 0-10 Solr index and stabilizes rating_asc", () => {
  assert.equal(toSolrRating(0), 0);
  assert.equal(toSolrRating(0.5), 1);
  assert.equal(toSolrRating(4.15), 8.3);
  assert.equal(toSolrRating(4.5), 9);
  assert.equal(toSolrRating(5), 10);

  assert.equal(
    buildFilter({ query: "ambience", minRating: 4.5, sort: "rating_asc" }),
    "avg_rating:[9 TO *]"
  );
  assert.equal(
    buildFilter({ query: "ambience", minRating: 0, sort: "rating_asc" }),
    "avg_rating:[0 TO *]"
  );
  assert.equal(
    buildFilter({ query: "ambience", minRating: 5, sort: "rating_desc" }),
    "avg_rating:[10 TO *]"
  );

  // Without minRating, rating_asc excludes 0-indexed unrated/under-threshold sounds
  assert.equal(
    buildFilter({ query: "ambience", sort: "rating_asc" }),
    "avg_rating:[0.01 TO *]"
  );
  // Explicit rawFilter avg_rating is respected without injecting a second avg_rating clause
  assert.equal(
    buildFilter({
      query: "ambience",
      sort: "rating_asc",
      rawFilter: "avg_rating:[2 TO 8]",
    }),
    "avg_rating:[2 TO 8]"
  );
  // rating_desc does not inject a synthetic min rating filter
  assert.equal(buildFilter({ query: "ambience", sort: "rating_desc" }), undefined);

  const params = buildSearchParams({ query: "ambience", sort: "rating_asc" });
  assert.equal(params.get("sort"), "rating_asc");
  assert.equal(params.get("filter"), "avg_rating:[0.01 TO *]");
});

test("quotes only filter values that need it", () => {
  assert.equal(quoteFilterValue("Attribution"), "Attribution");
  assert.equal(quoteFilterValue("rain_forest-01"), "rain_forest-01");
  assert.equal(quoteFilterValue("Attribution NonCommercial"), '"Attribution NonCommercial"');
  assert.equal(quoteFilterValue('say "hi"'), '"say \\"hi\\""');
  assert.throws(() => quoteFilterValue("   "), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
});

test("buildFilter returns undefined when nothing is filtered", () => {
  assert.equal(buildFilter({ query: "rain" }), undefined);
  assert.equal(buildFilter({ query: "rain", license: "   " }), undefined);
  assert.equal(buildFilter({ query: "rain", tags: ["  "] }), undefined);
});

test("rejects invalid pagination, sorting, and durations", () => {
  const invalidInputs = [
    { query: "rain", page: 0 },
    { query: "rain", page: 1.5 },
    { query: "rain", pageSize: 0 },
    { query: "rain", pageSize: 151 },
    { query: "rain", sort: "loudest" },
    { query: "rain", minDuration: -1 },
    { query: "rain", maxDuration: 0 },
    { query: "rain", minDuration: 10, maxDuration: 5 },
    { query: "rain", channels: 0 },
    { query: "rain", channels: 9 },
    { query: "rain", minSamplerate: 0 },
    { query: "rain", minRating: -0.5 },
    { query: "rain", minRating: 5.5 },
    { query: "rain", minDownloads: -1 },
    { query: "rain", minTempo: -10 },
    { query: "rain", maxTempo: 0 },
    { query: "rain", minTempo: 140, maxTempo: 120 },
  ];

  for (const input of invalidInputs) {
    assert.throws(() => buildSearchParams(input), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }
});

test("searchSounds maps results and returns pagination metadata", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      assert.match(parsed.pathname, /\/search\/text\/$/);
      assert.equal(
        parsed.searchParams.get("filter"),
        'duration:[1 TO 30] license:"Creative Commons 0" tag:nature'
      );
      return jsonResponse({
        count: 42,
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
            username: "alice",
            tags: ["nature", "rain"],
            type: "wav",
            channels: 2,
            samplerate: 44100,
            filesize: 1234,
            num_downloads: 99,
            avg_rating: 4.5,
            score: 0.87,
          },
        ],
      });
    },
  });

  const result = await searchSounds(
    {
      query: "rain",
      minDuration: 1,
      maxDuration: 30,
      license: "Creative Commons 0",
      tags: ["nature"],
    },
    client
  );

  assert.deepEqual(result, {
    count: 42,
    page: 1,
    pageSize: 15,
    totalPages: 3,
    results: [
      {
        id: 1,
        name: "Rain",
        duration: 3.5,
        license: "Creative Commons 0",
        preview: "https://cdn.example/1-hq.mp3",
        username: "alice",
        tags: ["nature", "rain"],
        type: "wav",
        channels: 2,
        samplerate: 44100,
        filesize: 1234,
        downloads: 99,
        rating: 4.5,
        score: 0.87,
      },
    ],
  });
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

  const result = await searchSounds({ query: "wind" }, client);
  assert.equal(result.count, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(result.results[0].preview, "https://cdn.example/2.ogg");
  assert.equal(result.results[0].duration, 0);
  assert.equal(result.results[0].license, "");
  assert.equal("username" in result.results[0], false);
  assert.equal("tags" in result.results[0], false);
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

test("validates boundary filter values, whitespace trimming, non-finite rejections, and preview fallback order", () => {
  // Valid inclusive boundaries: 0 duration/tempo/downloads, equal min/max, channels 1 & 8, pageSize 1 & 150
  const boundaryParams = buildSearchParams({
    query: "   ",
    page: 1,
    pageSize: 150,
    minDuration: 0,
    maxDuration: 10,
    channels: 1,
    minDownloads: 0,
    minTempo: 0,
    maxTempo: 120,
    tags: ["  rain  ", "", "   "],
    excludeTags: ["  voice  ", "  "],
  });
  assert.equal(boundaryParams.get("query"), "");
  assert.equal(boundaryParams.get("page_size"), "150");
  assert.equal(
    boundaryParams.get("filter"),
    "duration:[0 TO 10] tag:rain -tag:voice channels:1 num_downloads:[0 TO *] bpm:[0 TO 120]"
  );

  assert.equal(
    buildFilter({
      query: "",
      minDuration: 5,
      maxDuration: 5,
      minTempo: 120,
      maxTempo: 120,
      channels: 8,
    }),
    "duration:[5 TO 5] channels:8 bpm:[120 TO 120]"
  );

  // Non-finite and fractional boundary rejections
  for (const invalidInput of [
    { query: "rain", minDuration: Number.NaN },
    { query: "rain", maxDuration: Number.POSITIVE_INFINITY },
    { query: "rain", channels: 1.5 },
    { query: "rain", minSamplerate: 44100.5 },
    { query: "rain", minRating: Number.NaN },
    { query: "rain", minDownloads: 1.5 },
    { query: "rain", minTempo: Number.NaN },
    { query: "rain", maxTempo: Number.POSITIVE_INFINITY },
  ]) {
    assert.throws(() => buildSearchParams(invalidInput), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }
});
