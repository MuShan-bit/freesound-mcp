import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { normalizePagination, SEARCH_FIELDS, toSearchResult } from "./search.js";
import { getRawSound } from "./sounds.js";
import {
  SIMILARITY_SPACES,
  type SearchData,
  type SearchResult,
  type SimilarSoundsInput,
} from "./types.js";

function assertSoundId(soundId: number): void {
  if (!Number.isInteger(soundId) || soundId <= 0) {
    throw new FreesoundError("soundId must be a positive integer.", {
      code: "INVALID_INPUT",
    });
  }
}

export function buildSimilarParams(input: SimilarSoundsInput): URLSearchParams {
  assertSoundId(input.soundId);
  const { page, pageSize } = normalizePagination(input.page, input.pageSize);

  const params = new URLSearchParams();
  params.set("fields", SEARCH_FIELDS);
  params.set("page", String(page));
  params.set("page_size", String(pageSize));

  if (input.similaritySpace) {
    if (!(SIMILARITY_SPACES as readonly string[]).includes(input.similaritySpace)) {
      throw new FreesoundError(
        `similaritySpace must be one of: ${SIMILARITY_SPACES.join(", ")}.`,
        { code: "INVALID_INPUT" }
      );
    }
    params.set("similarity_space", input.similaritySpace);
  }

  return params;
}

export async function getSimilarSounds(
  input: SimilarSoundsInput,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<SearchResult> {
  const { page, pageSize } = normalizePagination(input.page, input.pageSize);
  const data = await client.getJson<SearchData>(
    `/sounds/${input.soundId}/similar/`,
    { params: buildSimilarParams(input), signal: options.signal }
  );
  const result = toSearchResult(data, page, pageSize);
  if (result.count === 0 && result.results.length === 0) {
    const reference = await getRawSound(input.soundId, client, "id", options);
    if (!reference || typeof reference.id !== "number") {
      throw new FreesoundError("Freesound returned an unexpected sound response.", {
        code: "INVALID_RESPONSE",
      });
    }
  }
  return result;
}
