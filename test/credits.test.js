import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  CREDITS_FILENAME,
  MANIFEST_FILENAME,
  formatOneLineCredit,
  isNonCommercialLicense,
  readAttributionManifest,
  recordAttribution,
  renderCreditsMarkdown,
} from "../build/freesound/credits.js";
import { generateCredits } from "../build/freesound/sounds.js";
import { createTempDir, jsonResponse, removeTempDir } from "./support/helpers.js";

test("isNonCommercialLicense detects NC licenses", () => {
  assert.equal(isNonCommercialLicense("Attribution NonCommercial"), true);
  assert.equal(isNonCommercialLicense("CC BY-NC 4.0"), true);
  assert.equal(isNonCommercialLicense("Creative Commons 0"), false);
  assert.equal(isNonCommercialLicense("Attribution"), false);
});

test("formatOneLineCredit and renderCreditsMarkdown format attribution and NC warnings", () => {
  const entries = [
    {
      soundId: 20,
      name: "City | Night",
      username: "bob",
      license: "Attribution NonCommercial",
      url: "https://freesound.org/s/20/",
      fileName: "20_city.mp3",
    },
    {
      soundId: 10,
      name: "Rain",
      username: "alice",
      license: "Creative Commons 0",
      url: "https://freesound.org/s/10/",
      fileName: "10_rain.mp3",
    },
  ];

  assert.equal(
    formatOneLineCredit(entries[1]),
    '"Rain" by alice, licensed under Creative Commons 0, via Freesound (https://freesound.org/s/10/).'
  );

  const md = renderCreditsMarkdown(entries);
  assert.match(md, /# Sound Credits/);
  assert.match(md, /Commercial use notice/);
  assert.match(md, /City \\\| Night/);
  assert.ok(md.indexOf("#10") < md.indexOf("#20"));
});

test("recordAttribution merges entries atomically into manifest and CREDITS.md", async () => {
  const dir = createTempDir();
  try {
    const first = await recordAttribution(dir, [
      {
        soundId: 1,
        name: "Rain",
        username: "alice",
        license: "Creative Commons 0",
        url: "https://freesound.org/s/1/",
        fileName: "1_rain.mp3",
      },
    ]);
    assert.equal(first.creditsPath, join(dir, CREDITS_FILENAME));
    assert.equal(first.manifestPath, join(dir, MANIFEST_FILENAME));

    const second = await recordAttribution(dir, [
      {
        soundId: 2,
        name: "Wind",
        username: "bob",
        license: "Attribution",
        url: "https://freesound.org/s/2/",
        fileName: "2_wind.ogg",
      },
    ]);
    assert.equal(second.entries.length, 2);

    const loaded = await readAttributionManifest(dir);
    assert.equal(loaded.length, 2);
    const md = readFileSync(second.creditsPath, "utf8");
    assert.match(md, /Rain/);
    assert.match(md, /Wind/);
  } finally {
    removeTempDir(dir);
  }
});

test("generateCredits fetches sound metadata and can regenerate from an existing manifest", async () => {
  const dir = createTempDir();
  try {
    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/11/") {
          return jsonResponse({
            id: 11,
            name: "Bell",
            username: "carol",
            license: "Attribution",
            url: "https://freesound.org/s/11/",
            duration: 1.5,
          });
        }
        return new Response("", { status: 404 });
      },
    });

    const written = await generateCredits(
      { soundIds: [11, 11], downloadDir: dir },
      client
    );
    assert.equal(written.entries.length, 1);
    assert.equal(written.hasNonCommercial, false);
    assert.equal(written.creditsPath, join(dir, CREDITS_FILENAME));
    assert.match(written.markdown, /Bell/);

    const fromManifest = await generateCredits(
      { downloadDir: dir, writeFiles: false },
      client
    );
    assert.equal(fromManifest.entries.length, 1);
    assert.equal(fromManifest.creditsPath, undefined);
    assert.match(fromManifest.markdown, /carol/);
  } finally {
    removeTempDir(dir);
  }
});

test("generateCredits rejects calls without soundIds or downloadDir", async () => {
  const client = new FreesoundClient({ apiKey: "key" });
  await assert.rejects(generateCredits({}, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
});
