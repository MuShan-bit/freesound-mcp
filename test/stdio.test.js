import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { VERSION } from "../build/version.js";

const AUDIO = Buffer.from([1, 2, 3, 4, 5, 6]);
const ENTRY_POINT = fileURLToPath(new URL("../build/index.js", import.meta.url));

test("the built server handles the full workflow over stdio", async () => {
  const requests = [];
  let baseUrl = "";

  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    requests.push({
      path: url.pathname,
      query: url.search,
      authorization: request.headers.authorization,
    });
    response.setHeader("content-type", "application/json");

    if (url.pathname === "/apiv2/search/text/") {
      response.end(
        JSON.stringify({
          count: 1,
          results: [
            {
              id: 1,
              name: "Rain",
              duration: 2,
              license: "Creative Commons 0",
              username: "alice",
              tags: ["rain"],
              previews: { "preview-hq-mp3": `${baseUrl}/audio.mp3` },
            },
          ],
        })
      );
      return;
    }

    if (url.pathname === "/apiv2/sounds/1/") {
      response.end(
        JSON.stringify({
          id: 1,
          name: "Rain",
          description: "Rain on a roof",
          tags: ["rain"],
          license: "Creative Commons 0",
          username: "alice",
          duration: 2,
          type: "wav",
          download: `${baseUrl}/apiv2/sounds/1/download/`,
          previews: { "preview-hq-mp3": `${baseUrl}/audio.mp3` },
        })
      );
      return;
    }

    if (url.pathname === "/apiv2/sounds/1/similar/") {
      response.end(
        JSON.stringify({
          count: 1,
          results: [
            {
              id: 2,
              name: "Storm",
              duration: 3,
              license: "Creative Commons 0",
              score: 0.9,
              previews: {},
            },
          ],
        })
      );
      return;
    }

    if (url.pathname === "/audio.mp3") {
      response.setHeader("content-type", "audio/mpeg");
      response.end(AUDIO);
      return;
    }

    if (url.pathname === "/apiv2/sounds/1/download/") {
      response.setHeader("content-type", "audio/wav");
      response.end(AUDIO);
      return;
    }

    response.statusCode = 404;
    response.end(JSON.stringify({ detail: "not found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const downloadDir = mkdtempSync(join(tmpdir(), "freesound-stdio-"));

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY_POINT],
    stderr: "ignore",
    env: {
      ...process.env,
      FREESOUND_API_KEY: "test-key",
      FREESOUND_OAUTH_TOKEN: "oauth-token",
      FREESOUND_API_BASE_URL: `${baseUrl}/apiv2`,
    },
  });
  const client = new Client({ name: "stdio-test", version: "1.0.0" });

  try {
    await client.connect(transport);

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
    assert.equal(client.getServerVersion()?.version, VERSION);

    const { resources } = await client.listResources();
    assert.ok(
      resources.some((resource) => resource.uri === "freesound://guides/licensing")
    );
    const { prompts } = await client.listPrompts();
    assert.ok(
      prompts.some((prompt) => prompt.name === "freesound_search_plan")
    );
    const guide = await client.readResource({
      uri: "freesound://guides/licensing",
    });
    assert.match(guide.contents[0].text, /Attribution/);
    const renderedPrompt = await client.getPrompt({
      name: "freesound_search_plan",
      arguments: { brief: "rain" },
    });
    assert.match(renderedPrompt.messages[0].content.text, /rain/);

    const search = await client.callTool({
      name: "freesound_search",
      arguments: { query: "rain", pageSize: 5, tags: ["rain"] },
    });
    assert.notEqual(search.isError, true);
    assert.equal(search.structuredContent.count, 1);
    assert.equal(search.structuredContent.results[0].name, "Rain");
    const searchRequest = requests.find((entry) => entry.path === "/apiv2/search/text/");
    assert.match(searchRequest.query, /page_size=5/);
    assert.match(searchRequest.query, /tag%3Arain/);
    assert.equal(searchRequest.authorization, "Token test-key");

    const details = await client.callTool({
      name: "freesound_get_sound",
      arguments: { soundId: 1 },
    });
    assert.notEqual(details.isError, true);
    assert.equal(details.structuredContent.description, "Rain on a roof");
    assert.equal(details.structuredContent.username, "alice");

    const soundResource = await client.readResource({
      uri: "freesound://sounds/1",
    });
    assert.equal(JSON.parse(soundResource.contents[0].text).name, "Rain");

    const similar = await client.callTool({
      name: "freesound_similar",
      arguments: { soundId: 1 },
    });
    assert.notEqual(similar.isError, true);
    assert.equal(similar.structuredContent.results[0].score, 0.9);

    const preview = await client.callTool({
      name: "freesound_download",
      arguments: { soundId: 1, quality: "hq", downloadDir },
    });
    assert.notEqual(preview.isError, true);
    assert.equal(preview.structuredContent.format, "mp3");
    assert.deepEqual(readFileSync(preview.structuredContent.filePath), AUDIO);

    const original = await client.callTool({
      name: "freesound_download",
      arguments: { soundId: 1, quality: "original", downloadDir },
    });
    assert.notEqual(original.isError, true);
    assert.equal(original.structuredContent.format, "wav");
    assert.deepEqual(readFileSync(original.structuredContent.filePath), AUDIO);

    const originalRequest = requests.find(
      (entry) => entry.path === "/apiv2/sounds/1/download/"
    );
    assert.equal(originalRequest.authorization, "Bearer oauth-token");
  } finally {
    await client.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
    rmSync(downloadDir, { recursive: true, force: true });
  }
});

test("the built server speaks modern 2026-07-28 stateless protocol over stdio", async () => {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/apiv2/sounds/1/") {
      response.end(
        JSON.stringify({
          id: 1,
          name: "Rain",
          description: "Rain on a roof",
          tags: ["rain"],
          license: "Creative Commons 0",
          username: "alice",
          duration: 2,
        })
      );
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ detail: "not found" }));
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY_POINT],
    stderr: "ignore",
    env: {
      ...process.env,
      FREESOUND_API_KEY: "modern-key",
      FREESOUND_API_BASE_URL: `${baseUrl}/apiv2`,
    },
  });
  const client = new Client(
    { name: "stdio-modern-test", version: "1.0.0" },
    { versionNegotiation: { mode: "modern" } }
  );

  try {
    await client.connect(transport);
    assert.equal(client.getServerVersion()?.version, VERSION);

    const toolsRes = await client.listTools();
    assert.equal(toolsRes.tools.length, 9);
    assert.equal(toolsRes.cacheScope, "public");

    const sound = await client.callTool({
      name: "freesound_get_sound",
      arguments: { soundId: 1 },
    });
    assert.notEqual(sound.isError, true);
    assert.equal(sound.structuredContent.name, "Rain");
  } finally {
    await client.close();
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
});
