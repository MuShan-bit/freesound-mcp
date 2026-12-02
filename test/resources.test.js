import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { FreesoundClient } from "../build/freesound/client.js";
import { createServer } from "../build/server.js";
import { jsonResponse, withApiKey, withGlobalFetch } from "./support/helpers.js";

async function connect() {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "resource-test", version: "1.0.0" });
  await client.connect(clientTransport);
  return { server, client };
}

test("lists and reads the static Freesound guides", async () => {
  const { server, client } = await connect();
  try {
    const { resources } = await client.listResources();
    const uris = resources.map((resource) => resource.uri);
    assert.ok(uris.includes("freesound://guides/licensing"));
    assert.ok(uris.includes("freesound://guides/search"));

    const license = await client.readResource({
      uri: "freesound://guides/licensing",
    });
    assert.equal(license.contents[0].mimeType, "text/markdown");
    assert.match(license.contents[0].text, /Creative Commons 0/);
    assert.match(license.contents[0].text, /Attribution NonCommercial/);

    const search = await client.readResource({
      uri: "freesound://guides/search",
    });
    assert.match(search.contents[0].text, /freesound_similar/);
  } finally {
    await client.close();
    await server.close();
  }
});

test("exposes sound metadata through a resource template", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    const { resourceTemplates } = await client.listResourceTemplates();
    assert.ok(
      resourceTemplates.some(
        (template) => template.uriTemplate === "freesound://sounds/{soundId}"
      )
    );

    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        assert.equal(parsed.pathname, "/apiv2/sounds/42/");
        return jsonResponse({
          id: 42,
          name: "Rain",
          description: "Rain on a roof",
          tags: ["rain"],
          license: "Creative Commons 0",
          username: "alice",
          duration: 2,
        });
      },
      async () => {
        const result = await client.readResource({
          uri: "freesound://sounds/42",
        });
        assert.equal(result.contents[0].mimeType, "application/json");
        const body = JSON.parse(result.contents[0].text);
        assert.equal(body.id, 42);
        assert.equal(body.name, "Rain");
        assert.equal(body.username, "alice");
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("exposes pack metadata through a resource template", async () => {
  const restoreKey = withApiKey();
  const { server, client } = await connect();
  try {
    const { resourceTemplates } = await client.listResourceTemplates();
    assert.ok(
      resourceTemplates.some(
        (template) => template.uriTemplate === "freesound://packs/{packId}"
      )
    );

    await withGlobalFetch(
      async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/packs/15/") {
          return jsonResponse({
            id: 15,
            name: "Rain Pack",
            username: "alice",
            num_sounds: 1,
          });
        }
        if (parsed.pathname === "/apiv2/packs/15/sounds/") {
          return jsonResponse({
            count: 1,
            results: [
              {
                id: 42,
                name: "Rain",
                duration: 2,
                license: "Creative Commons 0",
              },
            ],
          });
        }
        return new Response("", { status: 404 });
      },
      async () => {
        const result = await client.readResource({
          uri: "freesound://packs/15",
        });
        assert.equal(result.contents[0].mimeType, "application/json");
        const body = JSON.parse(result.contents[0].text);
        assert.equal(body.id, 15);
        assert.equal(body.name, "Rain Pack");
        assert.equal(body.sounds.results[0].id, 42);
      }
    );
  } finally {
    await client.close();
    await server.close();
    restoreKey();
  }
});

test("rejects malformed sound resource URIs", async () => {
  const { server, client } = await connect();
  try {
    for (const uri of [
      "freesound://sounds/not-a-number",
      "freesound://sounds/0",
      "freesound://packs/not-a-number",
      "freesound://packs/0",
    ]) {
      await assert.rejects(client.readResource({ uri }));
    }
  } finally {
    await client.close();
    await server.close();
  }
});

test("dynamic resources use injected FreesoundClient and surface upstream 404 errors", async () => {
  const isolatedClient = new FreesoundClient({
    apiKey: "resource-key",
    baseUrl: "https://resource.example/apiv2",
    fetchImpl: async (url) => {
      const parsed = new URL(url);
      if (parsed.pathname === "/apiv2/sounds/99/") {
        return jsonResponse({
          id: 99,
          name: "Isolated Bell",
          description: "Bell",
          tags: ["bell"],
          license: "Creative Commons 0",
          username: "dana",
          duration: 1.5,
        });
      }
      return jsonResponse({ detail: "Not found" }, { status: 404 });
    },
  });

  const server = createServer({ client: isolatedClient });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "resource-isolated", version: "1.0.0" });
  await client.connect(clientTransport);

  try {
    const ok = await client.readResource({ uri: "freesound://sounds/99" });
    assert.equal(JSON.parse(ok.contents[0].text).name, "Isolated Bell");

    await assert.rejects(
      client.readResource({ uri: "freesound://sounds/999" }),
      /404/
    );
    await assert.rejects(
      client.readResource({ uri: "freesound://packs/999" }),
      /404/
    );
  } finally {
    await client.close();
    await server.close();
  }
});
