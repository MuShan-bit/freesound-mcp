import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultClient } from "../../build/freesound/client.js";

export function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

export function bytesResponse(bytes, init = {}) {
  return new Response(bytes, {
    status: 200,
    headers: { "content-type": "audio/mpeg" },
    ...init,
  });
}

export function createTempDir() {
  return mkdtempSync(join(tmpdir(), "freesound-mcp-test-"));
}

export function removeTempDir(directory) {
  rmSync(directory, { recursive: true, force: true });
}

/** Set an environment variable and return a restore function. */
export function setEnv(name, value) {
  const previous = process.env[name];
  process.env[name] = value;
  return () => {
    if (previous === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = previous;
    }
  };
}

export function deleteEnv(name) {
  const previous = process.env[name];
  delete process.env[name];
  return () => {
    if (previous !== undefined) {
      process.env[name] = previous;
    }
  };
}

export function withApiKey(value = "test-api-key") {
  return setEnv("FREESOUND_API_KEY", value);
}

/**
 * Replace globalThis.fetch for the duration of fn. The default FreesoundClient
 * resolves fetch lazily, so this is enough to simulate the API.
 */
export async function withGlobalFetch(handler, fn) {
  const original = globalThis.fetch;
  const calls = [];
  defaultClient.clearCache();
  globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return handler(url, init, calls.length);
  };
  try {
    return await fn(calls);
  } finally {
    globalThis.fetch = original;
    defaultClient.clearCache();
  }
}
