import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import {
  SORT_OPTIONS,
  type RawSound,
  type SearchData,
  type SearchResult,
  type SearchSoundsInput,
  type SortOption,
  type Sound,
} from "./types.js";

export const SEARCH_FIELDS =
  "id,name,duration,license,previews,username,tags,type,channels,samplerate,filesize,num_downloads,avg_rating,score";
export const DEFAULT_PAGE_SIZE = 15;
export const MAX_PAGE_SIZE = 150;

const SAFE_FILTER_VALUE = /^[A-Za-z0-9_.+-]+$/;

export interface NormalizedSearchInput extends SearchSoundsInput {
  page: number;
  pageSize: number;
  sort: SortOption;
  groupByPack: boolean;
}

export interface Pagination {
  page: number;
  pageSize: number;
}

function invalidInput(message: string): FreesoundError {
  return new FreesoundError(message, { code: "INVALID_INPUT" });
}

export function normalizePagination(page = 1, pageSize = DEFAULT_PAGE_SIZE): Pagination {
  if (!Number.isInteger(page) || page < 1) {
    throw invalidInput("page must be an integer greater than or equal to 1.");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw invalidInput(
      `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}.`
    );
  }
  return { page, pageSize };
}

/**
 * Freesound uses Solr filter syntax. Multi-word values must be wrapped in
 * double quotes, otherwise only the first word is matched.
 */
export function quoteFilterValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw invalidInput("Filter values must not be empty.");
  }
  if (SAFE_FILTER_VALUE.test(trimmed)) {
    return trimmed;
  }
  return `"${trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function normalizeSearchInput(input: SearchSoundsInput): NormalizedSearchInput {
  const { page, pageSize } = normalizePagination(input.page, input.pageSize);

  const sort = input.sort ?? "score";
  if (!(SORT_OPTIONS as readonly string[]).includes(sort)) {
    throw invalidInput(`sort must be one of: ${SORT_OPTIONS.join(", ")}.`);
  }

  if (
    input.minDuration !== undefined &&
    (!Number.isFinite(input.minDuration) || input.minDuration < 0)
  ) {
    throw invalidInput("minDuration must be a non-negative number of seconds.");
  }
  if (
    input.maxDuration !== undefined &&
    (!Number.isFinite(input.maxDuration) || input.maxDuration <= 0)
  ) {
    throw invalidInput("maxDuration must be a positive number of seconds.");
  }
  if (
    input.minDuration !== undefined &&
    input.maxDuration !== undefined &&
    input.minDuration > input.maxDuration
  ) {
    throw invalidInput("minDuration must be less than or equal to maxDuration.");
  }

  if (
    input.channels !== undefined &&
    (!Number.isInteger(input.channels) || input.channels < 1 || input.channels > 8)
  ) {
    throw invalidInput("channels must be an integer between 1 and 8.");
  }
  if (
    input.minSamplerate !== undefined &&
    (!Number.isInteger(input.minSamplerate) || input.minSamplerate <= 0)
  ) {
    throw invalidInput("minSamplerate must be a positive integer in Hz.");
  }
  if (
    input.minRating !== undefined &&
    (!Number.isFinite(input.minRating) || input.minRating < 0 || input.minRating > 5)
  ) {
    throw invalidInput("minRating must be a number between 0 and 5.");
  }
  if (
    input.minDownloads !== undefined &&
    (!Number.isInteger(input.minDownloads) || input.minDownloads < 0)
  ) {
    throw invalidInput("minDownloads must be a non-negative integer.");
  }
  if (
    input.minTempo !== undefined &&
    (!Number.isFinite(input.minTempo) || input.minTempo < 0)
  ) {
    throw invalidInput("minTempo must be a non-negative number (BPM).");
  }
  if (
    input.maxTempo !== undefined &&
    (!Number.isFinite(input.maxTempo) || input.maxTempo <= 0)
  ) {
    throw invalidInput("maxTempo must be a positive number (BPM).");
  }
  if (
    input.minTempo !== undefined &&
    input.maxTempo !== undefined &&
    input.minTempo > input.maxTempo
  ) {
    throw invalidInput("minTempo must be less than or equal to maxTempo.");
  }

  const tags = input.tags
    ?.map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  const excludeTags = input.excludeTags
    ?.map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);

  return {
    ...input,
    query: input.query.trim(),
    page,
    pageSize,
    sort,
    groupByPack: input.groupByPack ?? false,
    ...(tags ? { tags } : {}),
    ...(excludeTags ? { excludeTags } : {}),
  };
}

function buildFilterFromNormalized(input: NormalizedSearchInput): string | undefined {
  const filters: string[] = [];

  if (input.minDuration !== undefined || input.maxDuration !== undefined) {
    const start = input.minDuration ?? "*";
    const end = input.maxDuration ?? "*";
    filters.push(`duration:[${start} TO ${end}]`);
  }

  const license = input.license?.trim();
  if (license) {
    filters.push(`license:${quoteFilterValue(license)}`);
  }

  for (const tag of input.tags ?? []) {
    filters.push(`tag:${quoteFilterValue(tag)}`);
  }

  for (const tag of input.excludeTags ?? []) {
    filters.push(`-tag:${quoteFilterValue(tag)}`);
  }

  if (input.type) {
    filters.push(`type:${quoteFilterValue(input.type)}`);
  }

  const category = input.category?.trim();
  if (category) {
    filters.push(`category:${quoteFilterValue(category)}`);
  }

  const username = input.username?.trim();
  if (username) {
    filters.push(`username:${quoteFilterValue(username)}`);
  }

  if (input.channels !== undefined) {
    filters.push(`channels:${input.channels}`);
  }

  if (input.minSamplerate !== undefined) {
    filters.push(`samplerate:[${input.minSamplerate} TO *]`);
  }

  if (input.minRating !== undefined) {
    filters.push(`avg_rating:[${input.minRating} TO *]`);
  }

  if (input.minDownloads !== undefined) {
    filters.push(`num_downloads:[${input.minDownloads} TO *]`);
  }

  if (input.minTempo !== undefined || input.maxTempo !== undefined) {
    const start = input.minTempo ?? "*";
    const end = input.maxTempo ?? "*";
    filters.push(`ac_tempo:[${start} TO ${end}]`);
  }

  const tonality = input.tonality?.trim();
  if (tonality) {
    filters.push(`ac_tonality:${quoteFilterValue(tonality)}`);
  }

  if (input.loop !== undefined) {
    filters.push(`ac_loop:${input.loop ? "true" : "false"}`);
  }

  if (input.singleEvent !== undefined) {
    filters.push(`ac_single_event:${input.singleEvent ? "true" : "false"}`);
  }

  if (input.isGeotagged !== undefined) {
    filters.push(`is_geotagged:${input.isGeotagged ? "true" : "false"}`);
  }

  const rawFilter = input.rawFilter?.trim();
  if (rawFilter) {
    filters.push(rawFilter);
  }

  return filters.length > 0 ? filters.join(" ") : undefined;
}

/**
 * Combine every requested condition into a single `filter` parameter.
 * Sending multiple `filter` parameters is not supported by the API: the
 * last one wins, which previously made license filters silently drop the
 * duration constraint (and vice versa).
 */
export function buildFilter(input: SearchSoundsInput): string | undefined {
  return buildFilterFromNormalized(normalizeSearchInput(input));
}

export function buildSearchParams(input: SearchSoundsInput): URLSearchParams {
  const normalized = normalizeSearchInput(input);
  const params = new URLSearchParams();
  params.set("query", normalized.query);
  params.set("fields", SEARCH_FIELDS);
  params.set("page", String(normalized.page));
  params.set("page_size", String(normalized.pageSize));
  params.set("sort", normalized.sort);
  if (normalized.groupByPack) {
    params.set("group_by_pack", "1");
  }

  const filter = buildFilterFromNormalized(normalized);
  if (filter) {
    params.set("filter", filter);
  }

  return params;
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function toSound(item: RawSound): Sound {
  const sound: Sound = {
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

  const username = stringOrUndefined(item.username);
  if (username) {
    sound.username = username;
  }

  if (Array.isArray(item.tags)) {
    const tags = item.tags.filter((tag): tag is string => typeof tag === "string");
    if (tags.length > 0) {
      sound.tags = tags;
    }
  }

  const type = stringOrUndefined(item.type);
  if (type) {
    sound.type = type;
  }

  const channels = numberOrUndefined(item.channels);
  if (channels !== undefined) {
    sound.channels = channels;
  }
  const samplerate = numberOrUndefined(item.samplerate);
  if (samplerate !== undefined) {
    sound.samplerate = samplerate;
  }
  const filesize = numberOrUndefined(item.filesize);
  if (filesize !== undefined) {
    sound.filesize = filesize;
  }
  const downloads = numberOrUndefined(item.num_downloads);
  if (downloads !== undefined) {
    sound.downloads = downloads;
  }
  const rating = numberOrUndefined(item.avg_rating);
  if (rating !== undefined) {
    sound.rating = rating;
  }
  const score = numberOrUndefined(item.score);
  if (score !== undefined) {
    sound.score = score;
  }

  return sound;
}

export function toSearchResult(
  data: SearchData,
  page: number,
  pageSize: number
): SearchResult {
  if (!Array.isArray(data.results)) {
    throw new FreesoundError("Freesound returned an unexpected sound list response.", {
      code: "INVALID_RESPONSE",
    });
  }

  const count = numberOrUndefined(data.count) ?? data.results.length;
  return {
    count,
    page,
    pageSize,
    totalPages: Math.ceil(count / pageSize),
    results: data.results.map(toSound),
  };
}

export async function searchSounds(
  input: SearchSoundsInput,
  client: FreesoundClient = defaultClient
): Promise<SearchResult> {
  const normalized = normalizeSearchInput(input);
  const data = await client.getJson<SearchData>("/search/text/", {
    params: buildSearchParams(normalized),
  });
  return toSearchResult(data, normalized.page, normalized.pageSize);
}
