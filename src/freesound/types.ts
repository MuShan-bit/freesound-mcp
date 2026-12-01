export const AUDIO_QUALITIES = ["hq", "lq", "original"] as const;

export type AudioQuality = (typeof AUDIO_QUALITIES)[number];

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

export const SIMILARITY_SPACES = ["laion_clap", "freesound_classic"] as const;

export type SimilaritySpace = (typeof SIMILARITY_SPACES)[number];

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

/** Detailed metadata returned by the sound instance endpoint. */
export interface SoundDetails {
  id: number;
  name: string;
  description: string;
  tags: string[];
  license: string;
  username: string;
  duration: number;
  type?: string;
  channels?: number;
  samplerate?: number;
  filesize?: number;
  bitrate?: number;
  bitdepth?: number;
  created?: string;
  url?: string;
  downloadUrl?: string;
  previewHqMp3?: string;
  previewLqMp3?: string;
  previewHqOgg?: string;
  previewLqOgg?: string;
  waveformUrl?: string;
  spectrogramUrl?: string;
  downloads?: number;
  rating?: number;
  numRatings?: number;
  numComments?: number;
  category?: string;
  subcategory?: string;
  pack?: string;
  genAiPreference?: string;
}

export interface RawPreviewMap {
  "preview-hq-mp3"?: string;
  "preview-lq-mp3"?: string;
  "preview-hq-ogg"?: string;
  "preview-lq-ogg"?: string;
}

export interface RawImageMap {
  waveform_l?: string;
  waveform_m?: string;
  spectral_l?: string;
  spectral_m?: string;
}

/**
 * Subset of the Freesound sound instance that this server relies on.
 * Unknown fields are tolerated because the API evolves over time.
 */
export interface RawSound {
  id: number;
  name?: string;
  description?: string;
  duration?: number;
  license?: string;
  previews?: RawPreviewMap;
  images?: RawImageMap;
  type?: string;
  username?: string;
  tags?: string[];
  channels?: number;
  samplerate?: number;
  filesize?: number;
  bitrate?: number;
  bitdepth?: number;
  created?: string;
  url?: string;
  download?: string;
  num_downloads?: number;
  avg_rating?: number;
  num_ratings?: number;
  num_comments?: number;
  category?: string;
  subcategory?: string;
  pack?: string;
  gen_ai_preference?: string;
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
  excludeTags?: string[];
  type?: SoundType;
  category?: string;
  username?: string;
  groupByPack?: boolean;
  channels?: number;
  minSamplerate?: number;
  minRating?: number;
  minDownloads?: number;
  minTempo?: number;
  maxTempo?: number;
  tonality?: string;
  loop?: boolean;
  singleEvent?: boolean;
  isGeotagged?: boolean;
  rawFilter?: string;
}

export interface SearchResult {
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  results: Sound[];
}

export interface SimilarSoundsInput {
  soundId: number;
  page?: number;
  pageSize?: number;
  similaritySpace?: SimilaritySpace;
}

export interface DownloadSoundInput {
  soundId: number;
  quality?: AudioQuality;
  downloadDir?: string;
  filename?: string;
}

export interface DownloadResult {
  filePath: string;
  soundId: number;
  name: string;
  quality: AudioQuality;
  format: string;
  bytes: number;
  duration: number;
  license: string;
  sourceUrl: string;
}
