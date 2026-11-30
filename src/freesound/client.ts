import { FreesoundError, errorFromResponse, missingApiKeyError, missingOauthTokenError } from "./errors.js";

const DEFAULT_BASE_URL = "https://freesound.org/apiv2";
const DEFAULT_TIMEOUT_MS = 20_000;

export type AuthMode = "token" | "oauth" | "none";

export interface FreesoundClientOptions {
  apiKey?: string;
  oauthToken?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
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

/**
 * Thin, testable wrapper around the Freesound REST API.
 *
 * Credentials are resolved lazily on every request so that environment
 * variables set after the module is imported (tests, dotenv loaders, MCP
 * client configuration) are honoured.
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

  async fetch(pathOrUrl: string, options: FetchOptions = {}): Promise<Response> {
    const { params, auth = "token", accept } = options;
    const url = this.buildUrl(pathOrUrl, params);
    const headers: Record<string, string> = { ...this.#authHeaders(auth) };
    if (accept) {
      headers.Accept = accept;
    }

    const fetchImpl: typeof fetch = this.#options.fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    const timeoutMs = this.timeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchImpl(url, {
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

    if (!response.ok) {
      throw await errorFromResponse(response);
    }
    return response;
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
