export const AUDIO_QUALITIES = ["hq", "lq", "original"] as const;

export type AudioQuality = (typeof AUDIO_QUALITIES)[number];

export const PREVIEW_FORMATS = ["mp3", "ogg"] as const;

export type PreviewFormat = (typeof PREVIEW_FORMATS)[number];

export const CONFLICT_STRATEGIES = ["overwrite", "skip", "rename"] as const;

export type ConflictStrategy = (typeof CONFLICT_STRATEGIES)[number];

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
  packId?: number;
  genAiPreference?: string;
}

export interface SoundAnalysis {
  soundId: number;
  name: string;
  duration: number;
  available: boolean;
  tempo?: number;
  tempoConfidence?: number;
  tonality?: string;
  tonalityConfidence?: number;
  noteName?: string;
  noteMidi?: number;
  noteFrequency?: number;
  noteConfidence?: number;
  loudness?: number;
  dynamicRange?: number;
  loop?: boolean;
  singleEvent?: boolean;
  brightness?: number;
  warmth?: number;
  hardness?: number;
  depth?: number;
  roughness?: number;
  boominess?: number;
  sharpness?: number;
  reverb?: boolean;
}

export interface RawPack {
  id: number;
  name?: string;
  description?: string;
  username?: string;
  created?: string;
  url?: string;
  num_sounds?: number;
  sounds?: string;
  download?: string;
  [key: string]: unknown;
}

export interface PackSummary {
  id: number;
  name: string;
  username: string;
  numSounds: number;
  description?: string;
  created?: string;
  url?: string;
  downloadUrl?: string;
}

export interface PackDetails extends PackSummary {
  soundsUrl?: string;
  sounds?: SearchResult;
}

export interface GetPackInput {
  packId: number;
  includeSounds?: boolean;
  page?: number;
  pageSize?: number;
}

export interface RawUserAvatar {
  small?: string;
  medium?: string;
  large?: string;
}

export interface RawUser {
  username?: string;
  url?: string;
  about?: string;
  home_page?: string;
  date_joined?: string;
  num_sounds?: number;
  num_packs?: number;
  avatar?: RawUserAvatar;
  [key: string]: unknown;
}

export interface PackListData {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results: RawPack[];
}

export interface PackListResult {
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
  results: PackSummary[];
}

export interface UserProfile {
  username: string;
  url?: string;
  about?: string;
  homePage?: string;
  dateJoined?: string;
  numSounds?: number;
  numPacks?: number;
  avatarUrl?: string;
  packs?: PackListResult;
}

export interface GetUserInput {
  username: string;
  includePacks?: boolean;
  page?: number;
  pageSize?: number;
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
  bpm?: number | null;
  bpm_confidence?: number | null;
  tonality?: string | null;
  tonality_confidence?: number | null;
  note_name?: string | null;
  note_midi?: number | null;
  pitch?: number | null;
  note_confidence?: number | null;
  loudness?: number | null;
  dynamic_range?: number | null;
  loopable?: boolean | null;
  single_event?: boolean | null;
  brightness?: number | null;
  warmth?: number | null;
  hardness?: number | null;
  depth?: number | null;
  roughness?: number | null;
  boominess?: number | null;
  sharpness?: number | null;
  reverbness?: boolean | null;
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
  previewFormat?: PreviewFormat;
  downloadDir?: string;
  filename?: string;
  conflictStrategy?: ConflictStrategy;
  writeAttribution?: boolean;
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
  username?: string;
  pageUrl?: string;
  skipped?: boolean;
  creditsPath?: string;
  manifestPath?: string;
}

export interface BatchDownloadInput {
  soundIds: number[];
  quality?: AudioQuality;
  previewFormat?: PreviewFormat;
  downloadDir?: string;
  conflictStrategy?: ConflictStrategy;
  concurrency?: number;
  writeAttribution?: boolean;
  timeoutMs?: number;
}

export interface BatchDownloadErrorItem {
  soundId: number;
  error: string;
}

export interface BatchDownloadResult {
  downloadDir: string;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  results: DownloadResult[];
  errors: BatchDownloadErrorItem[];
  cancelled?: boolean;
  timedOut?: boolean;
  creditsPath?: string;
  manifestPath?: string;
}

export interface AttributionEntry {
  soundId: number;
  name: string;
  username: string;
  license: string;
  url: string;
  fileName?: string;
  quality?: AudioQuality;
  format?: string;
  downloadedAt?: string;
}

export interface GenerateCreditsInput {
  soundIds?: number[];
  downloadDir?: string;
  writeFiles?: boolean;
}

export interface GenerateCreditsResult {
  entries: AttributionEntry[];
  markdown: string;
  hasNonCommercial: boolean;
  creditsPath?: string;
  manifestPath?: string;
}
