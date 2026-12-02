import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { InMemoryTransport, createMcpHandler } from "@modelcontextprotocol/server";
import { FreesoundClient } from "../build/freesound/client.js";
import { createServer } from "../build/server.js";
import { VERSION } from "../build/version.js";
import {
  bytesResponse,
  createTempDir,
  deleteEnv,
  jsonResponse,
  removeTempDir,
  withApiKey,
  withGlobalFetch,
} from "./support/helpers.js";

async function connect() {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test-client", version: "1.0.0" });
  await client.connect(clientTransport);
  return { server, client };
}

test("exposes both tools and reports the package version", async () => {
  const { server, client } = await connect();
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name).sort(),
      [
        "freesound_batch_download",
        "freesound_download",
        "freesound_generate_credits",
        "freesound_get_analysis",
        "freesound_get_pack",
        "freesound_get_sound",
        "freesound_get_user",
        "freesound_search",
        "freesound_similar",
      ]
    );

    const search = tools.find((tool) => tool.name === "freesound_search");
    assert.equal(search.annotations.readOnlyHint, true);
    assert.equal(search.inputSchema.required.includes("query"), true);

    assert.equal(client.getServerVersion()?.version, VERSION);
  } finally {
    await client.close();
    await server.close();
  }
});

test("freesound_search returns matching structured content", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        assert.match(url, /\/search\/text\//);
        assert.match(url, /query=birds/);
        return jsonResponse({
          count: 1,
          results: [
            {
              id: 7,
              name: "Birds",
              duration: 12,
              license: "Creative Commons 0",
              previews: { "preview-hq-mp3": "https://cdn.example/7.mp3" },
            },
          ],
        });
      },
      async () => {
        const result = await client.callTool({
          name: "freesound_search",
          arguments: { query: "birds" },
        });

        assert.notEqual(result.isError, true);
        assert.deepEqual(result.structuredContent, {
          count: 1,
          page: 1,
          pageSize: 15,
          totalPages: 1,
          results: [
            {
              id: 7,
              name: "Birds",
              duration: 12,
              license: "Creative Commons 0",
              preview: "https://cdn.example/7.mp3",
            },
          ],
        });
        assert.match(result.content[0].text, /Birds/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_search forwards pagination and filters", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        assert.equal(parsed.searchParams.get("page"), "2");
        assert.equal(parsed.searchParams.get("page_size"), "5");
        assert.equal(parsed.searchParams.get("sort"), "duration_asc");
        assert.equal(
          parsed.searchParams.get("filter"),
          "tag:birds -tag:speech channels:2 bpm:[100 TO 125] loopable:true"
        );
        return jsonResponse({ count: 0, results: [] });
      },
      async () => {
        const result = await client.callTool({
          name: "freesound_search",
          arguments: {
            query: "",
            page: 2,
            pageSize: 5,
            sort: "duration_asc",
            tags: ["birds"],
            excludeTags: ["speech"],
            channels: 2,
            minTempo: 100,
            maxTempo: 125,
            loop: true,
          },
        });

        assert.notEqual(result.isError, true);
        assert.deepEqual(result.structuredContent, {
          count: 0,
          page: 2,
          pageSize: 5,
          totalPages: 0,
          results: [],
        });
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_similar returns related sounds with scores", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        assert.equal(parsed.pathname, "/apiv2/sounds/5/similar/");
        return jsonResponse({
          count: 1,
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
      async () => {
        const result = await client.callTool({
          name: "freesound_similar",
          arguments: { soundId: 5 },
        });

        assert.notEqual(result.isError, true);
        assert.deepEqual(result.structuredContent, {
          count: 1,
          page: 1,
          pageSize: 15,
          totalPages: 1,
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
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_similar returns 404 isError when reference sound does not exist", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/999999999/similar/") {
          return jsonResponse({ count: 0, results: [] });
        }
        return jsonResponse({ detail: "Not found." }, { status: 404 });
      },
      async () => {
        const result = await client.callTool({
          name: "freesound_similar",
          arguments: { soundId: 999999999 },
        });
        assert.equal(result.isError, true);
        assert.match(result.content[0].text, /404/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_get_sound returns detailed metadata", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        assert.equal(parsed.pathname, "/apiv2/sounds/7/");
        assert.ok(parsed.searchParams.get("fields"));
        return jsonResponse({
          id: 7,
          name: "Birds",
          description: "Birds at dawn",
          tags: ["birds", "dawn"],
          license: "Creative Commons 0",
          username: "alice",
          duration: 12,
          type: "wav",
          previews: { "preview-hq-mp3": "https://cdn.example/7.mp3" },
        });
      },
      async () => {
        const result = await client.callTool({
          name: "freesound_get_sound",
          arguments: { soundId: 7 },
        });

        assert.notEqual(result.isError, true);
        assert.equal(result.structuredContent.id, 7);
        assert.equal(result.structuredContent.name, "Birds");
        assert.equal(result.structuredContent.username, "alice");
        assert.deepEqual(result.structuredContent.tags, ["birds", "dawn"]);
        assert.equal(
          result.structuredContent.previewHqMp3,
          "https://cdn.example/7.mp3"
        );
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_get_sound reports missing sounds", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async () => jsonResponse({ detail: "Not found." }, { status: 404 }),
      async () => {
        const result = await client.callTool({
          name: "freesound_get_sound",
          arguments: { soundId: 999999999 },
        });

        assert.equal(result.isError, true);
        assert.match(result.content[0].text, /404/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_download writes the preview file", async () => {
  const restoreKey = withApiKey();
  const directory = createTempDir();
  const audio = new Uint8Array([9, 8, 7, 6]);
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/42/") {
          return jsonResponse({
            id: 42,
            name: "Rain",
            previews: { "preview-lq-mp3": "https://cdn.example/42-lq.mp3" },
          });
        }
        if (url === "https://cdn.example/42-lq.mp3") {
          return bytesResponse(audio);
        }
        return new Response("", { status: 404 });
      },
      async () => {
        const result = await client.callTool({
          name: "freesound_download",
          arguments: { soundId: 42, quality: "lq", downloadDir: directory },
        });

        assert.notEqual(result.isError, true);
        assert.deepEqual(result.structuredContent, {
          filePath: join(directory, "42_rain_preview-lq.mp3"),
          soundId: 42,
          name: "Rain",
          quality: "lq",
          format: "mp3",
          bytes: audio.length,
          duration: 0,
          license: "",
          sourceUrl: "https://cdn.example/42-lq.mp3",
        });
        assert.deepEqual(
          new Uint8Array(readFileSync(result.structuredContent.filePath)),
          audio
        );
      }
    );
  } finally {
    await client.close();
    await server.close();
    removeTempDir(directory);
    restoreKey();
  }
});

test("original downloads without OAuth2 return a friendly error", async () => {
  const restoreKey = withApiKey();
  const restoreToken = deleteEnv("FREESOUND_OAUTH_TOKEN");
  const directory = createTempDir();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async () =>
        jsonResponse({
          id: 42,
          name: "Rain",
          type: "wav",
          download: "https://freesound.org/apiv2/sounds/42/download/",
        }),
      async () => {
        const result = await client.callTool({
          name: "freesound_download",
          arguments: { soundId: 42, quality: "original", downloadDir: directory },
        });

        assert.equal(result.isError, true);
        assert.match(result.content[0].text, /FREESOUND_OAUTH_TOKEN/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    removeTempDir(directory);
    restoreToken();
    restoreKey();
  }
});

test("freesound_get_pack, freesound_get_analysis, and freesound_get_user return structured content", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/packs/21/") {
          return jsonResponse({
            id: 21,
            name: "UI Kit",
            username: "bob",
            num_sounds: 1,
          });
        }
        if (parsed.pathname === "/apiv2/packs/21/sounds/") {
          return jsonResponse({
            count: 1,
            results: [{ id: 100, name: "Click", duration: 0.2, license: "Creative Commons 0" }],
          });
        }
        if (parsed.pathname === "/apiv2/sounds/100/") {
          return jsonResponse({
            id: 100,
            name: "Click",
            duration: 0.2,
            single_event: true,
            loudness: -12.5,
          });
        }
        if (parsed.pathname === "/apiv2/users/bob/") {
          return jsonResponse({
            username: "bob",
            num_sounds: 5,
            num_packs: 1,
          });
        }
        if (parsed.pathname === "/apiv2/users/bob/packs/") {
          return jsonResponse({
            count: 1,
            results: [{ id: 21, name: "UI Kit", username: "bob", num_sounds: 1 }],
          });
        }
        return new Response("", { status: 404 });
      },
      async () => {
        const pack = await client.callTool({
          name: "freesound_get_pack",
          arguments: { packId: 21 },
        });
        assert.notEqual(pack.isError, true);
        assert.equal(pack.structuredContent.name, "UI Kit");
        assert.equal(pack.structuredContent.sounds.results[0].id, 100);

        const analysis = await client.callTool({
          name: "freesound_get_analysis",
          arguments: { soundId: 100 },
        });
        assert.notEqual(analysis.isError, true);
        assert.equal(analysis.structuredContent.available, true);
        assert.equal(analysis.structuredContent.singleEvent, true);
        assert.equal(analysis.structuredContent.loudness, -12.5);

        const user = await client.callTool({
          name: "freesound_get_user",
          arguments: { username: "bob" },
        });
        assert.notEqual(user.isError, true);
        assert.equal(user.structuredContent.username, "bob");
        assert.equal(user.structuredContent.packs.results[0].id, 21);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("freesound_batch_download and freesound_generate_credits write audio and CREDITS.md", async () => {
  const restoreKey = withApiKey();
  const directory = createTempDir();
  const audio = new Uint8Array([4, 3, 2, 1]);
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/31/") {
          return jsonResponse({
            id: 31,
            name: "Chime",
            username: "dana",
            license: "Attribution NonCommercial",
            url: "https://freesound.org/s/31/",
            duration: 1.2,
            previews: { "preview-hq-ogg": "https://cdn.example/31-hq.ogg" },
          });
        }
        if (url === "https://cdn.example/31-hq.ogg") {
          return new Response(audio, {
            status: 200,
            headers: { "content-type": "audio/ogg" },
          });
        }
        return new Response("", { status: 404 });
      },
      async () => {
        const progressUpdates = [];
        const batch = await client.callTool(
          {
            name: "freesound_batch_download",
            arguments: {
              soundIds: [31],
              quality: "hq",
              previewFormat: "ogg",
              downloadDir: directory,
            },
          },
          {
            onprogress: (progress) => {
              progressUpdates.push(progress);
            },
          }
        );
        assert.notEqual(batch.isError, true);
        assert.equal(batch.structuredContent.succeeded, 1);
        assert.equal(batch.structuredContent.results[0].format, "ogg");
        assert.equal(
          batch.structuredContent.creditsPath,
          join(directory, "CREDITS.md")
        );
        assert.ok(progressUpdates.length >= 2);
        assert.equal(progressUpdates[0].progress, 0);
        assert.equal(progressUpdates[0].total, 1);
        assert.equal(progressUpdates.at(-1).progress, 1);
        assert.equal(progressUpdates.at(-1).total, 1);

        const credits = await client.callTool({
          name: "freesound_generate_credits",
          arguments: { downloadDir: directory, writeFiles: false },
        });
        assert.notEqual(credits.isError, true);
        assert.equal(credits.structuredContent.hasNonCommercial, true);
        assert.match(credits.structuredContent.markdown, /Chime/);
        assert.match(credits.structuredContent.markdown, /Commercial use notice/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    removeTempDir(directory);
    restoreKey();
  }
});

test("API failures become friendly isError results", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    await withGlobalFetch(
      async () => jsonResponse({ detail: "Invalid token" }, { status: 401 }),
      async () => {
        const result = await client.callTool({
          name: "freesound_search",
          arguments: { query: "rain" },
        });

        assert.equal(result.isError, true);
        assert.match(result.content[0].text, /401/);
        assert.match(result.content[0].text, /Invalid token/);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("supports injected FreesoundClient and enforces maxToolInputElements", async () => {
  let hits = 0;
  const isolatedClient = new FreesoundClient({
    apiKey: "injected-key",
    baseUrl: "https://injected.example/apiv2",
    fetchImpl: async (url, init) => {
      hits += 1;
      assert.equal(init.headers.Authorization, "Token injected-key");
      assert.match(url, /^https:\/\/injected\.example\/apiv2\/search\/text\//);
      return jsonResponse({ count: 0, results: [] });
    },
  });

  const server = createServer({ client: isolatedClient, maxToolInputElements: 5 });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "isolated-test", version: "1.0.0" });
  await client.connect(clientTransport);

  try {
    const ok = await client.callTool({
      name: "freesound_search",
      arguments: { query: "rain", tags: ["a", "b"] },
    });
    assert.notEqual(ok.isError, true);
    assert.equal(hits, 1);

    const oversized = await client.callTool({
      name: "freesound_search",
      arguments: { query: "rain", tags: ["1", "2", "3", "4", "5", "6"] },
    });
    assert.equal(oversized.isError, true);
    assert.match(oversized.content[0].text, /maximum of 5 elements/i);
  } finally {
    await client.close();
    await server.close();
  }
});

test("serves stateless 2026-07-28 protocol with discovery and cacheHints via createMcpHandler", async () => {
  const clientImpl = new FreesoundClient({
    apiKey: "stateless-key",
    baseUrl: "https://stateless.example/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/apiv2/sounds/7/") {
        return jsonResponse({
          id: 7,
          name: "Wind Chime",
          description: "Gentle wind chime",
          tags: ["chime"],
          license: "Creative Commons 0",
          username: "alice",
          duration: 3.2,
        });
      }
      return new Response("", { status: 404 });
    },
  });

  const handler = createMcpHandler(() => createServer({ client: clientImpl }));
  const transport = new StreamableHTTPClientTransport(new URL("https://mcp.local/mcp"), {
    fetch: (input, init) => handler.fetch(new Request(input, init)),
  });
  const client = new Client(
    { name: "modern-client", version: "1.0.0" },
    { versionNegotiation: { mode: "modern" } }
  );

  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.version, VERSION);

    const toolsRes = await client.listTools();
    assert.equal(toolsRes.tools.length, 9);
    assert.equal(toolsRes.ttlMs, 3_600_000);
    assert.equal(toolsRes.cacheScope, "public");

    const promptsRes = await client.listPrompts();
    assert.equal(promptsRes.ttlMs, 3_600_000);
    assert.equal(promptsRes.cacheScope, "public");

    const resourcesRes = await client.listResources();
    assert.equal(resourcesRes.ttlMs, 3_600_000);
    assert.equal(resourcesRes.cacheScope, "public");

    const guide = await client.readResource({ uri: "freesound://guides/licensing" });
    assert.equal(guide.ttlMs, 3_600_000);
    assert.equal(guide.cacheScope, "public");

    const soundRes = await client.readResource({ uri: "freesound://sounds/7" });
    assert.equal(soundRes.ttlMs, 60_000);
    assert.equal(soundRes.cacheScope, "public");
    assert.equal(JSON.parse(soundRes.contents[0].text).name, "Wind Chime");

    const toolCall = await client.callTool({
      name: "freesound_get_sound",
      arguments: { soundId: 7 },
    });
    assert.notEqual(toolCall.isError, true);
    assert.equal(toolCall.structuredContent.name, "Wind Chime");
  } finally {
    await client.close();
    await handler.close();
  }
});
