import test from "node:test";
import assert from "node:assert/strict";
import { FreesoundClient, parseRetryAfter } from "../build/freesound/client.js";
import { FreesoundError } from "../build/freesound/errors.js";
import { jsonResponse, setEnv } from "./support/helpers.js";

function isFreesoundError(code) {
  return (error) => {
    assert.ok(error instanceof FreesoundError, `expected FreesoundError, got ${error}`);
    assert.equal(error.code, code);
    return true;
  };
}

test("builds URLs with query parameters and token authorization", async () => {
  let captured;
  const client = new FreesoundClient({
    apiKey: "secret-key",
    baseUrl: "https://example.test/apiv2/",
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({ id: 1 });
    },
  });

  const data = await client.getJson("/sounds/1/", {
    params: new URLSearchParams({ fields: "id,name" }),
  });

  assert.deepEqual(data, { id: 1 });
  assert.equal(captured.url, "https://example.test/apiv2/sounds/1/?fields=id%2Cname");
  assert.equal(captured.init.headers.Authorization, "Token secret-key");
  assert.equal(captured.init.headers.Accept, "application/json");
  assert.ok(captured.init.signal instanceof AbortSignal);
});

test("resolves credentials lazily from the environment", async () => {
  const restore = setEnv("FREESOUND_API_KEY", "env-key");
  try {
    let authorization;
    const client = new FreesoundClient({
      baseUrl: "https://example.test/apiv2",
      fetchImpl: async (_url, init) => {
        authorization = init.headers.Authorization;
        return jsonResponse({});
      },
    });
    await client.getJson("/sounds/1/");
    assert.equal(authorization, "Token env-key");
  } finally {
    restore();
  }
});

test("throws a helpful error when FREESOUND_API_KEY is missing", async () => {
  const previous = process.env.FREESOUND_API_KEY;
  delete process.env.FREESOUND_API_KEY;
  try {
    const client = new FreesoundClient({
      baseUrl: "https://example.test/apiv2",
      fetchImpl: async () => {
        throw new Error("fetch should not be called");
      },
    });
    await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("MISSING_API_KEY"));
  } finally {
    if (previous !== undefined) {
      process.env.FREESOUND_API_KEY = previous;
    }
  }
});

test("uses a bearer token for OAuth2 requests", async () => {
  let authorization;
  const client = new FreesoundClient({
    oauthToken: "oauth-token",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async (_url, init) => {
      authorization = init.headers.Authorization;
      return jsonResponse({});
    },
  });
  await client.fetch("/sounds/1/download/", { auth: "oauth" });
  assert.equal(authorization, "Bearer oauth-token");
});

test("maps 401 responses to UNAUTHORIZED errors", async () => {
  const client = new FreesoundClient({
    apiKey: "bad-key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () =>
      jsonResponse({ detail: "Invalid token" }, { status: 401 }),
  });

  await assert.rejects(client.getJson("/sounds/1/"), (error) => {
    assert.ok(error instanceof FreesoundError);
    assert.equal(error.code, "UNAUTHORIZED");
    assert.equal(error.status, 401);
    assert.match(error.message, /401/);
    assert.match(error.message, /Invalid token/);
    return true;
  });
});

test("maps 404 responses to NOT_FOUND errors", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => new Response("", { status: 404 }),
  });

  await assert.rejects(client.getJson("/sounds/999/"), isFreesoundError("NOT_FOUND"));
});

test("maps 429 responses to retryable RATE_LIMITED errors", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 0,
    fetchImpl: async () => jsonResponse({ detail: "Slow down" }, { status: 429 }),
  });

  await assert.rejects(client.getJson("/sounds/1/"), (error) => {
    assert.ok(error instanceof FreesoundError);
    assert.equal(error.code, "RATE_LIMITED");
    assert.equal(error.retryable, true);
    return true;
  });
});

test("turns timeouts into TIMEOUT errors", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    timeoutMs: 10,
    maxRetries: 0,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      }),
  });

  await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("TIMEOUT"));
});

test("rejects responses that are not valid JSON", async () => {
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    fetchImpl: async () => new Response("<html>oops</html>", { status: 200 }),
  });

  await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("INVALID_RESPONSE"));
});

test("parseRetryAfter accepts seconds and HTTP dates", () => {
  assert.equal(parseRetryAfter("3"), 3);
  assert.equal(parseRetryAfter("0"), 0);
  assert.equal(parseRetryAfter(null), undefined);
  assert.equal(parseRetryAfter("not-a-date"), undefined);

  const future = new Date(Date.now() + 10_000).toUTCString();
  const parsed = parseRetryAfter(future);
  assert.ok(parsed >= 8 && parsed <= 10, `unexpected delay: ${parsed}`);
});

test("retries transient server errors with exponential backoff", async () => {
  let calls = 0;
  const sleeps = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 2,
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      return calls === 1
        ? jsonResponse({ detail: "boom" }, { status: 500 })
        : jsonResponse({ ok: true });
    },
  });

  const data = await client.getJson("/sounds/1/");
  assert.deepEqual(data, { ok: true });
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [500]);
});

test("honours Retry-After on 429 responses", async () => {
  let calls = 0;
  const sleeps = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 2,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ detail: "slow down" }), {
          status: 429,
          headers: { "retry-after": "2" },
        });
      }
      return jsonResponse({ ok: true });
    },
  });

  await client.getJson("/sounds/1/");
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [2000]);
});

test("gives up after the configured number of retries", async () => {
  let calls = 0;
  const sleeps = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 2,
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ detail: "still broken" }, { status: 503 });
    },
  });

  await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("SERVER_ERROR"));
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [500, 1000]);
});

test("does not retry client errors such as 404", async () => {
  let calls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 3,
    fetchImpl: async () => {
      calls += 1;
      return new Response("", { status: 404 });
    },
  });

  await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("NOT_FOUND"));
  assert.equal(calls, 1);
});

test("retries network errors", async () => {
  let calls = 0;
  const sleeps = [];
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 1,
    random: () => 0,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError("fetch failed");
      }
      return jsonResponse({ ok: true });
    },
  });

  const data = await client.getJson("/sounds/1/");
  assert.deepEqual(data, { ok: true });
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [500]);
});

test("maxRetries 0 disables retries", async () => {
  let calls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 0,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ detail: "nope" }, { status: 500 });
    },
  });

  await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("SERVER_ERROR"));
  assert.equal(calls, 1);
});

test("reads the retry budget from the environment", async () => {
  const restore = setEnv("FREESOUND_MAX_RETRIES", "1");
  try {
    let calls = 0;
    const client = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      sleep: async () => undefined,
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ detail: "nope" }, { status: 500 });
      },
    });

    await assert.rejects(client.getJson("/sounds/1/"), isFreesoundError("SERVER_ERROR"));
    assert.equal(calls, 2);
  } finally {
    restore();
  }
});

test("caches repeated read-only getJson calls within TTL and isolates mutations", async () => {
  let calls = 0;
  let now = 1_000;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    cacheTtlMs: 5_000,
    now: () => now,
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse({ id: 1, tags: ["rain"] });
    },
  });

  const first = await client.getJson("/sounds/1/");
  first.tags.push("mutated");

  now += 4_999;
  const second = await client.getJson("/sounds/1/");
  assert.equal(calls, 1);
  assert.deepEqual(second, { id: 1, tags: ["rain"] });
  assert.equal(client.cacheSize, 1);

  now += 1;
  const third = await client.getJson("/sounds/1/");
  assert.equal(calls, 2);
  assert.deepEqual(third, { id: 1, tags: ["rain"] });
});

test("evicts least recently used cache entries when exceeding cacheMaxEntries", async () => {
  let calls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    cacheTtlMs: 60_000,
    cacheMaxEntries: 2,
    fetchImpl: async (url) => {
      calls += 1;
      return jsonResponse({ url });
    },
  });

  await client.getJson("/sounds/1/");
  await client.getJson("/sounds/2/");
  // Touch /sounds/1/ so /sounds/2/ becomes the oldest entry.
  await client.getJson("/sounds/1/");
  await client.getJson("/sounds/3/");

  assert.equal(calls, 3);
  assert.equal(client.cacheSize, 2);

  await client.getJson("/sounds/1/");
  assert.equal(calls, 3);

  await client.getJson("/sounds/2/");
  assert.equal(calls, 4);
});

test("supports disabling cache via option, env, or oauth mode and never caches errors", async () => {
  let calls = 0;
  const restoreEnv = setEnv("FREESOUND_CACHE_TTL_MS", "0");
  try {
    const envDisabledClient = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
      fetchImpl: async () => {
        calls += 1;
        return jsonResponse({ ok: true });
      },
    });
    await envDisabledClient.getJson("/sounds/1/");
    await envDisabledClient.getJson("/sounds/1/");
    assert.equal(calls, 2);
  } finally {
    restoreEnv();
  }

  let oauthCalls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    oauthToken: "oauth",
    baseUrl: "https://example.test/apiv2",
    cacheTtlMs: 60_000,
    maxRetries: 0,
    fetchImpl: async (url) => {
      oauthCalls += 1;
      if (url.includes("/fail/")) {
        return jsonResponse({ detail: "boom" }, { status: 404 });
      }
      return jsonResponse({ count: oauthCalls });
    },
  });

  await client.getJson("/me/", { auth: "oauth" });
  await client.getJson("/me/", { auth: "oauth" });
  assert.equal(oauthCalls, 2);

  await client.getJson("/sounds/9/", { cache: false });
  await client.getJson("/sounds/9/", { cache: false });
  assert.equal(oauthCalls, 4);

  await assert.rejects(client.getJson("/fail/"), isFreesoundError("NOT_FOUND"));
  await assert.rejects(client.getJson("/fail/"), isFreesoundError("NOT_FOUND"));
  assert.equal(oauthCalls, 6);
});

test("propagates AbortSignal cancellation immediately without retrying", async () => {
  // 1. Pre-aborted signal fails before fetch is invoked
  let preAbortedCalls = 0;
  const preAbortedClient = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 3,
    fetchImpl: async () => {
      preAbortedCalls += 1;
      return jsonResponse({ ok: true });
    },
  });
  const alreadyAborted = new AbortController();
  alreadyAborted.abort(new Error("user cancelled"));
  await assert.rejects(
    preAbortedClient.getJson("/sounds/1/", { signal: alreadyAborted.signal }),
    (error) => {
      assert.equal(error.code, "ABORTED");
      assert.equal(error.retryable, false);
      return true;
    }
  );
  assert.equal(preAbortedCalls, 0);

  // 2. Mid-flight abort cancels fetch without retrying
  let inflightCalls = 0;
  const inflightController = new AbortController();
  const inflightClient = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 3,
    timeoutMs: 10_000,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        inflightCalls += 1;
        init.signal.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
        setTimeout(() => inflightController.abort(), 5);
      }),
  });
  await assert.rejects(
    inflightClient.getJson("/sounds/1/", { signal: inflightController.signal }),
    isFreesoundError("ABORTED")
  );
  assert.equal(inflightCalls, 1);

  // 3. Abort during retry backoff stops immediately
  let retryCalls = 0;
  const backoffController = new AbortController();
  const backoffClient = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 3,
    retryBaseMs: 5_000,
    random: () => 0,
    fetchImpl: async () => {
      retryCalls += 1;
      setTimeout(() => backoffController.abort(), 10);
      return jsonResponse({ detail: "server error" }, { status: 503 });
    },
  });
  const started = Date.now();
  await assert.rejects(
    backoffClient.getJson("/sounds/1/", { signal: backoffController.signal }),
    isFreesoundError("ABORTED")
  );
  assert.equal(retryCalls, 1);
  assert.ok(Date.now() - started < 1_000, "should abort retry sleep promptly");
});

test("maps 403, 400 (error/text), missing OAuth token, and auth=none accurately", async () => {
  const prevOauth = process.env.FREESOUND_OAUTH_TOKEN;
  delete process.env.FREESOUND_OAUTH_TOKEN;
  try {
    const noOauthClient = new FreesoundClient({
      apiKey: "key",
      baseUrl: "https://example.test/apiv2",
    });
    await assert.rejects(
      noOauthClient.fetch("/sounds/1/download/", { auth: "oauth" }),
      isFreesoundError("MISSING_OAUTH_TOKEN")
    );
  } finally {
    if (prevOauth !== undefined) {
      process.env.FREESOUND_OAUTH_TOKEN = prevOauth;
    }
  }

  let capturedHeaders;
  let calls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 99,
    fetchImpl: async (url, init) => {
      calls += 1;
      capturedHeaders = init.headers;
      if (url.includes("/forbidden")) {
        return jsonResponse({ detail: "OAuth required" }, { status: 403 });
      }
      if (url.includes("/bad-json-error")) {
        return jsonResponse({ error: "undefined field: ac_tempo" }, { status: 400 });
      }
      if (url.includes("/bad-text")) {
        return new Response("X".repeat(500), { status: 400 });
      }
      return jsonResponse({ ok: true });
    },
  });

  // maxRetries is clamped to 5
  assert.equal(client.maxRetries, 5);

  // auth: "none" omits Authorization header
  await client.fetch("https://cdn.example/preview.mp3", { auth: "none" });
  assert.equal("Authorization" in capturedHeaders, false);

  // 403 is not retried
  calls = 0;
  await assert.rejects(client.getJson("/forbidden"), (error) => {
    assert.equal(error.code, "FORBIDDEN");
    assert.equal(error.status, 403);
    assert.equal(error.retryable, false);
    return true;
  });
  assert.equal(calls, 1);

  // 400 extracts JSON error field and truncates long raw text responses
  await assert.rejects(client.getJson("/bad-json-error"), (error) => {
    assert.equal(error.code, "API_ERROR");
    assert.equal(error.status, 400);
    assert.match(error.message, /undefined field: ac_tempo/);
    return true;
  });
  await assert.rejects(client.getJson("/bad-text"), (error) => {
    assert.equal(error.code, "API_ERROR");
    assert.ok(error.message.length < 400);
    return true;
  });
});

test("clamps Retry-After delays, handles past dates, and supports clearCache()", async () => {
  const past = new Date(Date.now() - 60_000).toUTCString();
  assert.equal(parseRetryAfter(past), 0);

  const sleeps = [];
  let calls = 0;
  const client = new FreesoundClient({
    apiKey: "key",
    baseUrl: "https://example.test/apiv2",
    maxRetries: 1,
    cacheTtlMs: 60_000,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return new Response("", {
          status: 429,
          headers: { "retry-after": "600" },
        });
      }
      return jsonResponse({ calls });
    },
  });

  const first = await client.getJson("/sounds/1/");
  assert.deepEqual(first, { calls: 2 });
  assert.deepEqual(sleeps, [10_000]);
  assert.equal(client.cacheSize, 1);

  client.clearCache();
  assert.equal(client.cacheSize, 0);
  const second = await client.getJson("/sounds/1/");
  assert.deepEqual(second, { calls: 3 });
});
