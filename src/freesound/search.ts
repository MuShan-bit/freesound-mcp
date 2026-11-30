import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import type { RawSound, SearchData, SearchSoundsInput, Sound } from "./types.js";

const SEARCH_FIELDS = "id,name,duration,previews,license";

/**
 * Build the query string for /search/text/.
 *
 * The public surface mirrors the original tool parameters for now; richer
 * filtering is layered on in a follow-up change.
 */
export function buildSearchParams(input: SearchSoundsInput): URLSearchParams {
  const params = new URLSearchParams();
  params.set("query", input.query);
  params.set("fields", SEARCH_FIELDS);

  if (input.maxDuration !== undefined) {
    params.append("filter", `duration:[0 TO ${input.maxDuration}]`);
  }
  if (input.license) {
    params.append("filter", `license:${input.license}`);
  }

  return params;
}

export function toSound(item: RawSound): Sound {
  return {
    id: item.id,
    name: item.name ?? "",
    duration: item.duration ?? 0,
    license: item.license ?? "",
    preview:
      item.previews?.["preview-hq-mp3"] ??
      item.previews?.["preview-lq-mp3"] ??
      item.previews?.["preview-hq-ogg"] ??
      item.previews?.["preview-lq-ogg"] ??
      "",
  };
}

export async function searchSounds(
  input: SearchSoundsInput,
  client: FreesoundClient = defaultClient
): Promise<Sound[]> {
  const data = await client.getJson<SearchData>("/search/text/", {
    params: buildSearchParams(input),
  });

  if (!Array.isArray(data.results)) {
    throw new FreesoundError("Freesound returned an unexpected search response.", {
      code: "INVALID_RESPONSE",
    });
  }

  return data.results.map(toSound);
}
