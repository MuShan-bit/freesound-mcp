import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient } from "../build/freesound/client.js";
import { getUser } from "../build/freesound/users.js";
import { jsonResponse } from "./support/helpers.js";

test("getUser fetches creator profile and paginated packs by default", async () => {
  const requests = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      requests.push(parsed.pathname);
      if (parsed.pathname === "/apiv2/users/field_recordist/") {
        return jsonResponse({
          username: "field_recordist",
          url: "https://freesound.org/people/field_recordist/",
          about: "Recording nature ambiences",
          home_page: "https://example.com",
          date_joined: "2019-03-15T08:00:00",
          num_sounds: 120,
          num_packs: 4,
          avatar: {
            large: "https://cdn.example/avatar-l.png",
            medium: "https://cdn.example/avatar-m.png",
          },
        });
      }
      if (parsed.pathname === "/apiv2/users/field_recordist/packs/") {
        assert.equal(parsed.searchParams.get("page"), "1");
        assert.equal(parsed.searchParams.get("page_size"), "10");
        return jsonResponse({
          count: 4,
          results: [
            {
              id: 300,
              name: "Forest Morning",
              username: "field_recordist",
              num_sounds: 18,
              url: "https://freesound.org/people/field_recordist/packs/300/",
            },
          ],
        });
      }
      return new Response("", { status: 404 });
    },
  });

  const user = await getUser({ username: "field_recordist", pageSize: 10 }, client);
  assert.deepEqual(requests, [
    "/apiv2/users/field_recordist/",
    "/apiv2/users/field_recordist/packs/",
  ]);
  assert.equal(user.username, "field_recordist");
  assert.equal(user.about, "Recording nature ambiences");
  assert.equal(user.homePage, "https://example.com");
  assert.equal(user.numSounds, 120);
  assert.equal(user.numPacks, 4);
  assert.equal(user.avatarUrl, "https://cdn.example/avatar-l.png");
  assert.equal(user.packs.count, 4);
  assert.equal(user.packs.results[0].id, 300);
  assert.equal(user.packs.results[0].numSounds, 18);
});

test("getUser skips packs when includePacks is false", async () => {
  const requests = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      requests.push(new URL(url).pathname);
      return jsonResponse({ username: "alice", num_sounds: 3, num_packs: 0 });
    },
  });

  const user = await getUser({ username: "alice", includePacks: false }, client);
  assert.deepEqual(requests, ["/apiv2/users/alice/"]);
  assert.equal(user.packs, undefined);
});

test("getUser rejects blank or path-like usernames", async () => {
  const client = new FreesoundClient({ apiKey: "key" });
  for (const username of ["", "   ", "alice/bob", "..\\evil"]) {
    await assert.rejects(getUser({ username }, client), (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    });
  }
});

test("getUser encodes usernames, falls back across avatar sizes, and validates responses & errors", async () => {
  const seenPaths = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      seenPaths.push(parsed.pathname);
      if (parsed.pathname === "/apiv2/users/john%20doe/") {
        return jsonResponse({
          username: "john doe",
          avatar: { small: "https://cdn.example/small.png" },
        });
      }
      if (parsed.pathname === "/apiv2/users/john%20doe/packs/") {
        return jsonResponse({ count: 0, results: [] });
      }
      if (parsed.pathname === "/apiv2/users/missing/") {
        return jsonResponse({ detail: "Not found" }, { status: 404 });
      }
      if (parsed.pathname === "/apiv2/users/malformed/") {
        return jsonResponse({ num_sounds: 1 });
      }
      if (parsed.pathname === "/apiv2/users/badpacks/") {
        return jsonResponse({ username: "badpacks" });
      }
      if (parsed.pathname === "/apiv2/users/badpacks/packs/") {
        return jsonResponse({ results: null });
      }
      return new Response("", { status: 404 });
    },
  });

  const user = await getUser({ username: "  john doe  " }, client);
  assert.equal(user.username, "john doe");
  assert.equal(user.avatarUrl, "https://cdn.example/small.png");
  assert.equal(user.packs.count, 0);
  assert.deepEqual(seenPaths, [
    "/apiv2/users/john%20doe/",
    "/apiv2/users/john%20doe/packs/",
  ]);

  // Invalid pagination when includePacks is true
  await assert.rejects(
    getUser({ username: "john doe", page: 0 }, client),
    (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    }
  );

  // Upstream 404, malformed user, and malformed packs list
  await assert.rejects(getUser({ username: "missing" }, client), (error) => {
    assert.equal(error.code, "NOT_FOUND");
    return true;
  });
  await assert.rejects(getUser({ username: "malformed" }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });
  await assert.rejects(getUser({ username: "badpacks" }, client), (error) => {
    assert.equal(error.code, "INVALID_RESPONSE");
    return true;
  });

  // Pre-aborted signal
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    getUser({ username: "john doe" }, client, { signal: controller.signal }),
    (error) => {
      assert.equal(error.code, "ABORTED");
      return true;
    }
  );
});
