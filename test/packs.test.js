import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { getPack, parsePackIdFromUrl } from "../build/freesound/packs.js";
import { jsonResponse } from "./support/helpers.js";

test("parsePackIdFromUrl extracts integer pack IDs from Freesound URLs", () => {
  assert.equal(parsePackIdFromUrl("https://freesound.org/apiv2/packs/12345/"), 12345);
  assert.equal(parsePackIdFromUrl("https://freesound.org/people/alice/packs/98/"), 98);
  assert.equal(parsePackIdFromUrl("https://freesound.org/apiv2/packs/42?format=json"), 42);
  assert.equal(parsePackIdFromUrl("https://freesound.org/s/42/"), undefined);
  assert.equal(parsePackIdFromUrl(undefined), undefined);
});

test("getPack fetches pack metadata and paginated sounds by default", async () => {
  const requests = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      requests.push(parsed.pathname);
      if (parsed.pathname === "/apiv2/packs/77/") {
        return jsonResponse({
          id: 77,
          name: "Footsteps Pack",
          description: "Gravel and wood footsteps",
          username: "foleyartist",
          created: "2024-05-01T10:00:00",
          url: "https://freesound.org/people/foleyartist/packs/77/",
          num_sounds: 2,
          sounds: "https://example.test/apiv2/packs/77/sounds/",
          download: "https://example.test/apiv2/packs/77/download/",
        });
      }
      if (parsed.pathname === "/apiv2/packs/77/sounds/") {
        assert.equal(parsed.searchParams.get("page"), "2");
        assert.equal(parsed.searchParams.get("page_size"), "5");
        assert.ok(parsed.searchParams.get("fields"));
        return jsonResponse({
          count: 12,
          results: [
            {
              id: 501,
              name: "Gravel step 1",
              duration: 0.4,
              license: "Creative Commons 0",
              username: "foleyartist",
              previews: { "preview-hq-mp3": "https://cdn.example/501.mp3" },
            },
          ],
        });
      }
      return new Response("", { status: 404 });
    },
  });

  const pack = await getPack({ packId: 77, page: 2, pageSize: 5 }, client);
  assert.deepEqual(requests, ["/apiv2/packs/77/", "/apiv2/packs/77/sounds/"]);
  assert.equal(pack.id, 77);
  assert.equal(pack.name, "Footsteps Pack");
  assert.equal(pack.username, "foleyartist");
  assert.equal(pack.numSounds, 2);
  assert.equal(pack.downloadUrl, "https://example.test/apiv2/packs/77/download/");
  assert.equal(pack.sounds.count, 12);
  assert.equal(pack.sounds.page, 2);
  assert.equal(pack.sounds.pageSize, 5);
  assert.equal(pack.sounds.totalPages, 3);
  assert.equal(pack.sounds.results[0].id, 501);
});

test("getPack can skip fetching pack sounds when includeSounds is false", async () => {
  const requests = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      requests.push(new URL(url).pathname);
      return jsonResponse({
        id: 10,
        name: "UI Clicks",
        username: "designer",
        num_sounds: 8,
      });
    },
  });

  const pack = await getPack({ packId: 10, includeSounds: false }, client);
  assert.deepEqual(requests, ["/apiv2/packs/10/"]);
  assert.equal(pack.sounds, undefined);
});

test("getPack validates packId and rejects malformed responses", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => jsonResponse({ name: "missing id" }),
  });

  await assert.rejects(getPack({ packId: 0 }, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
  await assert.rejects(getPack({ packId: 10 }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });
});

test("parsePackIdFromUrl and getPack handle boundary IDs, pagination errors, and partial failures", async () => {
  assert.equal(parsePackIdFromUrl("https://freesound.org/apiv2/packs/0/"), undefined);
  assert.equal(parsePackIdFromUrl("https://freesound.org/apiv2/packs/abc/"), undefined);
  assert.equal(parsePackIdFromUrl(""), undefined);

  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/apiv2/packs/404/") {
        return jsonResponse({ detail: "Not found" }, { status: 404 });
      }
      if (parsed.pathname === "/apiv2/packs/50/") {
        return jsonResponse({ id: 50, name: null, username: null, num_sounds: null });
      }
      if (parsed.pathname === "/apiv2/packs/50/sounds/") {
        return jsonResponse({ results: "bad" });
      }
      return new Response("", { status: 404 });
    },
  });

  // Invalid packId and pagination inputs
  for (const badInput of [
    { packId: -1 },
    { packId: 1.5 },
    { packId: Number.NaN },
    { packId: 50, includeSounds: true, page: 0 },
    { packId: 50, includeSounds: true, pageSize: 151 },
  ]) {
    await assert.rejects(getPack(badInput, client), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }

  // Null optional fields normalize cleanly when includeSounds is false
  const minimal = await getPack({ packId: 50, includeSounds: false }, client);
  assert.deepEqual(minimal, { id: 50, name: "", username: "", numSounds: 0 });

  // Upstream 404 maps to NOT_FOUND
  await assert.rejects(getPack({ packId: 404 }, client), (error) => {
    assert.equal(error.code, "NOT_FOUND");
    return true;
  });

  // Malformed pack sounds payload maps to INVALID_RESPONSE
  await assert.rejects(getPack({ packId: 50, includeSounds: true }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });

  // Pre-aborted signal rejects with ABORTED
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(getPack({ packId: 50 }, client, { signal: controller.signal }), (error) => {
    assert.equal(error.code, "ABORTED");
    return true;
  });
});
