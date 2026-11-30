export type AudioQuality = "hq" | "lq";

/** Compact representation returned by search results. */
export interface Sound {
  id: number;
  name: string;
  duration: number;
  license: string;
  preview: string;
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
  maxDuration?: number;
  license?: string;
}

export interface DownloadSoundInput {
  soundId: number;
  quality?: AudioQuality;
  downloadDir?: string;
}
