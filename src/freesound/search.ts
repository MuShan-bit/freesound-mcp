import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import type { RawSound, SearchData, SearchSoundsInput, Sound } from "./types.js";

const SEARCH_FIELDS = "id,name,duration,previews,license";
const SAFE_FILTER_VALUE = /^[A-Za-z0-9_.+-]+$/;

/**
 * Freesound uses Solr filter syntax. Multi-word values must be wrapped in
 * double quotes, otherwise only the first word is matched.
 */
export function quoteFilterValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new FreesoundError("Filter values must not be empty.", {
      code: "INVALID_INPUT",
    });
  }
  if (SAFE_FILTER_VALUE.test(trimmed)) {
    return trimmed;
  }
  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function assertDuration(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new FreesoundError(`${name} must be a positive number of seconds.`, {
      code: "INVALID_INPUT",
    });
  }
}

/**
 * Combine every requested condition into a single `filter` parameter.
 * Sending multiple `filter` parameters is not supported by the API: the
 * last one wins, which previously made license filters silently drop the
 * duration constraint (and vice versa).
 */
export function buildFilter(input: SearchSoundsInput): string | undefined {
  const filters: string[] = [];

  if (input.maxDuration !== undefined) {
    assertDuration(input.maxDuration, "maxDuration");
    filters.push(`duration:[0 TO ${input.maxDuration}]`);
  }

  const license = input.license?.trim();
  if (license) {
    filters.push(`license:${quoteFilterValue(license)}`);
  }

  return filters.length > 0 ? filters.join(" ") : undefined;
}

export function buildSearchParams(input: SearchSoundsInput): URLSearchParams {
  const params = new URLSearchParams();
  params.set("query", input.query);
  params.set("fields", SEARCH_FIELDS);

  const filter = buildFilter(input);
  if (filter) {
    params.set("filter", filter);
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
