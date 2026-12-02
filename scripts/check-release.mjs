import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const ALL_TARGETS = ["npm", "mcp-registry", "lobehub", "glama"];
export const HARD_TARGETS = new Set(["npm", "mcp-registry"]);
const NO_CACHE_HEADERS = {
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
};

export function loadProjectMetadata(projectRoot = root) {
  const readJson = (relativePath) =>
    JSON.parse(readFileSync(path.join(projectRoot, relativePath), "utf8"));

  const pkg = readJson("package.json");
  const server = readJson("server.json");
  const lhm = readJson("lhm.plugin.json");
  const expectedTools = Array.isArray(lhm.tools)
    ? lhm.tools.map((tool) => tool?.name).filter((name) => typeof name === "string" && name.length > 0)
    : [];

  return {
    packageName: pkg.name,
    version: pkg.version,
    mcpName: server.name ?? pkg.mcpName,
    lobeHubIdentifier: lhm.identifier,
    glamaSlug: "MuShan-bit/freesound-mcp",
    expectedTools,
  };
}

export function parseCliArgs(argv) {
  const options = {
    version: undefined,
    targets: [...ALL_TARGETS],
    waitSeconds: 0,
    intervalSeconds: 15,
    warnCrawlers: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--version" && argv[i + 1]) {
      options.version = argv[++i].trim().replace(/^v/, "");
    } else if (arg === "--targets" && argv[i + 1]) {
      const requested = argv[++i]
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
      if (requested.length === 0) {
        throw new Error("--targets must list at least one target.");
      }
      for (const target of requested) {
        if (!ALL_TARGETS.includes(target)) {
          throw new Error(
            `Unknown target "${target}". Expected one of: ${ALL_TARGETS.join(", ")}.`
          );
        }
      }
      options.targets = [...new Set(requested)];
    } else if (arg === "--wait-seconds" && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error("--wait-seconds must be a non-negative number.");
      }
      options.waitSeconds = parsed;
    } else if (arg === "--interval-seconds" && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error("--interval-seconds must be a positive number.");
      }
      options.intervalSeconds = parsed;
    } else if (arg === "--warn-crawlers") {
      options.warnCrawlers = true;
    } else if (arg === "--strict-crawlers") {
      options.warnCrawlers = false;
    } else if (arg === "--json") {
      options.json = true;
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  return options;
}

async function fetchWithTimeout(url, fetchImpl = globalThis.fetch, timeoutMs = 15_000, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkNpmRegistry({ packageName, version, fetchImpl = globalThis.fetch }) {
  const encoded = encodeURIComponent(packageName).replace(/^%40/, "@");
  const latestUrl = `https://registry.npmjs.org/${encoded}/latest`;
  const packumentUrl = `https://registry.npmjs.org/${encoded}`;
  try {
    const response = await fetchWithTimeout(latestUrl, fetchImpl, 15_000, {
      headers: { Accept: "application/json", ...NO_CACHE_HEADERS },
    });
    if (!response.ok) {
      return {
        target: "npm",
        ok: false,
        expected: version,
        actual: undefined,
        detail: `HTTP ${response.status} from ${latestUrl}`,
      };
    }
    const payload = await response.json();
    let actual = typeof payload?.version === "string" ? payload.version : undefined;
    if (actual === version) {
      return {
        target: "npm",
        ok: true,
        expected: version,
        actual,
        detail: `${packageName}@latest is ${actual}`,
      };
    }

    // npm's /latest endpoint can lag behind CDN propagation after HTTP 202 async publish.
    // Re-check the abbreviated packument dist-tags before reporting stale.
    try {
      const packumentRes = await fetchWithTimeout(packumentUrl, fetchImpl, 15_000, {
        headers: {
          Accept: "application/vnd.npm.install-v1+json, application/json",
          ...NO_CACHE_HEADERS,
        },
      });
      if (packumentRes.ok) {
        const packument = await packumentRes.json();
        const distTagLatest =
          typeof packument?.["dist-tags"]?.latest === "string"
            ? packument["dist-tags"].latest
            : undefined;
        if (distTagLatest === version) {
          return {
            target: "npm",
            ok: true,
            expected: version,
            actual: distTagLatest,
            detail: `${packageName}@latest is ${distTagLatest} (verified via packument dist-tags)`,
          };
        }
        if (distTagLatest) {
          actual = distTagLatest;
        }
      }
    } catch {
      // Fall back to the /latest result below.
    }

    return {
      target: "npm",
      ok: false,
      expected: version,
      actual,
      detail: `${packageName}@latest is ${actual ?? "<missing>"} (expected ${version})`,
    };
  } catch (error) {
    return {
      target: "npm",
      ok: false,
      expected: version,
      actual: undefined,
      detail: `Failed to query npm registry: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function extractMcpRegistryEntries(payload) {
  if (!payload || !Array.isArray(payload.servers)) {
    return [];
  }
  return payload.servers
    .map((entry) => {
      const server = entry?.server ?? entry;
      const officialMeta =
        entry?._meta?.["io.modelcontextprotocol.registry/official"] ??
        server?._meta?.["io.modelcontextprotocol.registry/official"];
      const isLatest =
        typeof officialMeta?.isLatest === "boolean"
          ? officialMeta.isLatest
          : typeof entry?.isLatest === "boolean"
            ? entry.isLatest
            : false;
      return {
        name: typeof server?.name === "string" ? server.name : undefined,
        version: typeof server?.version === "string" ? server.version : undefined,
        isLatest,
        publishedAt: officialMeta?.publishedAt ?? entry?.publishedAt,
      };
    })
    .filter((item) => item.name !== undefined);
}

export async function checkMcpRegistry({ mcpName, version, fetchImpl = globalThis.fetch }) {
  const url = `https://registry.modelcontextprotocol.io/v0/servers?search=${encodeURIComponent(mcpName)}`;
  try {
    const response = await fetchWithTimeout(url, fetchImpl, 15_000, {
      headers: { Accept: "application/json", ...NO_CACHE_HEADERS },
    });
    if (!response.ok) {
      return {
        target: "mcp-registry",
        ok: false,
        expected: version,
        actual: undefined,
        detail: `HTTP ${response.status} from ${url}`,
      };
    }
    const payload = await response.json();
    const entries = extractMcpRegistryEntries(payload).filter((item) => item.name === mcpName);
    const latest = entries.find((item) => item.isLatest);
    const matchingLatest = entries.find(
      (item) => item.version === version && item.isLatest
    );
    if (matchingLatest) {
      return {
        target: "mcp-registry",
        ok: true,
        expected: version,
        actual: matchingLatest.version,
        detail: `${mcpName} latest version is ${matchingLatest.version} (isLatest: true)`,
      };
    }
    const foundVersions = entries.map((item) => `${item.version}${item.isLatest ? " [latest]" : ""}`);
    return {
      target: "mcp-registry",
      ok: false,
      expected: version,
      actual: latest?.version,
      detail:
        entries.length === 0
          ? `${mcpName} not found in Official MCP Registry`
          : `Expected ${version} with isLatest=true, found: ${foundVersions.join(", ")}`,
    };
  } catch (error) {
    return {
      target: "mcp-registry",
      ok: false,
      expected: version,
      actual: undefined,
      detail: `Failed to query Official MCP Registry: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function checkLobeHub({
  lobeHubIdentifier,
  version,
  fetchImpl = globalThis.fetch,
}) {
  const url = `https://market.lobehub.com/api/v1/plugins/${encodeURIComponent(lobeHubIdentifier)}`;
  try {
    const response = await fetchWithTimeout(url, fetchImpl, 15_000, {
      headers: { Accept: "application/json", ...NO_CACHE_HEADERS },
    });
    if (!response.ok) {
      return {
        target: "lobehub",
        ok: false,
        expected: version,
        actual: undefined,
        detail: `HTTP ${response.status} from ${url}`,
      };
    }
    const payload = await response.json();
    const actual = typeof payload?.version === "string" ? payload.version : undefined;
    const npmArtifactVersion = payload?.artifacts?.npm?.version;
    const updatedAt = payload?.updatedAt;
    const ok =
      actual === version &&
      (npmArtifactVersion === undefined || npmArtifactVersion === version);
    return {
      target: "lobehub",
      ok,
      expected: version,
      actual,
      detail: ok
        ? `LobeHub indexed ${actual}${updatedAt ? ` (updatedAt ${updatedAt})` : ""}`
        : `LobeHub shows version=${actual ?? "<missing>"}${
            npmArtifactVersion ? `, npmArtifact=${npmArtifactVersion}` : ""
          }${updatedAt ? `, updatedAt=${updatedAt}` : ""} (expected ${version})`,
    };
  } catch (error) {
    return {
      target: "lobehub",
      ok: false,
      expected: version,
      actual: undefined,
      detail: `Failed to query LobeHub API: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function checkGlama({
  glamaSlug,
  expectedTools,
  version,
  fetchImpl = globalThis.fetch,
}) {
  const url = `https://glama.ai/mcp/servers/${glamaSlug}`;
  try {
    const response = await fetchWithTimeout(url, fetchImpl, 15_000, {
      headers: { Accept: "text/html,application/xhtml+xml", ...NO_CACHE_HEADERS },
    });
    if (!response.ok) {
      return {
        target: "glama",
        ok: false,
        expected: `${expectedTools.length} tools (${version})`,
        actual: undefined,
        detail: `HTTP ${response.status} from ${url}`,
      };
    }
    const html = await response.text();
    const missing = expectedTools.filter((tool) => !html.includes(tool));
    const ok = missing.length === 0;
    return {
      target: "glama",
      ok,
      expected: `${expectedTools.length} tools`,
      actual: `${expectedTools.length - missing.length}/${expectedTools.length} tools`,
      detail: ok
        ? `Glama page lists all ${expectedTools.length} expected tools`
        : `Glama page is missing ${missing.length} tool(s): ${missing.join(", ")}`,
    };
  } catch (error) {
    return {
      target: "glama",
      ok: false,
      expected: `${expectedTools.length} tools`,
      actual: undefined,
      detail: `Failed to fetch Glama page: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function pollUntil(checkFn, { waitSeconds = 0, intervalSeconds = 15, sleep, now } = {}) {
  const clock = now ?? Date.now;
  const sleeper = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const deadline = clock() + waitSeconds * 1000;

  let result = await checkFn();
  while (!result.ok && clock() < deadline) {
    const remainingMs = Math.max(0, deadline - clock());
    if (remainingMs === 0) {
      break;
    }
    await sleeper(Math.min(intervalSeconds * 1000, remainingMs));
    result = await checkFn();
  }
  return result;
}

export async function runReleaseChecks({
  metadata = loadProjectMetadata(),
  version = metadata.version,
  targets = ALL_TARGETS,
  waitSeconds = 0,
  intervalSeconds = 15,
  warnCrawlers = false,
  fetchImpl = globalThis.fetch,
  sleep,
  now,
} = {}) {
  const runners = {
    npm: () =>
      checkNpmRegistry({ packageName: metadata.packageName, version, fetchImpl }),
    "mcp-registry": () =>
      checkMcpRegistry({ mcpName: metadata.mcpName, version, fetchImpl }),
    lobehub: () =>
      checkLobeHub({
        lobeHubIdentifier: metadata.lobeHubIdentifier,
        version,
        fetchImpl,
      }),
    glama: () =>
      checkGlama({
        glamaSlug: metadata.glamaSlug,
        expectedTools: metadata.expectedTools,
        version,
        fetchImpl,
      }),
  };

  const results = await Promise.all(
    targets.map(async (target) => {
      const check = runners[target];
      const result = await pollUntil(check, {
        waitSeconds,
        intervalSeconds,
        sleep,
        now,
      });
      const advisory = warnCrawlers && !HARD_TARGETS.has(target);
      return { ...result, advisory };
    })
  );

  const hasHardFailure = results.some((item) => !item.ok && !item.advisory);
  const hasWarnings = results.some((item) => !item.ok && item.advisory);

  return {
    version,
    ok: !hasHardFailure,
    hasWarnings,
    results,
  };
}

export function formatSummaryMarkdown(report) {
  const lines = [
    `### Release Registry Sync Check (v${report.version})`,
    "",
    "| Registry | Status | Expected | Actual | Details |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const item of report.results) {
    const status = item.ok ? "PASS" : item.advisory ? "WARN (crawler lag)" : "FAIL";
    lines.push(
      `| ${item.target} | ${status} | ${item.expected ?? "—"} | ${item.actual ?? "—"} | ${item.detail} |`
    );
  }
  lines.push("");
  return lines.join("\n");
}

async function main() {
  const options = parseCliArgs(process.argv.slice(2));
  const metadata = loadProjectMetadata();
  const report = await runReleaseChecks({
    metadata,
    version: options.version ?? metadata.version,
    targets: options.targets,
    waitSeconds: options.waitSeconds,
    intervalSeconds: options.intervalSeconds,
    warnCrawlers: options.warnCrawlers,
  });

  if (options.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(formatSummaryMarkdown(report));
    for (const item of report.results) {
      if (!item.ok && item.advisory && process.env.GITHUB_ACTIONS === "true") {
        process.stdout.write(
          `::warning title=${item.target} sync lag::${item.detail}\n`
        );
      }
    }
  }

  if (!report.ok) {
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
