import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_TARGETS,
  checkGlama,
  checkLobeHub,
  checkMcpRegistry,
  checkNpmRegistry,
  formatSummaryMarkdown,
  loadProjectMetadata,
  parseCliArgs,
  pollUntil,
  runReleaseChecks,
} from "../scripts/check-release.mjs";
import { jsonResponse } from "./support/helpers.js";

test("loadProjectMetadata reads package, server, and LobeHub metadata consistently", () => {
  const metadata = loadProjectMetadata();
  assert.equal(metadata.packageName, "@mushan_bit/freesound-mcp");
  assert.equal(metadata.mcpName, "io.github.MuShan-bit/freesound-mcp");
  assert.equal(metadata.lobeHubIdentifier, "mushan-bit-freesound-mcp");
  assert.ok(metadata.expectedTools.includes("freesound_search"));
  assert.ok(metadata.expectedTools.includes("freesound_get_pack"));
  assert.ok(metadata.expectedTools.includes("freesound_get_analysis"));
  assert.ok(metadata.expectedTools.includes("freesound_get_user"));
  assert.ok(metadata.expectedTools.includes("freesound_batch_download"));
  assert.ok(metadata.expectedTools.includes("freesound_generate_credits"));
});

test("parseCliArgs parses valid flags and rejects unknown or invalid arguments", () => {
  const defaults = parseCliArgs([]);
  assert.deepEqual(defaults.targets, ALL_TARGETS);
  assert.equal(defaults.waitSeconds, 0);
  assert.equal(defaults.warnCrawlers, false);

  const parsed = parseCliArgs([
    "--version",
    "v1.3.0",
    "--targets",
    "npm,mcp-registry,npm",
    "--wait-seconds",
    "60",
    "--interval-seconds",
    "10",
    "--warn-crawlers",
    "--json",
  ]);
  assert.equal(parsed.version, "1.3.0");
  assert.deepEqual(parsed.targets, ["npm", "mcp-registry"]);
  assert.equal(parsed.waitSeconds, 60);
  assert.equal(parsed.intervalSeconds, 10);
  assert.equal(parsed.warnCrawlers, true);
  assert.equal(parsed.json, true);

  for (const badArgs of [
    ["--targets", "unknown"],
    ["--targets", ""],
    ["--wait-seconds", "-1"],
    ["--interval-seconds", "0"],
    ["--bogus"],
  ]) {
    assert.throws(() => parseCliArgs(badArgs));
  }
});

test("checkNpmRegistry verifies latest version and handles mismatch or HTTP errors", async () => {
  const ok = await checkNpmRegistry({
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async (url, init) => {
      assert.equal(url, "https://registry.npmjs.org/@mushan_bit%2Ffreesound-mcp/latest");
      assert.equal(init?.headers?.["Cache-Control"], "no-cache");
      return jsonResponse({ version: "1.3.0" });
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.actual, "1.3.0");

  // Falls back to packument dist-tags when /latest is CDN-cached after async HTTP 202 publish
  const packumentFallback = await checkNpmRegistry({
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.1",
    fetchImpl: async (url) => {
      if (url.endsWith("/latest")) {
        return jsonResponse({ version: "1.3.0" });
      }
      assert.equal(url, "https://registry.npmjs.org/@mushan_bit%2Ffreesound-mcp");
      return jsonResponse({ "dist-tags": { latest: "1.3.1" } });
    },
  });
  assert.equal(packumentFallback.ok, true);
  assert.equal(packumentFallback.actual, "1.3.1");
  assert.match(packumentFallback.detail, /packument/);

  const stale = await checkNpmRegistry({
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () => jsonResponse({ version: "1.2.2" }),
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.actual, "1.2.2");

  const httpError = await checkNpmRegistry({
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () => new Response("error", { status: 503 }),
  });
  assert.equal(httpError.ok, false);
  assert.match(httpError.detail, /HTTP 503/);
});

test("checkMcpRegistry verifies matching version AND isLatest=true across response shapes", async () => {
  const nestedOk = await checkMcpRegistry({
    mcpName: "io.github.MuShan-bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () =>
      jsonResponse({
        servers: [
          {
            server: { name: "io.github.MuShan-bit/freesound-mcp", version: "1.2.2" },
            _meta: { "io.modelcontextprotocol.registry/official": { isLatest: false } },
          },
          {
            server: { name: "io.github.MuShan-bit/freesound-mcp", version: "1.3.0" },
            _meta: { "io.modelcontextprotocol.registry/official": { isLatest: true } },
          },
        ],
      }),
  });
  assert.equal(nestedOk.ok, true);
  assert.equal(nestedOk.actual, "1.3.0");

  // Version exists, but isLatest is false -> must fail!
  const notLatest = await checkMcpRegistry({
    mcpName: "io.github.MuShan-bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () =>
      jsonResponse({
        servers: [
          {
            server: { name: "io.github.MuShan-bit/freesound-mcp", version: "1.3.0" },
            _meta: { "io.modelcontextprotocol.registry/official": { isLatest: false } },
          },
          {
            server: { name: "io.github.MuShan-bit/freesound-mcp", version: "1.2.2" },
            _meta: { "io.modelcontextprotocol.registry/official": { isLatest: true } },
          },
        ],
      }),
  });
  assert.equal(notLatest.ok, false);
  assert.equal(notLatest.actual, "1.2.2");

  // Missing server
  const empty = await checkMcpRegistry({
    mcpName: "io.github.MuShan-bit/freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () => jsonResponse({ servers: [] }),
  });
  assert.equal(empty.ok, false);
  assert.match(empty.detail, /not found/i);
});

test("checkLobeHub detects stale version or mismatched npm artifact version", async () => {
  const synced = await checkLobeHub({
    lobeHubIdentifier: "mushan-bit-freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () =>
      jsonResponse({
        version: "1.3.0",
        updatedAt: "2026-12-02T10:00:00.000Z",
        artifacts: { npm: { version: "1.3.0" } },
      }),
  });
  assert.equal(synced.ok, true);

  const stale = await checkLobeHub({
    lobeHubIdentifier: "mushan-bit-freesound-mcp",
    version: "1.3.0",
    fetchImpl: async () =>
      jsonResponse({
        version: "1.2.0",
        updatedAt: "2026-11-30T07:43:53.801Z",
        artifacts: { npm: { version: "1.2.0" } },
      }),
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.actual, "1.2.0");
  assert.match(stale.detail, /1\.2\.0/);
});

test("checkGlama verifies all expected tools are indexed on the Glama page", async () => {
  const tools = ["freesound_search", "freesound_get_pack", "freesound_get_analysis"];

  const ok = await checkGlama({
    glamaSlug: "mushan-bit/freesound-mcp",
    expectedTools: tools,
    version: "1.3.0",
    fetchImpl: async () =>
      new Response(
        "<html><body>freesound_search freesound_get_pack freesound_get_analysis</body></html>",
        { status: 200 }
      ),
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.actual, "3/3 tools");

  const stale = await checkGlama({
    glamaSlug: "mushan-bit/freesound-mcp",
    expectedTools: tools,
    version: "1.3.0",
    fetchImpl: async () =>
      new Response("<html><body>freesound_search</body></html>", { status: 200 }),
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.actual, "1/3 tools");
  assert.match(stale.detail, /freesound_get_pack/);
  assert.match(stale.detail, /freesound_get_analysis/);
});

test("pollUntil retries until check succeeds or waitSeconds expires", async () => {
  let now = 0;
  let attempts = 0;
  const result = await pollUntil(
    async () => {
      attempts += 1;
      return attempts >= 3 ? { ok: true, actual: "1.3.0" } : { ok: false, actual: "1.2.0" };
    },
    {
      waitSeconds: 30,
      intervalSeconds: 10,
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    }
  );
  assert.equal(result.ok, true);
  assert.equal(attempts, 3);
  assert.equal(now, 20_000);
});

test("runReleaseChecks separates hard registry failures from advisory crawler lag", async () => {
  const metadata = {
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.0",
    mcpName: "io.github.MuShan-bit/freesound-mcp",
    lobeHubIdentifier: "mushan-bit-freesound-mcp",
    glamaSlug: "mushan-bit/freesound-mcp",
    expectedTools: ["freesound_search", "freesound_get_pack"],
  };

  const fetchImpl = async (url) => {
    if (url.startsWith("https://registry.npmjs.org/")) {
      return jsonResponse({ version: "1.3.0" });
    }
    if (url.startsWith("https://registry.modelcontextprotocol.io/")) {
      return jsonResponse({
        servers: [
          {
            server: { name: metadata.mcpName, version: "1.3.0" },
            _meta: { "io.modelcontextprotocol.registry/official": { isLatest: true } },
          },
        ],
      });
    }
    if (url.startsWith("https://market.lobehub.com/")) {
      return jsonResponse({ version: "1.2.0" });
    }
    if (url.startsWith("https://glama.ai/")) {
      return new Response("<html>freesound_search</html>", { status: 200 });
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  // Strict mode fails when crawlers lag
  const strictReport = await runReleaseChecks({
    metadata,
    warnCrawlers: false,
    fetchImpl,
  });
  assert.equal(strictReport.ok, false);
  assert.equal(strictReport.hasWarnings, false);

  // Advisory mode passes when npm + MCP Registry are synced, while reporting crawler warnings
  const advisoryReport = await runReleaseChecks({
    metadata,
    warnCrawlers: true,
    fetchImpl,
  });
  assert.equal(advisoryReport.ok, true);
  assert.equal(advisoryReport.hasWarnings, true);
  const md = formatSummaryMarkdown(advisoryReport);
  assert.match(md, /\| npm \| PASS \|/);
  assert.match(md, /\| mcp-registry \| PASS \|/);
  assert.match(md, /\| lobehub \| WARN \(crawler lag\) \|/);
  assert.match(md, /\| glama \| WARN \(crawler lag\) \|/);
});

test("runReleaseChecks polls multiple targets in parallel rather than sequentially", async () => {
  const metadata = {
    packageName: "@mushan_bit/freesound-mcp",
    version: "1.3.1",
    mcpName: "io.github.MuShan-bit/freesound-mcp",
    lobeHubIdentifier: "mushan-bit-freesound-mcp",
    glamaSlug: "MuShan-bit/freesound-mcp",
    expectedTools: ["freesound_search", "freesound_get_pack"],
  };

  let inFlight = 0;
  let maxInFlight = 0;
  const fetchImpl = async () => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 10));
    inFlight -= 1;
    return jsonResponse({ version: "1.2.0" });
  };

  const report = await runReleaseChecks({
    metadata,
    targets: ["lobehub", "glama"],
    waitSeconds: 0,
    warnCrawlers: true,
    fetchImpl,
  });

  assert.equal(report.ok, true);
  assert.equal(report.hasWarnings, true);
  assert.equal(maxInFlight, 2);
});
