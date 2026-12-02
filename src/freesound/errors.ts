export type FreesoundErrorCode =
  | "MISSING_API_KEY"
  | "MISSING_OAUTH_TOKEN"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "SERVER_ERROR"
  | "NETWORK_ERROR"
  | "TIMEOUT"
  | "ABORTED"
  | "INVALID_RESPONSE"
  | "INVALID_INPUT"
  | "DOWNLOAD_FAILED"
  | "API_ERROR";

export interface FreesoundErrorOptions {
  code: FreesoundErrorCode;
  status?: number;
  retryable?: boolean;
  cause?: unknown;
}

/**
 * Error raised for every failure that originates from the Freesound API,
 * configuration, or local file handling. Carrying a machine-readable
 * `code` lets tool handlers and tests react without parsing messages.
 */
export class FreesoundError extends Error {
  readonly code: FreesoundErrorCode;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(message: string, options: FreesoundErrorOptions) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "FreesoundError";
    this.code = options.code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export function missingApiKeyError(): FreesoundError {
  return new FreesoundError(
    "FREESOUND_API_KEY is not set. Create an API key at https://freesound.org/docs/api/authentication.html and add it to the MCP server configuration.",
    { code: "MISSING_API_KEY" }
  );
}

export function missingOauthTokenError(): FreesoundError {
  return new FreesoundError(
    "FREESOUND_OAUTH_TOKEN is not set. Downloading original audio files requires a Freesound OAuth2 access token.",
    { code: "MISSING_OAUTH_TOKEN" }
  );
}

export function requestAbortedError(cause?: unknown): FreesoundError {
  return new FreesoundError("Freesound request was cancelled.", {
    code: "ABORTED",
    retryable: false,
    cause,
  });
}

async function readResponseDetail(response: Response): Promise<string> {
  try {
    const text = (await response.text()).trim();
    if (!text) {
      return "";
    }
    try {
      const parsed = JSON.parse(text) as { detail?: unknown; error?: unknown };
      const detail = parsed.detail ?? parsed.error;
      if (typeof detail === "string" && detail.trim()) {
        return detail.trim().slice(0, 300);
      }
    } catch {
      // The body is not JSON; fall through to the raw text.
    }
    return text.slice(0, 300);
  } catch {
    return response.statusText;
  }
}

export async function errorFromResponse(response: Response): Promise<FreesoundError> {
  const status = response.status;
  const detail = await readResponseDetail(response);
  const suffix = detail ? `: ${detail}.` : ".";

  if (status === 401) {
    return new FreesoundError(
      `Freesound rejected the API credentials (401 Unauthorized)${suffix} Check FREESOUND_API_KEY.`,
      { code: "UNAUTHORIZED", status }
    );
  }
  if (status === 403) {
    return new FreesoundError(
      `Freesound denied access (403 Forbidden)${suffix} This resource may require OAuth2 authentication.`,
      { code: "FORBIDDEN", status }
    );
  }
  if (status === 404) {
    return new FreesoundError(`Freesound resource not found (404)${suffix}`, {
      code: "NOT_FOUND",
      status,
    });
  }
  if (status === 429) {
    return new FreesoundError(
      `Freesound rate limit reached (429)${suffix} Wait a moment and retry.`,
      { code: "RATE_LIMITED", status, retryable: true }
    );
  }
  if (status >= 500) {
    return new FreesoundError(`Freesound server error (${status})${suffix} Retry later.`, {
      code: "SERVER_ERROR",
      status,
      retryable: true,
    });
  }
  return new FreesoundError(`Freesound API request failed (${status})${suffix}`, {
    code: "API_ERROR",
    status,
  });
}
