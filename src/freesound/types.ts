export type AudioQuality = "hq" | "lq";

export const SORT_OPTIONS = [
  "score",
  "duration_desc",
  "duration_asc",
  "created_desc",
  "created_asc",
  "downloads_desc",
  "downloads_asc",
  "rating_desc",
  "rating_asc",
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number];

export const SOUND_TYPES = ["wav", "aif", "aiff", "ogg", "mp3", "m4a", "flac"] as const;

export type SoundType = (typeof SOUND_TYPES)[number];

/** Compact representation returned by search results. */
export interface Sound {
  id: number;
  name: string;
  duration: number;
  license: string;
  preview: string;
  username?: string;
  tags?: string[];
  type?: string;
  channels?: number;
  samplerate?: number;
  filesize?: number;
  downloads?: number;
  rating?: number;
  score?: number;
}

export interface RawPreviewMap {
  "preview-hq-mp3"?: string;
  "preview-lq-mp3"?: string;
  "preview-hq-ogg"?: string;
  "preview-lq-ogg"?: string;
}

/**
 * Subset of the Freesound sound instance that this server relies on.
 * Unknown fields are tolerated because the API evolves over time.
 */
export interface RawSound {
  id: number;
  name?: string;
  duration?: number;
  license?: string;
  previews?: RawPreviewMap;
  type?: string;
  username?: string;
  tags?: string[];
  channels?: number;
  samplerate?: number;
  filesize?: number;
  num_downloads?: number;
  avg_rating?: number;
  score?: number;
  [key: string]: unknown;
}

export interface SearchData {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results: RawSound[];
}

export interface SearchSoundsInput {
  query: string;
  page?: number;
  pageSize?: number;
  sort?: SortOption;
  minDuration?: number;
  maxDuration?: number;
  license?: string;
  tags?: string[];
  type?: SoundType;
  category?: string;
  username?: string;
  groupByPack?: boolean;
}

export interface SearchResult {
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  results: Sound[];
}

export interface DownloadSoundInput {
  soundId: number;
  quality?: AudioQuality;
  downloadDir?: string;
}
