import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getSoundAnalysis } from "./freesound/analysis.js";
import { defaultClient, type FreesoundClient } from "./freesound/client.js";
import { getPack } from "./freesound/packs.js";
import { searchSounds } from "./freesound/search.js";
import { getSimilarSounds } from "./freesound/similar.js";
import {
  batchDownloadSounds,
  downloadSound,
  generateCredits,
  getSound,
} from "./freesound/sounds.js";
import { getUser } from "./freesound/users.js";
import {
  AUDIO_QUALITIES,
  CONFLICT_STRATEGIES,
  PREVIEW_FORMATS,
  SIMILARITY_SPACES,
  SORT_OPTIONS,
  SOUND_TYPES,
} from "./freesound/types.js";
import { registerPrompts } from "./prompts.js";
import { registerResources } from "./resources.js";
import { VERSION } from "./version.js";

const SERVER_NAME = "freesound-mcp";
const SERVER_INSTRUCTIONS =
  "Search, inspect, find similar, and download Creative Commons sounds from " +
  "Freesound. Always report the license and author returned with each sound, " +
  "and only download audio when the user asked for it.";

const DEFAULT_MAX_TOOL_INPUT_ELEMENTS = 200;
const STATIC_LIST_CACHE_HINT = {
  ttlMs: 3_600_000,
  cacheScope: "public" as const,
};

export interface CreateServerOptions {
  /** Optional Freesound API client instance (defaults to the shared process client). */
  client?: FreesoundClient;
  /** Maximum combined array elements and object members in a single tools/call payload. */
  maxToolInputElements?: number;
}

const SOUND_SUMMARY_SCHEMA = z.object({
  id: z.number().describe("Sound ID"),
  name: z.string().describe("Sound name"),
  duration: z.number().describe("Sound duration in seconds"),
  license: z.string().describe("License name"),
  preview: z.string().describe("Preview audio URL, or an empty string"),
  username: z.string().optional().describe("Uploader username"),
  tags: z.array(z.string()).optional().describe("Sound tags"),
  type: z.string().optional().describe("Original file type"),
  channels: z.number().optional().describe("Number of audio channels"),
  samplerate: z.number().optional().describe("Sample rate in Hz"),
  filesize: z.number().optional().describe("Original file size in bytes"),
  downloads: z.number().optional().describe("Number of downloads"),
  rating: z.number().optional().describe("Average rating (0-5)"),
  score: z.number().optional().describe("Search relevance score"),
});

const SEARCH_RESULT_SCHEMA = z.object({
  count: z.number().describe("Total number of matching sounds"),
  page: z.number().describe("Current page number"),
  pageSize: z.number().describe("Results per page"),
  totalPages: z.number().describe("Total number of pages"),
  results: z.array(SOUND_SUMMARY_SCHEMA),
});

const SOUND_DETAILS_SCHEMA = z.object({
  id: z.number().describe("Sound ID"),
  name: z.string().describe("Sound name"),
  description: z.string().describe("Uploader description"),
  tags: z.array(z.string()).describe("Sound tags"),
  license: z.string().describe("License name"),
  username: z.string().describe("Uploader username"),
  duration: z.number().describe("Sound duration in seconds"),
  type: z.string().optional().describe("Original file type"),
  channels: z.number().optional().describe("Number of audio channels"),
  samplerate: z.number().optional().describe("Sample rate in Hz"),
  filesize: z.number().optional().describe("Original file size in bytes"),
  bitrate: z.number().optional().describe("Encoding bitrate in kbps"),
  bitdepth: z.number().optional().describe("Encoding bit depth"),
  created: z.string().optional().describe("Upload timestamp"),
  url: z.string().optional().describe("Freesound page URL"),
  downloadUrl: z
    .string()
    .optional()
    .describe("Original download endpoint (requires OAuth2)"),
  previewHqMp3: z.string().optional().describe("High quality MP3 preview URL"),
  previewLqMp3: z.string().optional().describe("Low quality MP3 preview URL"),
  previewHqOgg: z.string().optional().describe("High quality OGG preview URL"),
  previewLqOgg: z.string().optional().describe("Low quality OGG preview URL"),
  waveformUrl: z.string().optional().describe("Waveform image URL"),
  spectrogramUrl: z.string().optional().describe("Spectrogram image URL"),
  downloads: z.number().optional().describe("Number of downloads"),
  rating: z.number().optional().describe("Average rating (0-5)"),
  numRatings: z.number().optional().describe("Number of ratings"),
  numComments: z.number().optional().describe("Number of comments"),
  category: z.string().optional().describe("Broad Sound Taxonomy category"),
  subcategory: z.string().optional().describe("Broad Sound Taxonomy subcategory"),
  pack: z.string().optional().describe("Pack API URL, when the sound belongs to a pack"),
  packId: z
    .number()
    .int()
    .optional()
    .describe("Parsed Freesound pack ID, ready to pass to freesound_get_pack"),
  genAiPreference: z
    .string()
    .optional()
    .describe("Uploader preference for generative AI training"),
});

const PACK_SUMMARY_SCHEMA = z.object({
  id: z.number().describe("Pack ID"),
  name: z.string().describe("Pack name"),
  username: z.string().describe("Pack creator username"),
  numSounds: z.number().describe("Number of sounds in the pack"),
  description: z.string().optional().describe("Pack description"),
  created: z.string().optional().describe("Creation timestamp"),
  url: z.string().optional().describe("Freesound web URL for the pack"),
  downloadUrl: z
    .string()
    .optional()
    .describe("Pack ZIP download endpoint (requires OAuth2)"),
});

const PACK_LIST_RESULT_SCHEMA = z.object({
  count: z.number().describe("Total number of packs"),
  page: z.number().describe("Current page number"),
  pageSize: z.number().describe("Results per page"),
  totalPages: z.number().describe("Total number of pages"),
  results: z.array(PACK_SUMMARY_SCHEMA),
});

const PACK_DETAILS_SCHEMA = z.object({
  id: z.number().describe("Pack ID"),
  name: z.string().describe("Pack name"),
  username: z.string().describe("Pack creator username"),
  numSounds: z.number().describe("Number of sounds in the pack"),
  description: z.string().optional().describe("Pack description"),
  created: z.string().optional().describe("Creation timestamp"),
  url: z.string().optional().describe("Freesound web URL for the pack"),
  downloadUrl: z
    .string()
    .optional()
    .describe("Pack ZIP download endpoint (requires OAuth2)"),
  soundsUrl: z.string().optional().describe("Pack sounds API URL"),
  sounds: SEARCH_RESULT_SCHEMA.optional().describe(
    "Paginated list of sounds inside this pack"
  ),
});

const SOUND_ANALYSIS_SCHEMA = z.object({
  soundId: z.number().describe("Freesound sound ID"),
  name: z.string().describe("Sound name"),
  duration: z.number().describe("Sound duration in seconds"),
  available: z
    .boolean()
    .describe("Whether Freesound has audio analysis descriptors for this sound"),
  tempo: z.number().optional().describe("Estimated tempo in BPM (bpm)"),
  tempoConfidence: z
    .number()
    .optional()
    .describe("Confidence score for tempo estimation"),
  tonality: z.string().optional().describe("Estimated musical key/tonality"),
  tonalityConfidence: z
    .number()
    .optional()
    .describe("Confidence score for tonality estimation"),
  noteName: z.string().optional().describe("Dominant musical note name"),
  noteMidi: z.number().optional().describe("Dominant note MIDI number"),
  noteFrequency: z
    .number()
    .optional()
    .describe("Mean fundamental frequency (pitch) in Hz"),
  noteConfidence: z.number().optional().describe("Confidence score for note estimation"),
  loudness: z.number().optional().describe("Integrated loudness in LUFS"),
  dynamicRange: z.number().optional().describe("Dynamic range in dB"),
  loop: z.boolean().optional().describe("Whether the sound is classified as a loop"),
  singleEvent: z
    .boolean()
    .optional()
    .describe("Whether the sound is classified as a single audio event"),
  brightness: z.number().optional().describe("Perceptual brightness score (0-100)"),
  warmth: z.number().optional().describe("Perceptual warmth score (0-100)"),
  hardness: z.number().optional().describe("Perceptual hardness score (0-100)"),
  depth: z.number().optional().describe("Perceptual depth score (0-100)"),
  roughness: z.number().optional().describe("Perceptual roughness score (0-100)"),
  boominess: z.number().optional().describe("Perceptual boominess score (0-100)"),
  sharpness: z.number().optional().describe("Perceptual sharpness score (0-100)"),
  reverb: z.boolean().optional().describe("Whether significant reverb is detected"),
});

const USER_PROFILE_SCHEMA = z.object({
  username: z.string().describe("Freesound username"),
  url: z.string().optional().describe("Freesound profile URL"),
  about: z.string().optional().describe("User biography"),
  homePage: z.string().optional().describe("User external website"),
  dateJoined: z.string().optional().describe("Account creation timestamp"),
  numSounds: z.number().optional().describe("Total uploaded sounds"),
  numPacks: z.number().optional().describe("Total created packs"),
  avatarUrl: z.string().optional().describe("Avatar image URL"),
  packs: PACK_LIST_RESULT_SCHEMA.optional().describe(
    "Paginated list of packs created by this user"
  ),
});

const DOWNLOAD_RESULT_SCHEMA = z.object({
  filePath: z.string().describe("Absolute path of the saved file"),
  soundId: z.number().describe("Freesound sound ID"),
  name: z.string().describe("Sound name"),
  quality: z.enum(AUDIO_QUALITIES).describe("Downloaded quality"),
  format: z.string().describe("File extension without the dot"),
  bytes: z.number().describe("Size of the saved file in bytes"),
  duration: z.number().describe("Sound duration in seconds"),
  license: z.string().describe("License name"),
  sourceUrl: z.string().describe("URL the audio was downloaded from"),
  username: z.string().optional().describe("Uploader username"),
  pageUrl: z.string().optional().describe("Freesound web page URL"),
  skipped: z
    .boolean()
    .optional()
    .describe("True when conflictStrategy='skip' reused an existing local file"),
  creditsPath: z
    .string()
    .optional()
    .describe("Path to CREDITS.md when writeAttribution is enabled"),
  manifestPath: z
    .string()
    .optional()
    .describe("Path to freesound-manifest.json when writeAttribution is enabled"),
});

const ATTRIBUTION_ENTRY_SCHEMA = z.object({
  soundId: z.number().describe("Freesound sound ID"),
  name: z.string().describe("Sound name"),
  username: z.string().describe("Uploader username"),
  license: z.string().describe("Creative Commons license name"),
  url: z.string().describe("Freesound sound page URL"),
  fileName: z.string().optional().describe("Downloaded local filename"),
  quality: z.enum(AUDIO_QUALITIES).optional().describe("Downloaded quality"),
  format: z.string().optional().describe("Audio file format"),
  downloadedAt: z.string().optional().describe("ISO timestamp when recorded"),
});

const BATCH_DOWNLOAD_RESULT_SCHEMA = z.object({
  downloadDir: z.string().describe("Resolved target download directory"),
  total: z.number().describe("Total unique sound IDs requested"),
  succeeded: z.number().describe("Number of sounds downloaded or skipped cleanly"),
  failed: z.number().describe("Number of sounds that failed to download"),
  skipped: z.number().describe("Number of existing files skipped"),
  results: z.array(DOWNLOAD_RESULT_SCHEMA),
  errors: z.array(
    z.object({
      soundId: z.number().describe("Sound ID that failed"),
      error: z.string().describe("Error description"),
    })
  ),
  cancelled: z
    .boolean()
    .optional()
    .describe("True when the batch was cancelled before all sounds finished"),
  timedOut: z
    .boolean()
    .optional()
    .describe("True when the batch hit its timeoutMs deadline and returned partial results"),
  creditsPath: z.string().optional().describe("Path to generated CREDITS.md"),
  manifestPath: z
    .string()
    .optional()
    .describe("Path to generated freesound-manifest.json"),
});

const GENERATE_CREDITS_RESULT_SCHEMA = z.object({
  entries: z.array(ATTRIBUTION_ENTRY_SCHEMA),
  markdown: z.string().describe("Rendered CREDITS.md markdown"),
  hasNonCommercial: z
    .boolean()
    .describe("True if any sound uses an Attribution NonCommercial license"),
  creditsPath: z.string().optional().describe("Path to written CREDITS.md"),
  manifestPath: z
    .string()
    .optional()
    .describe("Path to written freesound-manifest.json"),
});

function errorResult(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text", text: `Freesound MCP error: ${message}` }],
  };
}

function jsonResult<T extends Record<string, unknown>>(
  structuredContent: T
): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(structuredContent, null, 2),
      },
    ],
    structuredContent,
  };
}

export function createServer(options: CreateServerOptions = {}): McpServer {
  const client = options.client ?? defaultClient;
  const server = new McpServer(
    { name: SERVER_NAME, version: VERSION },
    {
      instructions: SERVER_INSTRUCTIONS,
      maxToolInputElements:
        options.maxToolInputElements ?? DEFAULT_MAX_TOOL_INPUT_ELEMENTS,
      cacheHints: {
        "server/discover": STATIC_LIST_CACHE_HINT,
        "tools/list": STATIC_LIST_CACHE_HINT,
        "prompts/list": STATIC_LIST_CACHE_HINT,
        "resources/list": STATIC_LIST_CACHE_HINT,
        "resources/templates/list": STATIC_LIST_CACHE_HINT,
      },
    }
  );

  server.registerTool(
    "freesound_search",
    {
      title: "Freesound Search",
      description:
        "Search Freesound for Creative Commons sounds by keywords, duration, " +
        "license, tags, file type, category, or uploader. Results are paginated " +
        "and can be sorted by relevance, duration, date, downloads, or rating.",
      inputSchema: z.object({
        query: z
          .string()
          .describe("Search keywords. Use an empty string to browse all sounds."),
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Page number, starting at 1 (default 1)"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(150)
          .optional()
          .describe("Results per page, 1-150 (default 15)"),
        sort: z
          .enum(SORT_OPTIONS)
          .optional()
          .describe("Sort order (default 'score')"),
        minDuration: z
          .number()
          .nonnegative()
          .optional()
          .describe("Minimum duration in seconds"),
        maxDuration: z
          .number()
          .positive()
          .optional()
          .describe("Maximum duration in seconds"),
        license: z
          .string()
          .describe(
            "License name, for example 'Creative Commons 0', 'Attribution', or 'Attribution NonCommercial'"
          )
          .optional(),
        tags: z
          .array(z.string())
          .optional()
          .describe("Tags that every result must contain (AND)"),
        excludeTags: z
          .array(z.string())
          .optional()
          .describe("Tags to exclude from results (NOT)"),
        type: z
          .enum(SOUND_TYPES)
          .optional()
          .describe("Original file type"),
        category: z
          .string()
          .optional()
          .describe(
            "Broad Sound Taxonomy category, for example 'Instrument samples'"
          ),
        username: z.string().optional().describe("Uploader username"),
        groupByPack: z
          .boolean()
          .optional()
          .describe("Return at most one sound per pack (default false)"),
        channels: z
          .number()
          .int()
          .min(1)
          .max(8)
          .optional()
          .describe("Exact audio channel count (e.g. 1 for mono, 2 for stereo)"),
        minSamplerate: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Minimum sample rate in Hz (e.g. 44100 or 48000)"),
        minRating: z
          .number()
          .min(0)
          .max(5)
          .optional()
          .describe(
            "Minimum average rating from 0 to 5 (automatically scaled to Freesound's 0-10 Solr index)"
          ),
        minDownloads: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe("Minimum download count"),
        minTempo: z
          .number()
          .nonnegative()
          .optional()
          .describe("Minimum estimated tempo in BPM (bpm)"),
        maxTempo: z
          .number()
          .positive()
          .optional()
          .describe("Maximum estimated tempo in BPM (bpm)"),
        tonality: z
          .string()
          .optional()
          .describe(
            "Musical tonality filter (tonality), e.g. 'C major' or 'A minor'"
          ),
        loop: z
          .boolean()
          .optional()
          .describe("Filter for seamless loops (loopable)"),
        singleEvent: z
          .boolean()
          .optional()
          .describe("Filter for single audio events / one-shots (single_event)"),
        isGeotagged: z
          .boolean()
          .optional()
          .describe("Filter sounds with or without geographic coordinates (is_geotagged)"),
        rawFilter: z
          .string()
          .optional()
          .describe(
            "Optional raw Freesound Solr filter expression appended to structured filters"
          ),
      }),
      outputSchema: SEARCH_RESULT_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await searchSounds(args, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_similar",
    {
      title: "Freesound Similar Sounds",
      description:
        "Find sounds that are acoustically or semantically similar to a reference " +
        "Freesound sound. Results include relevance scores and support pagination.",
      inputSchema: z.object({
        soundId: z
          .number()
          .int()
          .positive()
          .describe("Reference Freesound sound ID"),
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Page number, starting at 1 (default 1)"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(150)
          .optional()
          .describe("Results per page, 1-150 (default 15)"),
        similaritySpace: z
          .enum(SIMILARITY_SPACES)
          .optional()
          .describe("Similarity embedding space (default: API default)"),
      }),
      outputSchema: SEARCH_RESULT_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await getSimilarSounds(args, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_get_sound",
    {
      title: "Freesound Sound Details",
      description:
        "Get detailed metadata for a single Freesound sound: description, author, " +
        "tags, license, technical audio properties, preview URLs, waveform and " +
        "spectrogram images, and the original download endpoint.",
      inputSchema: z.object({
        soundId: z.number().int().positive().describe("Freesound sound ID"),
      }),
      outputSchema: SOUND_DETAILS_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const details = await getSound(args.soundId, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...details });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_download",
    {
      title: "Freesound Download",
      description:
        "Download a Freesound sound to the local filesystem and return the absolute " +
        "path and file metadata. 'hq'/'lq' fetch MP3 or OGG previews; 'original' " +
        "fetches the uploaded file and requires FREESOUND_OAUTH_TOKEN.",
      inputSchema: z.object({
        soundId: z.number().int().positive().describe("ID of the sound to download"),
        quality: z
          .enum(AUDIO_QUALITIES)
          .describe(
            "'hq' or 'lq' for previews, or 'original' for the uploaded file (requires FREESOUND_OAUTH_TOKEN)"
          )
          .optional()
          .default("lq"),
        previewFormat: z
          .enum(PREVIEW_FORMATS)
          .optional()
          .default("mp3")
          .describe("Preferred preview format: 'mp3' (default) or 'ogg'"),
        filename: z
          .string()
          .describe(
            "Optional output filename; unsafe characters are stripped and the correct extension is enforced"
          )
          .optional(),
        downloadDir: z
          .string()
          .describe(
            "Custom download directory, defaults to FREESOUND_DOWNLOAD_DIR or ~/.freesound-mcp/downloads"
          )
          .optional(),
        conflictStrategy: z
          .enum(CONFLICT_STRATEGIES)
          .optional()
          .default("overwrite")
          .describe(
            "How to handle an existing file: 'overwrite' (default), 'skip', or 'rename'"
          ),
        writeAttribution: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "Update CREDITS.md and freesound-manifest.json in downloadDir after saving (default false)"
          ),
      }),
      outputSchema: DOWNLOAD_RESULT_SCHEMA,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await downloadSound(
          {
            soundId: args.soundId,
            quality: args.quality,
            previewFormat: args.previewFormat,
            filename: args.filename,
            downloadDir: args.downloadDir,
            conflictStrategy: args.conflictStrategy,
            writeAttribution: args.writeAttribution,
          },
          client,
          { signal: ctx.mcpReq.signal }
        );
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_batch_download",
    {
      title: "Freesound Batch Download",
      description:
        "Download multiple Freesound sounds (up to 25 per call) with bounded concurrency " +
        "and per-item error isolation. Automatically generates CREDITS.md and " +
        "freesound-manifest.json in the download directory by default. Uses a safe 45s " +
        "default soft deadline (overridable via timeoutMs or FREESOUND_BATCH_TIMEOUT_MS) " +
        "to return partial results cleanly before typical 60s MCP client timeouts; set " +
        "timeoutMs below your client's timeout if shorter, and resume with conflictStrategy='skip'.",
      inputSchema: z.object({
        soundIds: z
          .array(z.number().int().positive())
          .min(1)
          .max(25)
          .describe("List of Freesound sound IDs to download (duplicates are ignored)"),
        quality: z
          .enum(AUDIO_QUALITIES)
          .optional()
          .default("lq")
          .describe(
            "'hq' or 'lq' for previews, or 'original' for uploaded files (requires FREESOUND_OAUTH_TOKEN)"
          ),
        previewFormat: z
          .enum(PREVIEW_FORMATS)
          .optional()
          .default("mp3")
          .describe("Preferred preview format: 'mp3' (default) or 'ogg'"),
        downloadDir: z
          .string()
          .optional()
          .describe(
            "Target directory, defaults to FREESOUND_DOWNLOAD_DIR or ~/.freesound-mcp/downloads"
          ),
        conflictStrategy: z
          .enum(CONFLICT_STRATEGIES)
          .optional()
          .default("overwrite")
          .describe(
            "How to handle existing files: 'overwrite' (default), 'skip', or 'rename'"
          ),
        concurrency: z
          .number()
          .int()
          .min(1)
          .max(5)
          .optional()
          .default(3)
          .describe("Maximum concurrent downloads, 1-5 (default 3)"),
        writeAttribution: z
          .boolean()
          .optional()
          .default(true)
          .describe(
            "Generate/update CREDITS.md and freesound-manifest.json in downloadDir (default true)"
          ),
        timeoutMs: z
          .number()
          .int()
          .positive()
          .optional()
          .describe(
            "Overall soft deadline in ms for the batch (defaults to FREESOUND_BATCH_TIMEOUT_MS or 45000ms to finish cleanly before typical 60s MCP client timeouts); cleanly cancels remaining transfers, removes temporary .part files, and returns partial results for safe retry"
          ),
      }),
      outputSchema: BATCH_DOWNLOAD_RESULT_SCHEMA,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const progressToken = ctx.mcpReq._meta?.progressToken;
        const result = await batchDownloadSounds(args, client, {
          signal: ctx.mcpReq.signal,
          onProgress:
            progressToken === undefined
              ? undefined
              : async (event) => {
                  await ctx.mcpReq.notify({
                    method: "notifications/progress",
                    params: {
                      progressToken,
                      progress: event.completed,
                      total: event.total,
                      message: event.message,
                    },
                  });
                },
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_generate_credits",
    {
      title: "Freesound Generate Credits",
      description:
        "Generate Creative Commons attribution markdown (CREDITS.md) and a structured " +
        "manifest (freesound-manifest.json) from a list of sound IDs and/or an existing " +
        "download directory, flagging any NonCommercial licenses.",
      inputSchema: z.object({
        soundIds: z
          .array(z.number().int().positive())
          .max(25)
          .optional()
          .describe("Optional Freesound sound IDs to look up and include in credits"),
        downloadDir: z
          .string()
          .optional()
          .describe(
            "Directory containing freesound-manifest.json and/or where CREDITS.md should be written"
          ),
        writeFiles: z
          .boolean()
          .optional()
          .describe(
            "Write CREDITS.md and freesound-manifest.json to disk (defaults to true when downloadDir is supplied)"
          ),
      }),
      outputSchema: GENERATE_CREDITS_RESULT_SCHEMA,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await generateCredits(args, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_get_pack",
    {
      title: "Freesound Pack Details",
      description:
        "Get metadata for a Freesound sound pack and optionally list the sounds " +
        "inside it with pagination. Useful for finding matching sounds from the same recording session.",
      inputSchema: z.object({
        packId: z.number().int().positive().describe("Freesound pack ID"),
        includeSounds: z
          .boolean()
          .optional()
          .default(true)
          .describe("Include paginated sounds inside the pack (default true)"),
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Page number for pack sounds, starting at 1 (default 1)"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(150)
          .optional()
          .describe("Pack sounds per page, 1-150 (default 15)"),
      }),
      outputSchema: PACK_DETAILS_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await getPack(args, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_get_analysis",
    {
      title: "Freesound Audio Analysis",
      description:
        "Get AudioCommons acoustic analysis for a sound without downloading it: " +
        "tempo (BPM), tonality/key, dominant pitch, loudness (LUFS), dynamic range, " +
        "loop/single-event flags, and timbral descriptors (brightness, warmth, hardness, etc.).",
      inputSchema: z.object({
        soundId: z.number().int().positive().describe("Freesound sound ID"),
      }),
      outputSchema: SOUND_ANALYSIS_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await getSoundAnalysis(args.soundId, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    "freesound_get_user",
    {
      title: "Freesound User Profile",
      description:
        "Get a Freesound creator's public profile and optionally list their curated sound packs.",
      inputSchema: z.object({
        username: z.string().min(1).describe("Freesound uploader username"),
        includePacks: z
          .boolean()
          .optional()
          .default(true)
          .describe("Include paginated sound packs created by this user (default true)"),
        page: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe("Page number for user packs, starting at 1 (default 1)"),
        pageSize: z
          .number()
          .int()
          .min(1)
          .max(150)
          .optional()
          .describe("User packs per page, 1-150 (default 15)"),
      }),
      outputSchema: USER_PROFILE_SCHEMA,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args, ctx) => {
      try {
        const result = await getUser(args, client, {
          signal: ctx.mcpReq.signal,
        });
        return jsonResult({ ...result });
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  registerResources(server, client);
  registerPrompts(server);

  return server;
}
