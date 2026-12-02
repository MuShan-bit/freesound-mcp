import {
  FreesoundError,
  errorFromResponse,
  missingApiKeyError,
  missingOauthTokenError,
  requestAbortedError,
} from "./errors.js";

const DEFAULT_BASE_URL = "https://freesound.org/apiv2";
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_MS = 500;
const MAX_RETRY_DELAY_MS = 10_000;
const DEFAULT_CACHE_TTL_MS = 60_000;
const DEFAULT_CACHE_MAX_ENTRIES = 200;

export type AuthMode = "token" | "oauth" | "none";

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

export interface FreesoundClientOptions {
  apiKey?: string;
  oauthToken?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  cacheTtlMs?: number;
  cacheMaxEntries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
}

export interface FetchOptions {
  params?: URLSearchParams;
  auth?: AuthMode;
  accept?: string;
  cache?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function readEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function parsePositiveInt(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function parseNonNegativeInt(value: string | undefined): number | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Parse a Retry-After header expressed as seconds or an HTTP date. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return undefined;
  }
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(requestAbortedError(signal.reason));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(requestAbortedError(signal?.reason));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Thin, testable wrapper around the Freesound REST API.
 *
 * Credentials are resolved lazily on every request so that environment
 * variables set after the module is imported (tests, dotenv loaders, MCP
 * client configuration) are honoured. Transient failures (429, 5xx, network
 * errors, timeouts) are retried with exponential backoff and jitter.
 */
export class FreesoundClient {
  readonly #options: FreesoundClientOptions;
  readonly #cache = new Map<string, CacheEntry>();

  constructor(options: FreesoundClientOptions = {}) {
    this.#options = options;
  }

  get baseUrl(): string {
    const baseUrl = this.#options.baseUrl ?? readEnv("FREESOUND_API_BASE_URL") ?? DEFAULT_BASE_URL;
    return baseUrl.replace(/\/+$/, "");
  }

  get timeoutMs(): number {
    return (
      this.#options.timeoutMs ??
      parsePositiveInt(readEnv("FREESOUND_TIMEOUT_MS")) ??
      DEFAULT_TIMEOUT_MS
    );
  }

  get maxRetries(): number {
    const configured =
      this.#options.maxRetries ??
      parseNonNegativeInt(readEnv("FREESOUND_MAX_RETRIES")) ??
      DEFAULT_MAX_RETRIES;
    return Math.min(Math.max(configured, 0), 5);
  }

  get retryBaseMs(): number {
    return (
      this.#options.retryBaseMs ??
      parsePositiveInt(readEnv("FREESOUND_RETRY_BASE_MS")) ??
      DEFAULT_RETRY_BASE_MS
    );
  }

  get cacheTtlMs(): number {
    return (
      this.#options.cacheTtlMs ??
      parseNonNegativeInt(readEnv("FREESOUND_CACHE_TTL_MS")) ??
      DEFAULT_CACHE_TTL_MS
    );
  }

  get cacheMaxEntries(): number {
    return (
      this.#options.cacheMaxEntries ??
      parsePositiveInt(readEnv("FREESOUND_CACHE_MAX_ENTRIES")) ??
      DEFAULT_CACHE_MAX_ENTRIES
    );
  }

  get cacheSize(): number {
    return this.#cache.size;
  }

  clearCache(): void {
    this.#cache.clear();
  }

  buildUrl(pathOrUrl: string, params?: URLSearchParams): string {
    const absolute = /^https?:\/\//i.test(pathOrUrl);
    const url = new URL(absolute ? pathOrUrl : `${this.baseUrl}/${pathOrUrl.replace(/^\/+/, "")}`);
    if (params) {
      for (const [key, value] of params) {
        url.searchParams.append(key, value);
      }
    }
    return url.toString();
  }

  #authHeaders(mode: AuthMode): Record<string, string> {
    if (mode === "none") {
      return {};
    }
    if (mode === "oauth") {
      const token = this.#options.oauthToken ?? readEnv("FREESOUND_OAUTH_TOKEN");
      if (!token) {
        throw missingOauthTokenError();
      }
      return { Authorization: `Bearer ${token}` };
    }
    const apiKey = this.#options.apiKey ?? readEnv("FREESOUND_API_KEY");
    if (!apiKey) {
      throw missingApiKeyError();
    }
    return { Authorization: `Token ${apiKey}` };
  }

  async #fetchOnce(
    url: string,
    headers: Record<string, string>,
    signal?: AbortSignal,
    overrideTimeoutMs?: number
  ): Promise<Response> {
    if (signal?.aborted) {
      throw requestAbortedError(signal.reason);
    }

    const fetchImpl: typeof fetch = this.#options.fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    const timeoutMs = overrideTimeoutMs ?? this.timeoutMs;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = (): void => {
      controller.abort(signal?.reason);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      return await fetchImpl(url, {
        method: "GET",
        headers,
        signal: controller.signal,
        redirect: "follow",
      });
    } catch (error) {
      if (signal?.aborted && !timedOut) {
        throw requestAbortedError(error);
      }
      if (timedOut || controller.signal.aborted) {
        throw new FreesoundError(`Freesound request timed out after ${timeoutMs}ms.`, {
          code: "TIMEOUT",
          retryable: true,
          cause: error,
        });
      }
      throw new FreesoundError(
        "Could not reach the Freesound API. Check your network connection and retry.",
        { code: "NETWORK_ERROR", retryable: true, cause: error }
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async #sleepBeforeRetry(
    attempt: number,
    retryAfterSeconds: number | undefined,
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted) {
      throw requestAbortedError(signal.reason);
    }
    const delay =
      retryAfterSeconds !== undefined
        ? Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS)
        : Math.min(
            this.retryBaseMs * 2 ** attempt + Math.floor((this.#options.random ?? Math.random)() * 250),
            MAX_RETRY_DELAY_MS
          );
    if (this.#options.sleep) {
      await this.#options.sleep(delay);
      if (signal?.aborted) {
        throw requestAbortedError(signal.reason);
      }
      return;
    }
    await defaultSleep(delay, signal);
  }

  async fetch(pathOrUrl: string, options: FetchOptions = {}): Promise<Response> {
    const { params, auth = "token", accept, signal, timeoutMs } = options;
    if (signal?.aborted) {
      throw requestAbortedError(signal.reason);
    }
    const url = this.buildUrl(pathOrUrl, params);
    const headers: Record<string, string> = { ...this.#authHeaders(auth) };
    if (accept) {
      headers.Accept = accept;
    }

    const maxRetries = this.maxRetries;
    let attempt = 0;

    for (;;) {
      if (signal?.aborted) {
        throw requestAbortedError(signal.reason);
      }
      let response: Response;
      try {
        response = await this.#fetchOnce(url, headers, signal, timeoutMs);
      } catch (error) {
        if (error instanceof FreesoundError && error.retryable && attempt < maxRetries) {
          await this.#sleepBeforeRetry(attempt, undefined, signal);
          attempt += 1;
          continue;
        }
        throw error;
      }

      if (response.ok) {
        return response;
      }

      if (isRetryableStatus(response.status) && attempt < maxRetries) {
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        if (response.body) {
          await response.body.cancel().catch(() => undefined);
        }
        await this.#sleepBeforeRetry(attempt, retryAfter, signal);
        attempt += 1;
        continue;
      }

      throw await errorFromResponse(response);
    }
  }

  #now(): number {
    return (this.#options.now ?? Date.now)();
  }

  #readCache<T>(key: string): { hit: true; value: T } | { hit: false } {
    const entry = this.#cache.get(key);
    if (!entry) {
      return { hit: false };
    }
    if (entry.expiresAt <= this.#now()) {
      this.#cache.delete(key);
      return { hit: false };
    }
    // Refresh insertion order for LRU eviction.
    this.#cache.delete(key);
    this.#cache.set(key, entry);
    return { hit: true, value: structuredClone(entry.value) as T };
  }

  #writeCache(key: string, value: unknown, ttlMs: number): void {
    const maxEntries = this.cacheMaxEntries;
    if (ttlMs <= 0 || maxEntries <= 0) {
      return;
    }
    this.#cache.delete(key);
    this.#cache.set(key, {
      value: structuredClone(value),
      expiresAt: this.#now() + ttlMs,
    });
    while (this.#cache.size > maxEntries) {
      const oldestKey = this.#cache.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.#cache.delete(oldestKey);
    }
  }

  async getJson<T>(pathOrUrl: string, options: FetchOptions = {}): Promise<T> {
    if (options.signal?.aborted) {
      throw requestAbortedError(options.signal.reason);
    }
    const auth = options.auth ?? "token";
    const ttlMs = this.cacheTtlMs;
    const useCache = options.cache !== false && auth !== "oauth" && ttlMs > 0;
    const cacheKey = useCache
      ? `${auth}:${this.buildUrl(pathOrUrl, options.params)}`
      : undefined;

    if (cacheKey) {
      const cached = this.#readCache<T>(cacheKey);
      if (cached.hit) {
        return cached.value;
      }
    }

    const response = await this.fetch(pathOrUrl, {
      ...options,
      accept: options.accept ?? "application/json",
    });
    let parsed: T;
    try {
      parsed = (await response.json()) as T;
    } catch (error) {
      throw new FreesoundError("Freesound returned a response that is not valid JSON.", {
        code: "INVALID_RESPONSE",
        cause: error,
      });
    }

    if (cacheKey) {
      this.#writeCache(cacheKey, parsed, ttlMs);
    }
    return parsed;
  }
}

export const defaultClient = new FreesoundClient();
