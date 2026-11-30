import { FreesoundError, errorFromResponse, missingApiKeyError, missingOauthTokenError } from "./errors.js";

const DEFAULT_BASE_URL = "https://freesound.org/apiv2";
const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_MS = 500;
const MAX_RETRY_DELAY_MS = 10_000;

export type AuthMode = "token" | "oauth" | "none";

export interface FreesoundClientOptions {
  apiKey?: string;
  oauthToken?: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export interface FetchOptions {
  params?: URLSearchParams;
  auth?: AuthMode;
  accept?: string;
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

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

  async #fetchOnce(url: string, headers: Record<string, string>): Promise<Response> {
    const fetchImpl: typeof fetch = this.#options.fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    const timeoutMs = this.timeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetchImpl(url, {
        method: "GET",
        headers,
        signal: controller.signal,
        redirect: "follow",
      });
    } catch (error) {
      if (controller.signal.aborted) {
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
    }
  }

  async #sleepBeforeRetry(
    attempt: number,
    retryAfterSeconds: number | undefined
  ): Promise<void> {
    const delay =
      retryAfterSeconds !== undefined
        ? Math.min(retryAfterSeconds * 1000, MAX_RETRY_DELAY_MS)
        : Math.min(
            this.retryBaseMs * 2 ** attempt + Math.floor((this.#options.random ?? Math.random)() * 250),
            MAX_RETRY_DELAY_MS
          );
    await (this.#options.sleep ?? defaultSleep)(delay);
  }

  async fetch(pathOrUrl: string, options: FetchOptions = {}): Promise<Response> {
    const { params, auth = "token", accept } = options;
    const url = this.buildUrl(pathOrUrl, params);
    const headers: Record<string, string> = { ...this.#authHeaders(auth) };
    if (accept) {
      headers.Accept = accept;
    }

    const maxRetries = this.maxRetries;
    let attempt = 0;

    for (;;) {
      let response: Response;
      try {
        response = await this.#fetchOnce(url, headers);
      } catch (error) {
        if (error instanceof FreesoundError && error.retryable && attempt < maxRetries) {
          await this.#sleepBeforeRetry(attempt, undefined);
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
        await this.#sleepBeforeRetry(attempt, retryAfter);
        attempt += 1;
        continue;
      }

      throw await errorFromResponse(response);
    }
  }

  async getJson<T>(pathOrUrl: string, options: FetchOptions = {}): Promise<T> {
    const response = await this.fetch(pathOrUrl, {
      ...options,
      accept: options.accept ?? "application/json",
    });
    try {
      return (await response.json()) as T;
    } catch (error) {
      throw new FreesoundError("Freesound returned a response that is not valid JSON.", {
        code: "INVALID_RESPONSE",
        cause: error,
      });
    }
  }
}

export const defaultClient = new FreesoundClient();
