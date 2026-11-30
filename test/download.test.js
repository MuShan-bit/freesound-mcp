import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FreesoundClient } from "../build/freesound/client.js";
import { downloadSound, pickPreviewUrl, resolveDownloadDir } from "../build/freesound/sounds.js";
import {
  bytesResponse,
  createTempDir,
  jsonResponse,
  removeTempDir,
} from "./support/helpers.js";

const AUDIO = new Uint8Array([1, 2, 3, 4, 5]);

function makeClient(sound) {
  return new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (url) => {
      if (url.endsWith(`/sounds/${sound.id}/`)) {
        return jsonResponse(sound);
      }
      if (url.startsWith("https://cdn.example/")) {
        return bytesResponse(AUDIO);
      }
      return new Response("", { status: 404 });
    },
  });
}

test("pickPreviewUrl prefers the requested quality and falls back", () => {
  const sound = {
    id: 1,
    previews: {
      "preview-lq-mp3": "https://cdn.example/lq.mp3",
      "preview-hq-ogg": "https://cdn.example/hq.ogg",
    },
  };
  assert.equal(pickPreviewUrl(sound, "hq"), "https://cdn.example/lq.mp3");
  assert.equal(pickPreviewUrl(sound, "lq"), "https://cdn.example/lq.mp3");
  assert.equal(pickPreviewUrl({ id: 2 }, "hq"), undefined);
});

test("downloadSound writes the HQ preview into the requested directory", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient({
      id: 42,
      name: "Rain",
      previews: {
        "preview-hq-mp3": "https://cdn.example/42-hq.mp3",
        "preview-lq-mp3": "https://cdn.example/42-lq.mp3",
      },
    });

    const filePath = await downloadSound(
      { soundId: 42, quality: "hq", downloadDir: directory },
      client
    );

    assert.equal(filePath, join(directory, "42_preview_hq.mp3"));
    assert.deepEqual(new Uint8Array(readFileSync(filePath)), AUDIO);
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound defaults to the LQ preview", async () => {
  const directory = createTempDir();
  try {
    const client = makeClient({
      id: 7,
      previews: { "preview-lq-mp3": "https://cdn.example/7-lq.mp3" },
    });

    const filePath = await downloadSound({ soundId: 7, downloadDir: directory }, client);
    assert.equal(filePath, join(directory, "7_preview_lq.mp3"));
  } finally {
    removeTempDir(directory);
  }
});

test("downloadSound rejects sounds without a preview", async () => {
  const client = makeClient({ id: 3, name: "Silent", previews: {} });
  await assert.rejects(downloadSound({ soundId: 3 }, client), (error) => {
    assert.equal(error.code, "DOWNLOAD_FAILED");
    return true;
  });
});

test("downloadSound rejects invalid sound IDs before calling the API", async () => {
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
  assert.equal(called, false);
});

test("resolveDownloadDir uses the default when no directory is given", () => {
  assert.equal(resolveDownloadDir(), join(process.env.HOME ?? "", ".freesound-mcp", "downloads"));
  assert.equal(resolveDownloadDir("/tmp/custom"), "/tmp/custom");
});
