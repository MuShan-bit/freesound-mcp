import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  CREDITS_FILENAME,
  MANIFEST_FILENAME,
  formatOneLineCredit,
  isNonCommercialLicense,
  mergeEntries,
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
  await assert.rejects(generateCredits({ soundIds: [0] }, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
  await assert.rejects(
    generateCredits({ soundIds: Array.from({ length: 26 }, (_, i) => i + 1) }, client),
    (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    }
  );
});

test("mergeEntries deduplicates bare and file-backed entries for the same soundId", () => {
  // Existing file-backed entry + incoming bare entry -> single entry keeping fileName
  const preserved = mergeEntries(
    [
      {
        soundId: 467177,
        name: "Old Name",
        username: "alice",
        license: "Attribution",
        url: "https://freesound.org/s/467177/",
        fileName: "467177_old_preview-lq.mp3",
        quality: "lq",
        format: "mp3",
        downloadedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    [
      {
        soundId: 467177,
        name: "Refreshed Name",
        username: "alice",
        license: "Attribution",
        url: "https://freesound.org/s/467177/",
      },
    ]
  );
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].fileName, "467177_old_preview-lq.mp3");
  assert.equal(preserved[0].quality, "lq");
  assert.equal(preserved[0].format, "mp3");
  assert.equal(preserved[0].name, "Refreshed Name");

  // Existing bare entry + incoming file-backed entry -> upgrades to single file-backed entry
  const upgraded = mergeEntries(
    [
      {
        soundId: 10,
        name: "Rain",
        username: "bob",
        license: "Creative Commons 0",
        url: "https://freesound.org/s/10/",
      },
    ],
    [
      {
        soundId: 10,
        name: "Rain",
        username: "bob",
        license: "Creative Commons 0",
        url: "https://freesound.org/s/10/",
        fileName: "10_rain_preview-hq.ogg",
        quality: "hq",
        format: "ogg",
      },
    ]
  );
  assert.equal(upgraded.length, 1);
  assert.equal(upgraded[0].fileName, "10_rain_preview-hq.ogg");

  // Self-heals historical duplicates (bare + file-backed in existing manifest)
  const healed = mergeEntries(
    [
      {
        soundId: 751909,
        name: "Forest",
        username: "carol",
        license: "Attribution NonCommercial",
        url: "https://freesound.org/s/751909/",
      },
      {
        soundId: 751909,
        name: "Forest",
        username: "carol",
        license: "Attribution NonCommercial",
        url: "https://freesound.org/s/751909/",
        fileName: "751909_forest_preview-lq.mp3",
      },
    ],
    []
  );
  assert.equal(healed.length, 1);
  assert.equal(healed[0].fileName, "751909_forest_preview-lq.mp3");

  // Preserves distinct files for the same soundId without adding bare duplicate
  const multiFile = mergeEntries(
    [
      {
        soundId: 55,
        name: "Wind",
        username: "dana",
        license: "Attribution",
        url: "https://freesound.org/s/55/",
        fileName: "55_wind.mp3",
      },
      {
        soundId: 55,
        name: "Wind",
        username: "dana",
        license: "Attribution",
        url: "https://freesound.org/s/55/",
        fileName: "55_wind-2.ogg",
      },
    ],
    [
      {
        soundId: 55,
        name: "Wind Updated",
        username: "dana",
        license: "Attribution",
        url: "https://freesound.org/s/55/",
      },
    ]
  );
  assert.equal(multiFile.length, 2);
  assert.deepEqual(
    multiFile.map((entry) => entry.fileName),
    ["55_wind-2.ogg", "55_wind.mp3"]
  );
  assert.equal(multiFile[0].name, "Wind Updated");
  assert.equal(multiFile[1].name, "Wind Updated");
});

test("generateCredits with both downloadDir and overlapping soundIds does not duplicate entries", async () => {
  const dir = createTempDir();
  try {
    await recordAttribution(dir, [
      {
        soundId: 467177,
        name: "Rain Ambience",
        username: "alice",
        license: "Creative Commons 0",
        url: "https://freesound.org/s/467177/",
        fileName: "467177_rain-ambience_preview-lq.mp3",
        quality: "lq",
        format: "mp3",
      },
      {
        soundId: 751909,
        name: "Night Wind",
        username: "bob",
        license: "Attribution NonCommercial",
        url: "https://freesound.org/s/751909/",
        fileName: "751909_night-wind_preview-lq.mp3",
        quality: "lq",
        format: "mp3",
      },
    ]);

    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/467177/") {
          return jsonResponse({
            id: 467177,
            name: "Rain Ambience",
            username: "alice",
            license: "Creative Commons 0",
            url: "https://freesound.org/s/467177/",
          });
        }
        if (parsed.pathname === "/apiv2/sounds/751909/") {
          return jsonResponse({
            id: 751909,
            name: "Night Wind",
            username: "bob",
            license: "Attribution NonCommercial",
            url: "https://freesound.org/s/751909/",
          });
        }
        if (parsed.pathname === "/apiv2/sounds/888/") {
          return jsonResponse({
            id: 888,
            name: "Chime",
            username: "carol",
            license: "Attribution",
            url: "https://freesound.org/s/888/",
          });
        }
        return new Response("", { status: 404 });
      },
    });

    // Dry-run (writeFiles: false) with both downloadDir and soundIds merges without duplicates
    const dryRun = await generateCredits(
      { downloadDir: dir, soundIds: [751909, 888], writeFiles: false },
      client
    );
    assert.equal(dryRun.creditsPath, undefined);
    assert.equal(dryRun.entries.length, 3);
    assert.equal(
      dryRun.entries.find((entry) => entry.soundId === 751909)?.fileName,
      "751909_night-wind_preview-lq.mp3"
    );
    assert.equal(
      dryRun.entries.find((entry) => entry.soundId === 888)?.fileName,
      undefined
    );

    // Persisted write (writeFiles: true) with exact overlapping soundIds produces 2 unique entries
    const written = await generateCredits(
      { downloadDir: dir, soundIds: [751909, 467177], writeFiles: true },
      client
    );
    assert.equal(written.entries.length, 2);
    assert.equal(written.hasNonCommercial, true);
    assert.deepEqual(
      written.entries.map((entry) => [entry.soundId, entry.fileName]),
      [
        [467177, "467177_rain-ambience_preview-lq.mp3"],
        [751909, "751909_night-wind_preview-lq.mp3"],
      ]
    );

    const creditsMd = readFileSync(written.creditsPath, "utf8");
    assert.equal(creditsMd.match(/#467177/g)?.length, 1);
    assert.equal(creditsMd.match(/#751909/g)?.length, 1);
  } finally {
    removeTempDir(dir);
  }
});

test("renderCreditsMarkdown handles empty list and readAttributionManifest tolerates corrupt JSON", async () => {
  const emptyMd = renderCreditsMarkdown([]);
  assert.match(emptyMd, /0 sounds/);
  assert.match(emptyMd, /_No sounds recorded yet\._/);

  const dir = createTempDir();
  try {
    writeFileSync(join(dir, MANIFEST_FILENAME), "{not valid json", "utf8");
    const entries = await readAttributionManifest(dir);
    assert.deepEqual(entries, []);
  } finally {
    removeTempDir(dir);
  }
});
