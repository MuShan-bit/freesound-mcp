import { defaultClient, type FreesoundClient } from "./client.js";
import { FreesoundError } from "./errors.js";
import { toPackListResult } from "./packs.js";
import { normalizePagination } from "./search.js";
import type { GetUserInput, PackListData, RawUser, UserProfile } from "./types.js";

function assertUsername(username: string): string {
  const trimmed = username.trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\")) {
    throw new FreesoundError("username must be a valid non-empty Freesound username.", {
      code: "INVALID_INPUT",
    });
  }
  return trimmed;
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function toUserProfile(item: RawUser, fallbackUsername: string): UserProfile {
  const profile: UserProfile = {
    username: stringOrUndefined(item.username) ?? fallbackUsername,
  };

  const url = stringOrUndefined(item.url);
  if (url) {
    profile.url = url;
  }
  const about = stringOrUndefined(item.about);
  if (about) {
    profile.about = about;
  }
  const homePage = stringOrUndefined(item.home_page);
  if (homePage) {
    profile.homePage = homePage;
  }
  const dateJoined = stringOrUndefined(item.date_joined);
  if (dateJoined) {
    profile.dateJoined = dateJoined;
  }
  const numSounds = numberOrUndefined(item.num_sounds);
  if (numSounds !== undefined) {
    profile.numSounds = numSounds;
  }
  const numPacks = numberOrUndefined(item.num_packs);
  if (numPacks !== undefined) {
    profile.numPacks = numPacks;
  }

  const avatar = item.avatar;
  const avatarUrl =
    stringOrUndefined(avatar?.large) ??
    stringOrUndefined(avatar?.medium) ??
    stringOrUndefined(avatar?.small);
  if (avatarUrl) {
    profile.avatarUrl = avatarUrl;
  }

  return profile;
}

export async function getUser(
  input: GetUserInput,
  client: FreesoundClient = defaultClient,
  options: { signal?: AbortSignal } = {}
): Promise<UserProfile> {
  const username = assertUsername(input.username);
  const includePacks = input.includePacks ?? true;
  const pagination = includePacks
    ? normalizePagination(input.page, input.pageSize)
    : undefined;

  const encoded = encodeURIComponent(username);
  const rawUser = await client.getJson<RawUser>(`/users/${encoded}/`, {
    signal: options.signal,
  });
  if (!rawUser || typeof rawUser !== "object" || !stringOrUndefined(rawUser.username)) {
    throw new FreesoundError("Freesound returned an unexpected user response.", {
      code: "INVALID_RESPONSE",
    });
  }

  const profile = toUserProfile(rawUser, username);

  if (includePacks && pagination) {
    const params = new URLSearchParams();
    params.set("page", String(pagination.page));
    params.set("page_size", String(pagination.pageSize));
    const packsData = await client.getJson<PackListData>(`/users/${encoded}/packs/`, {
      params,
      signal: options.signal,
    });
    profile.packs = toPackListResult(packsData, pagination.page, pagination.pageSize);
  }

  return profile;
}
