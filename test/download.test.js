import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { FreesoundClient } from "../build/freesound/client.js";
import {
  batchDownloadSounds,
  buildDownloadFilename,
  DEFAULT_BATCH_TIMEOUT_MS,
  downloadSound,
  pickPreviewUrl,
  resolveBatchTimeoutMs,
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

function createSlowAudioResponse(chunkDelayMs = 40, totalChunks = 10) {
  let sent = 0;
  let timer;
  const stream = new ReadableStream({
    pull(controller) {
      return new Promise((resolve) => {
        timer = setTimeout(() => {
          sent += 1;
          controller.enqueue(new Uint8Array([sent, sent + 1, sent + 2]));
          if (sent >= totalChunks) {
            controller.close();
          }
          resolve();
        }, chunkDelayMs);
      });
    },
    cancel() {
      if (timer) {
        clearTimeout(timer);
      }
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "audio/mpeg" },
  });
}

test("downloadSound cleans up .part temp file when aborted mid-stream", async () => {
  const directory = createTempDir();
  try {
    const controller = new AbortController();
    const client = makeClient(
      {
        id: 856405,
        name: "Long Ambience",
        previews: { "preview-hq-mp3": "https://cdn.example/856405-hq.mp3" },
      },
      async (url) => {
        if (url === "https://cdn.example/856405-hq.mp3") {
          setTimeout(() => controller.abort(new Error("client cancelled")), 55);
          return createSlowAudioResponse(30, 20);
        }
        return new Response("", { status: 404 });
      }
    );

    await assert.rejects(
      downloadSound(
        { soundId: 856405, quality: "hq", downloadDir: directory },
        client,
        { signal: controller.signal }
      ),
      (error) => {
        assert.equal(error.code, "ABORTED");
        return true;
      }
    );

    const files = readdirSync(directory);
    assert.deepEqual(
      files.filter((name) => name.endsWith(".part")),
      []
    );
    assert.deepEqual(files, []);
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound enforces per-file streaming timeoutMs and removes .part file", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient(
      {
        id: 901,
        name: "Slow Stream",
        previews: { "preview-hq-mp3": "https://cdn.example/901-hq.mp3" },
      },
      async (url) => {
        if (url === "https://cdn.example/901-hq.mp3") {
          return createSlowAudioResponse(40, 20);
        }
        return new Response("", { status: 404 });
      }
    );

    await assert.rejects(
      downloadSound(
        { soundId: 901, quality: "hq", downloadDir: directory },
        client,
        { timeoutMs: 65 }
      ),
      (error) => {
        assert.equal(error.code, "TIMEOUT");
        return true;
      }
    );

    const files = readdirSync(directory);
    assert.deepEqual(files, []);
  } finally {
    removeTempDir(directory);
  }
});

test("batchDownloadSounds handles soft timeoutMs cleanly: keeps finished files, cleans .part, and supports skip retry", async () => {
  const directory = createTempDir();
  try {
    let slowAttempts = 0;
    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      maxRetries: 0,
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/1/") {
          return jsonResponse({
            id: 1,
            name: "Fast Kick",
            username: "alice",
            license: "Creative Commons 0",
            url: "https://freesound.org/s/1/",
            previews: { "preview-hq-mp3": "https://cdn.example/1.mp3" },
          });
        }
        if (parsed.pathname === "/apiv2/sounds/2/") {
          return jsonResponse({
            id: 2,
            name: "Huge File",
            username: "bob",
            license: "Attribution",
            url: "https://freesound.org/s/2/",
            previews: { "preview-hq-mp3": "https://cdn.example/2.mp3" },
          });
        }
        if (parsed.pathname === "/apiv2/sounds/3/") {
          return jsonResponse({
            id: 3,
            name: "Queued File",
            username: "carol",
            license: "Creative Commons 0",
            url: "https://freesound.org/s/3/",
            previews: { "preview-hq-mp3": "https://cdn.example/3.mp3" },
          });
        }
        if (url === "https://cdn.example/1.mp3") {
          return bytesResponse(AUDIO);
        }
        if (url === "https://cdn.example/2.mp3") {
          slowAttempts += 1;
          return slowAttempts === 1 ? createSlowAudioResponse(45, 20) : bytesResponse(AUDIO);
        }
        if (url === "https://cdn.example/3.mp3") {
          return bytesResponse(AUDIO);
        }
        return new Response("", { status: 404 });
      },
    });

    const first = await batchDownloadSounds(
      {
        soundIds: [1, 2, 3],
        quality: "hq",
        downloadDir: directory,
        concurrency: 1,
        timeoutMs: 80,
      },
      client
    );

    assert.equal(first.timedOut, true);
    assert.equal(first.cancelled, undefined);
    assert.equal(first.total, 3);
    assert.equal(first.succeeded, 1);
    assert.equal(first.failed, 2);
    assert.equal(first.results[0].soundId, 1);
    assert.deepEqual(
      first.errors.map((e) => e.soundId),
      [2, 3]
    );
    assert.match(first.errors[0].error, /timed out/i);
    assert.match(first.errors[1].error, /before starting/i);
    assert.equal(first.creditsPath, join(directory, "CREDITS.md"));

    // No orphan .part files left in downloadDir
    const filesAfterTimeout = readdirSync(directory);
    assert.deepEqual(
      filesAfterTimeout.filter((name) => name.endsWith(".part")),
      []
    );

    // Safe retry with conflictStrategy: "skip" skips #1 and completes #2 and #3
    const retry = await batchDownloadSounds(
      {
        soundIds: [1, 2, 3],
        quality: "hq",
        downloadDir: directory,
        conflictStrategy: "skip",
        concurrency: 2,
      },
      client
    );
    assert.equal(retry.timedOut, undefined);
    assert.equal(retry.succeeded, 3);
    assert.equal(retry.skipped, 1);
    assert.equal(retry.failed, 0);
  } finally {
    removeTempDir(directory);
  }
});

test("resolveBatchTimeoutMs defaults to 45s, supports FREESOUND_BATCH_TIMEOUT_MS override/disable, and validates explicit values", () => {
  const restoreEnv = deleteEnv("FREESOUND_BATCH_TIMEOUT_MS");
  try {
    assert.equal(DEFAULT_BATCH_TIMEOUT_MS, 45_000);
    assert.equal(resolveBatchTimeoutMs(), 45_000);
    assert.equal(resolveBatchTimeoutMs(12_000), 12_000);

    const restoreCustom = setEnv("FREESOUND_BATCH_TIMEOUT_MS", "20000");
    try {
      assert.equal(resolveBatchTimeoutMs(), 20_000);
      assert.equal(resolveBatchTimeoutMs(5_000), 5_000);
    } finally {
      restoreCustom();
    }

    const restoreZero = setEnv("FREESOUND_BATCH_TIMEOUT_MS", "0");
    try {
      assert.equal(resolveBatchTimeoutMs(), undefined);
      assert.equal(resolveBatchTimeoutMs(5_000), 5_000);
    } finally {
      restoreZero();
    }

    for (const invalid of ["-10", "abc", "12.5"]) {
      const restoreInvalid = setEnv("FREESOUND_BATCH_TIMEOUT_MS", invalid);
      try {
        assert.equal(resolveBatchTimeoutMs(), 45_000);
      } finally {
        restoreInvalid();
      }
    }

    for (const badExplicit of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => resolveBatchTimeoutMs(badExplicit), {
        code: "INVALID_INPUT",
      });
    }
  } finally {
    restoreEnv();
  }
});

test("batchDownloadSounds without explicit timeoutMs uses FREESOUND_BATCH_TIMEOUT_MS and returns partial results cleanly", async () => {
  const directory = createTempDir();
  const restoreEnv = setEnv("FREESOUND_BATCH_TIMEOUT_MS", "80");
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
            name: "Quick Sound",
            username: "alice",
            license: "Creative Commons 0",
            url: "https://freesound.org/s/1/",
            previews: { "preview-hq-mp3": "https://cdn.example/1.mp3" },
          });
        }
        if (parsed.pathname === "/apiv2/sounds/2/") {
          return jsonResponse({
            id: 2,
            name: "Slow Sound",
            username: "bob",
            license: "Attribution",
            url: "https://freesound.org/s/2/",
            previews: { "preview-hq-mp3": "https://cdn.example/2.mp3" },
          });
        }
        if (url === "https://cdn.example/1.mp3") {
          return bytesResponse(AUDIO);
        }
        if (url === "https://cdn.example/2.mp3") {
          return createSlowAudioResponse(45, 20);
        }
        return new Response("", { status: 404 });
      },
    });

    const result = await batchDownloadSounds(
      {
        soundIds: [1, 2],
        quality: "hq",
        downloadDir: directory,
        concurrency: 1,
      },
      client
    );

    assert.equal(result.timedOut, true);
    assert.equal(result.total, 2);
    assert.equal(result.succeeded, 1);
    assert.equal(result.failed, 1);
    assert.equal(result.results[0].soundId, 1);
    assert.equal(result.errors[0].soundId, 2);
    assert.match(result.errors[0].error, /timed out after 80ms/i);
    assert.equal(result.creditsPath, join(directory, "CREDITS.md"));
    assert.deepEqual(
      readdirSync(directory).filter((name) => name.endsWith(".part")),
      []
    );
  } finally {
    restoreEnv();
    removeTempDir(directory);
  }
});

test("batchDownloadSounds aborts cleanly on external signal, reports progress, and validates inputs", async () => {
  const directory = createTempDir();
  try {
    const controller = new AbortController();
    const progressEvents = [];
    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      maxRetries: 0,
      fetchImpl: async (url) => {
        const parsed = new URL(url);
        if (parsed.pathname === "/apiv2/sounds/1/") {
          return jsonResponse({
            id: 1,
            name: "Clip One",
            previews: { "preview-lq-mp3": "https://cdn.example/1.mp3" },
          });
        }
        if (parsed.pathname === "/apiv2/sounds/2/") {
          return jsonResponse({
            id: 2,
            name: "Clip Two",
            previews: { "preview-lq-mp3": "https://cdn.example/2.mp3" },
          });
        }
        if (url === "https://cdn.example/1.mp3") {
          return bytesResponse(AUDIO);
        }
        if (url === "https://cdn.example/2.mp3") {
          setTimeout(() => controller.abort(), 35);
          return createSlowAudioResponse(30, 20);
        }
        return new Response("", { status: 404 });
      },
    });

    const result = await batchDownloadSounds(
      { soundIds: [1, 2], downloadDir: directory, concurrency: 1 },
      client,
      {
        signal: controller.signal,
        onProgress: (event) => {
          progressEvents.push(event);
        },
      }
    );

    assert.equal(result.cancelled, true);
    assert.equal(result.succeeded, 1);
    assert.equal(result.failed, 1);
    assert.match(result.errors[0].error, /Cancelled/);
    assert.ok(progressEvents.length >= 3);
    assert.equal(progressEvents[0].completed, 0);
    assert.equal(progressEvents[0].total, 2);
    assert.equal(progressEvents[1].status, "succeeded");
    assert.equal(progressEvents[2].status, "cancelled");
    assert.deepEqual(
      readdirSync(directory).filter((name) => name.endsWith(".part")),
      []
    );

    // Input boundary validation
    for (const badInput of [
      { soundIds: [] },
      { soundIds: [0] },
      { soundIds: Array.from({ length: 26 }, (_, i) => i + 1) },
      { soundIds: [1], concurrency: 0 },
      { soundIds: [1], concurrency: 6 },
      { soundIds: [1], timeoutMs: 0 },
      { soundIds: [1], timeoutMs: -50 },
    ]) {
      await assert.rejects(batchDownloadSounds(badInput, client), (error) => {
        assert.equal(error.code, "INVALID_INPUT");
        return true;
      });
    }
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound validates previewFormat/conflictStrategy/timeoutMs, empty body, overwrite, skip+attribution, and content-type fallback", async () => {
  const directory = createTempDir();
  const restoreOauth = setEnv("FREESOUND_OAUTH_TOKEN", "oauth-token");
  try {
    const client = new FreesoundClient({ apiKey: "key" });
    for (const [input, options] of [
      [{ soundId: 1, previewFormat: "wav" }, {}],
      [{ soundId: 1, conflictStrategy: "append" }, {}],
      [{ soundId: 1 }, { timeoutMs: 0 }],
      [{ soundId: 1 }, { timeoutMs: -10 }],
    ]) {
      await assert.rejects(downloadSound(input, client, options), (error) => {
        assert.equal(error.code, "INVALID_INPUT");
        return true;
      });
    }

    // Empty response body fails cleanly
    const emptyBodyClient = makeClient(
      {
        id: 10,
        name: "Empty",
        previews: { "preview-lq-mp3": "https://cdn.example/empty.mp3" },
      },
      async () => new Response(null, { status: 200 })
    );
    await assert.rejects(
      downloadSound({ soundId: 10, downloadDir: directory }, emptyBodyClient),
      (error) => {
        assert.equal(error.code, "DOWNLOAD_FAILED");
        return true;
      }
    );

    // Original download infers format from Content-Type when sound.type is absent
    const flacClient = makeClient(
      {
        id: 11,
        name: "Studio Loop",
        username: "eve",
        license: "Attribution",
        url: "https://freesound.org/s/11/",
        download: "https://freesound.org/apiv2/sounds/11/download/",
      },
      async (url) => {
        if (url === "https://freesound.org/apiv2/sounds/11/download/") {
          return new Response(new Uint8Array([10, 20, 30]), {
            status: 200,
            headers: { "content-type": "audio/x-flac; charset=binary" },
          });
        }
        return new Response("", { status: 404 });
      }
    );
    const flac = await downloadSound(
      { soundId: 11, quality: "original", downloadDir: directory },
      flacClient
    );
    assert.equal(flac.format, "flac");
    assert.equal(flac.filePath, join(directory, "11_studio-loop_original.flac"));

    // conflictStrategy: "skip" + writeAttribution records credits without re-fetching CDN
    let cdnCalls = 0;
    const skipClient = makeClient(
      {
        id: 12,
        name: "Chime",
        username: "frank",
        license: "Creative Commons 0",
        url: "https://freesound.org/s/12/",
        previews: { "preview-lq-mp3": "https://cdn.example/12-lq.mp3" },
      },
      async () => {
        cdnCalls += 1;
        return bytesResponse(new Uint8Array([1, 2, 3, 4]));
      }
    );
    await downloadSound(
      { soundId: 12, downloadDir: directory, writeAttribution: false },
      skipClient
    );
    assert.equal(cdnCalls, 1);

    const skippedWithCredits = await downloadSound(
      {
        soundId: 12,
        downloadDir: directory,
        conflictStrategy: "skip",
        writeAttribution: true,
      },
      skipClient
    );
    assert.equal(skippedWithCredits.skipped, true);
    assert.equal(cdnCalls, 1);
    assert.equal(skippedWithCredits.creditsPath, join(directory, "CREDITS.md"));

    // Overwrite replaces existing file contents cleanly
    const overwriteClient = makeClient(
      {
        id: 12,
        name: "Chime",
        previews: { "preview-lq-mp3": "https://cdn.example/12-lq.mp3" },
      },
      async () => bytesResponse(new Uint8Array([9, 9, 9, 9, 9, 9]))
    );
    const overwritten = await downloadSound(
      { soundId: 12, downloadDir: directory, conflictStrategy: "overwrite" },
      overwriteClient
    );
    assert.equal(overwritten.bytes, 6);
    assert.deepEqual(
      new Uint8Array(readFileSync(overwritten.filePath)),
      new Uint8Array([9, 9, 9, 9, 9, 9])
    );

    // resolveDownloadDir edge cases: bare ~ and whitespace fallback
    assert.equal(resolveDownloadDir("~"), homedir());
    assert.equal(resolveDownloadDir("   "), join(homedir(), ".freesound-mcp", "downloads"));
  } finally {
    removeTempDir(directory);
    restoreOauth();
  }
});
