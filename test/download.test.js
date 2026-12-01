import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  batchDownloadSounds,
  buildDownloadFilename,
  downloadSound,
  pickPreviewUrl,
  resolveDownloadDir,
  sanitizeFilename,
} from "../build/freesound/sounds.js";
import {
  bytesResponse,
  createTempDir,
  deleteEnv,
  jsonResponse,
  removeTempDir,
  setEnv,
} from "./support/helpers.js";

const AUDIO = new Uint8Array([1, 2, 3, 4, 5]);

function makeClient(sound, extraFetch) {
  return new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url, init) => {
      const parsed = new URL(url);
      if (parsed.pathname === `/apiv2/sounds/${sound.id}/`) {
        return jsonResponse(sound);
      }
      if (extraFetch) {
        return extraFetch(url, init);
      }
      if (url.startsWith("https://cdn.example/")) {
        return bytesResponse(AUDIO);
      }
      return new Response("", { status: 404 });
    },
  });
}

test("pickPreviewUrl prefers the requested quality and format and falls back", () => {
  const sound = {
    id: 1,
    previews: {
      "preview-lq-mp3": "https://cdn.example/lq.mp3",
      "preview-hq-ogg": "https://cdn.example/hq.ogg",
    },
  };
  assert.equal(pickPreviewUrl(sound, "hq"), "https://cdn.example/lq.mp3");
  assert.equal(pickPreviewUrl(sound, "lq"), "https://cdn.example/lq.mp3");
  assert.equal(pickPreviewUrl(sound, "hq", "ogg"), "https://cdn.example/hq.ogg");
  assert.equal(pickPreviewUrl(sound, "lq", "ogg"), "https://cdn.example/hq.ogg");
  assert.equal(pickPreviewUrl({ id: 2 }, "hq"), undefined);
});

test("sanitizeFilename strips directories and unsafe characters", () => {
  assert.equal(sanitizeFilename("../../etc/passwd"), "passwd");
  assert.equal(sanitizeFilename("my: sound?.mp3"), "my_ sound_.mp3");
  assert.equal(sanitizeFilename(".."), "sound");
  assert.equal(sanitizeFilename("   "), "sound");
  assert.equal(sanitizeFilename("name. "), "name");
  assert.equal(sanitizeFilename("CON"), "_CON");
  assert.equal(sanitizeFilename("lpt1.wav"), "_lpt1.wav");
  assert.equal(sanitizeFilename("a".repeat(200)).length, 120);
});

test("buildDownloadFilename produces readable, format-safe names", () => {
  assert.equal(
    buildDownloadFilename({ soundId: 42, name: "Rain", quality: "hq", format: "mp3" }),
    "42_rain_preview-hq.mp3"
  );
  assert.equal(
    buildDownloadFilename({ soundId: 42, name: "Rain", quality: "original", format: "wav" }),
    "42_rain_original.wav"
  );
  assert.equal(
    buildDownloadFilename({ soundId: 42, name: "", quality: "lq", format: "ogg" }),
    "42_preview-lq.ogg"
  );
  assert.equal(
    buildDownloadFilename({
      soundId: 42,
      name: "Rain",
      quality: "lq",
      format: "mp3",
      filename: "../my rain.wav",
    }),
    "my rain.mp3"
  );
});

test("resolveDownloadDir expands ~ and honours the environment", () => {
  const restoreEnv = deleteEnv("FREESOUND_DOWNLOAD_DIR");
  try {
    assert.equal(
      resolveDownloadDir(),
      join(homedir(), ".freesound-mcp", "downloads")
    );
    assert.equal(resolveDownloadDir("~/sounds"), join(homedir(), "sounds"));
    assert.equal(resolveDownloadDir("/tmp/custom"), "/tmp/custom");
  } finally {
    restoreEnv();
  }

  const restoreOverride = setEnv("FREESOUND_DOWNLOAD_DIR", "~/from-env");
  try {
    assert.equal(resolveDownloadDir(), join(homedir(), "from-env"));
  } finally {
    restoreOverride();
  }
});

test("downloadSound writes the HQ preview and returns metadata", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient({
      id: 42,
      name: "Rain",
      duration: 12.5,
      license: "Creative Commons 0",
      previews: {
        "preview-hq-mp3": "https://cdn.example/42-hq.mp3",
        "preview-lq-mp3": "https://cdn.example/42-lq.mp3",
      },
    });

    const result = await downloadSound(
      { soundId: 42, quality: "hq", downloadDir: directory },
      client
    );

    assert.equal(result.filePath, join(directory, "42_rain_preview-hq.mp3"));
    assert.equal(result.soundId, 42);
    assert.equal(result.name, "Rain");
    assert.equal(result.quality, "hq");
    assert.equal(result.format, "mp3");
    assert.equal(result.bytes, AUDIO.length);
    assert.equal(result.duration, 12.5);
    assert.equal(result.license, "Creative Commons 0");
    assert.equal(result.sourceUrl, "https://cdn.example/42-hq.mp3");
    assert.deepEqual(new Uint8Array(readFileSync(result.filePath)), AUDIO);
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound defaults to the LQ preview", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient({
      id: 7,
      name: "Wind",
      previews: { "preview-lq-mp3": "https://cdn.example/7-lq.mp3" },
    });

    const result = await downloadSound({ soundId: 7, downloadDir: directory }, client);
    assert.equal(result.filePath, join(directory, "7_wind_preview-lq.mp3"));
    assert.equal(result.quality, "lq");
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound applies a custom filename", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient({
      id: 7,
      name: "Wind",
      previews: { "preview-lq-mp3": "https://cdn.example/7-lq.mp3" },
    });

    const result = await downloadSound(
      { soundId: 7, downloadDir: directory, filename: "../my wind" },
      client
    );
    assert.equal(result.filePath, join(directory, "my wind.mp3"));
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound downloads the original file with OAuth2", async () => {
  const directory = createTempDir();
  const restoreToken = setEnv("FREESOUND_OAUTH_TOKEN", "oauth-token");
  try {
    let downloadAuthorization;
    const client = makeClient(
      {
        id: 42,
        name: "Rain",
        type: "wav",
        duration: 3,
        license: "Attribution",
        download: "https://freesound.org/apiv2/sounds/42/download/",
      },
      async (url, init) => {
        if (url === "https://freesound.org/apiv2/sounds/42/download/") {
          downloadAuthorization = init.headers.Authorization;
          return new Response(AUDIO, {
            status: 200,
            headers: { "content-type": "audio/wav" },
          });
        }
        return new Response("", { status: 404 });
      }
    );

    const result = await downloadSound(
      { soundId: 42, quality: "original", downloadDir: directory },
      client
    );

    assert.equal(downloadAuthorization, "Bearer oauth-token");
    assert.equal(result.filePath, join(directory, "42_rain_original.wav"));
    assert.equal(result.format, "wav");
    assert.equal(result.quality, "original");
    assert.equal(result.sourceUrl, "https://freesound.org/apiv2/sounds/42/download/");
    assert.deepEqual(new Uint8Array(readFileSync(result.filePath)), AUDIO);
  } finally {
    removeTempDir(directory);
    restoreToken();
  }
});

test("original downloads require an OAuth2 token", async () => {
  const restoreToken = deleteEnv("FREESOUND_OAUTH_TOKEN");
  const directory = createTempDir();
  try {
    let downloadCalled = false;
    const client = makeClient(
      {
        id: 42,
        name: "Rain",
        type: "wav",
        download: "https://freesound.org/apiv2/sounds/42/download/",
      },
      async () => {
        downloadCalled = true;
        return new Response(AUDIO);
      }
    );

    await assert.rejects(
      downloadSound({ soundId: 42, quality: "original", downloadDir: directory }, client),
      (error) => {
        assert.equal(error.code, "MISSING_OAUTH_TOKEN");
        return true;
      }
    );
    assert.equal(downloadCalled, false);
  } finally {
    removeTempDir(directory);
    restoreToken();
  }
});

test("downloadSound rejects sounds without a preview", async () => {
  const client = makeClient({ id: 3, name: "Silent", previews: {} });
  await assert.rejects(downloadSound({ soundId: 3 }, client), (error) => {
    assert.equal(error.code, "DOWNLOAD_FAILED");
    return true;
  });
});

test("downloadSound rejects invalid IDs and qualities before downloading", async () => {
  let called = false;
  const client = new FreesoundClient({
    apiKey: "key",
    fetchImpl: async () => {
      called = true;
      return jsonResponse({});
    },
  });

  await assert.rejects(downloadSound({ soundId: 0 }, client), (error) => {
    assert.equal(error.code, "INVALID_INPUT");
    return true;
  });
  await assert.rejects(
    downloadSound({ soundId: 1, quality: "ultra" }, client),
    (error) => {
      assert.equal(error.code, "INVALID_INPUT");
      return true;
    }
  );
  assert.equal(called, false);
});

test("downloadSound surfaces HTTP failures from the CDN", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient(
      {
        id: 7,
        name: "Wind",
        previews: { "preview-lq-mp3": "https://cdn.example/7-lq.mp3" },
      },
      async () => new Response("gone", { status: 404 })
    );

    await assert.rejects(
      downloadSound({ soundId: 7, downloadDir: directory }, client),
      (error) => {
        assert.equal(error.code, "NOT_FOUND");
        return true;
      }
    );
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound supports previewFormat ogg, conflictStrategy skip/rename, and writeAttribution", async () => {
  const directory = createTempDir();
  try {
    let cdnHits = 0;
    const client = makeClient(
      {
        id: 55,
        name: "Forest",
        username: "alice",
        url: "https://freesound.org/s/55/",
        license: "Attribution",
        duration: 4.5,
        previews: {
          "preview-hq-mp3": "https://cdn.example/55-hq.mp3",
          "preview-hq-ogg": "https://cdn.example/55-hq.ogg",
        },
      },
      async (url) => {
        if (url === "https://cdn.example/55-hq.ogg") {
          cdnHits += 1;
          return new Response(AUDIO, {
            status: 200,
            headers: { "content-type": "audio/ogg" },
          });
        }
        return new Response("", { status: 404 });
      }
    );

    const first = await downloadSound(
      {
        soundId: 55,
        quality: "hq",
        previewFormat: "ogg",
        downloadDir: directory,
        writeAttribution: true,
      },
      client
    );
    assert.equal(first.format, "ogg");
    assert.equal(first.filePath, join(directory, "55_forest_preview-hq.ogg"));
    assert.equal(first.username, "alice");
    assert.equal(first.creditsPath, join(directory, "CREDITS.md"));
    assert.equal(first.manifestPath, join(directory, "freesound-manifest.json"));
    assert.equal(cdnHits, 1);

    const skipped = await downloadSound(
      {
        soundId: 55,
        quality: "hq",
        previewFormat: "ogg",
        downloadDir: directory,
        conflictStrategy: "skip",
      },
      client
    );
    assert.equal(skipped.skipped, true);
    assert.equal(skipped.filePath, first.filePath);
    assert.equal(cdnHits, 1);

    const renamed = await downloadSound(
      {
        soundId: 55,
        quality: "hq",
        previewFormat: "ogg",
        downloadDir: directory,
        conflictStrategy: "rename",
      },
      client
    );
    assert.equal(renamed.filePath, join(directory, "55_forest_preview-hq-2.ogg"));
    assert.equal(cdnHits, 2);
  } finally {
    removeTempDir(directory);
  }
});

test("batchDownloadSounds isolates failures, deduplicates IDs, and writes CREDITS.md", async () => {
  const directory = createTempDir();
  try {
    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      maxRetries: 0,
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/1/") {
          return jsonResponse({
            id: 1,
            name: "Kick",
            username: "drummer",
            license: "Creative Commons 0",
            url: "https://freesound.org/s/1/",
            previews: { "preview-hq-mp3": "https://cdn.example/1.mp3" },
          });
        }
        if (parsed.pathname === "/apiv2/sounds/2/") {
          return jsonResponse({ detail: "Not found" }, { status: 404 });
        }
        if (url === "https://cdn.example/1.mp3") {
          return bytesResponse(AUDIO);
        }
        return new Response("", { status: 404 });
      },
    });

    const batch = await batchDownloadSounds(
      {
        soundIds: [1, 2, 1],
        quality: "hq",
        downloadDir: directory,
        concurrency: 2,
      },
      client
    );

    assert.equal(batch.total, 2);
    assert.equal(batch.succeeded, 1);
    assert.equal(batch.failed, 1);
    assert.equal(batch.skipped, 0);
    assert.equal(batch.results[0].soundId, 1);
    assert.equal(batch.errors[0].soundId, 2);
    assert.match(batch.errors[0].error, /404/);
    assert.equal(batch.creditsPath, join(directory, "CREDITS.md"));
    const credits = readFileSync(batch.creditsPath, "utf8");
    assert.match(credits, /Kick/);
    assert.match(credits, /drummer/);
  } finally {
    removeTempDir(directory);
  }
});
