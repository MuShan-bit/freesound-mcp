import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { normalizePagination, SEARCH_FIELDS, toSearchResult } from "./search.js";
import type {
  GetPackInput,
  PackDetails,
  PackListData,
  PackListResult,
  PackSummary,
  RawPack,
  SearchData,
} from "./types.js";

function assertPackId(packId: number): void {
  if (!Number.isInteger(packId) || packId <= 0) {
    throw new FreesoundError("packId must be a positive integer.", {
      code: "INVALID_INPUT",
    });
  }
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Extract the integer pack ID from a Freesound pack API or web URL, such as
 * `https://freesound.org/apiv2/packs/12345/`.
 */
export function parsePackIdFromUrl(url: string | undefined): number | undefined {
  if (!url) {
    return undefined;
  }
  const match = url.match(/\/packs\/(\d+)\/?(?:\?.*)?$/);
  if (!match) {
    return undefined;
  }
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

export function toPackSummary(item: RawPack): PackSummary {
  const pack: PackSummary = {
    id: item.id,
    name: stringOrUndefined(item.name) ?? "",
    username: stringOrUndefined(item.username) ?? "",
    numSounds: numberOrUndefined(item.num_sounds) ?? 0,
  };

  const description = stringOrUndefined(item.description);
  if (description) {
    pack.description = description;
  }
  const created = stringOrUndefined(item.created);
  if (created) {
    pack.created = created;
  }
  const url = stringOrUndefined(item.url);
  if (url) {
    pack.url = url;
  }
  const downloadUrl = stringOrUndefined(item.download);
  if (downloadUrl) {
    pack.downloadUrl = downloadUrl;
  }

  return pack;
}

export function toPackListResult(
  data: PackListData,
  page: number,
  pageSize: number
): PackListResult {
  if (!Array.isArray(data.results)) {
    throw new FreesoundError("Freesound returned an unexpected pack list response.", {
      code: "INVALID_RESPONSE",
    });
  }

  const count = numberOrUndefined(data.count) ?? data.results.length;
  return {
    count,
    page,
    pageSize,
    totalPages: Math.ceil(count / pageSize),
    results: data.results.map(toPackSummary),
  };
}

export async function getPack(
  input: GetPackInput,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<PackDetails> {
  assertPackId(input.packId);
  const includeSounds = input.includeSounds ?? true;
  const pagination = includeSounds
    ? normalizePagination(input.page, input.pageSize)
    : undefined;

  const rawPack = await client.getJson<RawPack>(`/packs/${input.packId}/`, {
    signal: options.signal,
  });
  if (!rawPack || typeof rawPack.id !== "number") {
    throw new FreesoundError("Freesound returned an unexpected pack response.", {
      code: "INVALID_RESPONSE",
    });
  }

  const details: PackDetails = toPackSummary(rawPack);
  const soundsUrl = stringOrUndefined(rawPack.sounds);
  if (soundsUrl) {
    details.soundsUrl = soundsUrl;
  }

  if (includeSounds && pagination) {
    const params = new URLSearchParams();
    params.set("fields", SEARCH_FIELDS);
    params.set("page", String(pagination.page));
    params.set("page_size", String(pagination.pageSize));
    const soundsData = await client.getJson<SearchData>(
      `/packs/${input.packId}/sounds/`,
      { params, signal: options.signal }
    );
    details.sounds = toSearchResult(soundsData, pagination.page, pagination.pageSize);
  }

  return details;
}
