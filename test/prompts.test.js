import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createServer } from "../build/server.js";

async function connect() {
  const server = createServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "prompt-test", version: "1.0.0" });
  await client.connect(clientTransport);
  return { server, client };
}

test("lists the Freesound prompt templates", async () => {
  const { server, client } = await connect();
  try {
    const { prompts } = await client.listPrompts();
    assert.deepEqual(
      prompts.map((prompt) => prompt.name).sort(),
      [
        "freesound_license_attribution",
        "freesound_search_plan",
        "freesound_sound_design_palette",
      ]
    );

    const searchPlan = prompts.find((prompt) => prompt.name === "freesound_search_plan");
    assert.ok(searchPlan.arguments.some((argument) => argument.name === "brief"));
  } finally {
    await client.close();
    await server.close();
  }
});

test("renders the search plan with the supplied constraints", async () => {
  const { server, client } = await connect();
  try {
    const result = await client.getPrompt({
      name: "freesound_search_plan",
      arguments: {
        brief: "rain ambience for a night scene",
        maxDuration: "30",
        license: "Creative Commons 0",
      },
    });

    const text = result.messages[0].content.text;
    assert.match(text, /rain ambience for a night scene/);
    assert.match(text, /maximum duration 30 seconds/);
    assert.match(text, /Creative Commons 0/);
    assert.match(text, /freesound_search/);
  } finally {
    await client.close();
    await server.close();
  }
});

test("renders the attribution prompt with source information", async () => {
  const { server, client } = await connect();
  try {
    const result = await client.getPrompt({
      name: "freesound_license_attribution",
      arguments: {
        soundName: "Rain",
        author: "alice",
        license: "Attribution",
        sourceUrl: "https://freesound.org/s/42/",
      },
    });

    const text = result.messages[0].content.text;
    assert.match(text, /Rain/);
    assert.match(text, /alice/);
    assert.match(text, /Attribution/);
    assert.match(text, /https:\/\/freesound.org\/s\/42\//);
  } finally {
    await client.close();
    await server.close();
  }
});

test("supports license autocompletion on prompts via completable()", async () => {
  const { server, client } = await connect();
  try {
    const all = await client.complete({
      ref: { type: "ref/prompt", name: "freesound_search_plan" },
      argument: { name: "license", value: "" },
    });
    assert.deepEqual(all.completion.values, [
      "Creative Commons 0",
      "Attribution",
      "Attribution NonCommercial",
    ]);

    const filtered = await client.complete({
      ref: { type: "ref/prompt", name: "freesound_search_plan" },
      argument: { name: "license", value: "att" },
    });
    assert.deepEqual(filtered.completion.values, [
      "Attribution",
      "Attribution NonCommercial",
    ]);

    const attributionPrompt = await client.complete({
      ref: { type: "ref/prompt", name: "freesound_license_attribution" },
      argument: { name: "license", value: "NonCommercial" },
    });
    assert.deepEqual(attributionPrompt.completion.values, [
      "Attribution NonCommercial",
    ]);

    const none = await client.complete({
      ref: { type: "ref/prompt", name: "freesound_search_plan" },
      argument: { name: "license", value: "GPL" },
    });
    assert.deepEqual(none.completion.values, []);
  } finally {
    await client.close();
    await server.close();
  }
});

test("renders palette prompt and handles default optional fallbacks and unknown prompt errors", async () => {
  const { server, client } = await connect();
  try {
    const palette = await client.getPrompt({
      name: "freesound_sound_design_palette",
      arguments: {
        scene: "abandoned train station at dusk",
        mood: "eerie",
        maxDuration: "20",
      },
    });
    const paletteText = palette.messages[0].content.text;
    assert.match(paletteText, /abandoned train station at dusk/);
    assert.match(paletteText, /Mood: eerie/);
    assert.match(paletteText, /20 seconds/);

    // Blank/omitted optional fields fall back cleanly
    const defaultPalette = await client.getPrompt({
      name: "freesound_sound_design_palette",
      arguments: { scene: "forest morning", mood: "   " },
    });
    assert.match(defaultPalette.messages[0].content.text, /Mood: neutral/);
    assert.match(defaultPalette.messages[0].content.text, /no limit seconds/);

    const defaultPlan = await client.getPrompt({
      name: "freesound_search_plan",
      arguments: { brief: "footsteps", maxDuration: " ", license: " " },
    });
    assert.match(defaultPlan.messages[0].content.text, /maximum duration no limit seconds/);
    assert.match(defaultPlan.messages[0].content.text, /license any license/);

    const defaultAttr = await client.getPrompt({
      name: "freesound_license_attribution",
      arguments: { soundName: "Click", author: "bob", license: "Creative Commons 0" },
    });
    assert.match(defaultAttr.messages[0].content.text, /https:\/\/freesound\.org/);

    await assert.rejects(
      client.getPrompt({ name: "nonexistent_prompt", arguments: {} })
    );
  } finally {
    await client.close();
    await server.close();
  }
});
