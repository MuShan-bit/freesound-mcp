import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/server";
import { defaultClient, type FreesoundClient } from "./freesound/client.js";
import { getPack } from "./freesound/packs.js";
import { getSound } from "./freesound/sounds.js";

const STATIC_GUIDE_CACHE_HINT = {
  ttlMs: 3_600_000,
  cacheScope: "public" as const,
};

const DYNAMIC_METADATA_CACHE_HINT = {
  ttlMs: 60_000,
  cacheScope: "public" as const,
};

const LICENSING_GUIDE = `# Freesound licenses and attribution

Freesound sounds use Creative Commons licenses. Always read the \`license\` field
returned by \`freesound_search\` or \`freesound_get_sound\` before using a sound.

| License | Commercial use | Attribution | Notes |
| --- | --- | --- | --- |
| Creative Commons 0 (CC0) | Yes | Not required | Public-domain dedication; credit is still appreciated |
| Attribution (CC BY) | Yes | Required | Credit the uploader and link to the source |
| Attribution NonCommercial (CC BY-NC) | No | Required | Non-commercial projects only |

## Attribution template

> "<sound name>" by <username>, licensed under <license>, via Freesound
> (<sound page URL>).

## Checklist

1. Save the sound ID, name, uploader, license, and Freesound page URL.
2. Credit the uploader wherever the sound is used.
3. Link back to the Freesound page when the license requires attribution.
4. Do not use Attribution NonCommercial sounds in commercial work.
5. Keep a copy of the license text with the final project.
`;

const SEARCH_GUIDE = `# Freesound search guide

## Keyword search

- \`query\` accepts words and quoted phrases, for example \`rain "heavy rain"\`.
- Prefix a term with \`-\` to exclude it, for example \`rain -thunder\`.
- Leave \`query\` empty to browse all sounds.

## Filters

- \`license\`: \`Creative Commons 0\`, \`Attribution\`, or \`Attribution NonCommercial\`.
- \`minDuration\` / \`maxDuration\`: seconds.
- \`tags\` / \`excludeTags\`: tags that must be present (AND) or excluded (NOT).
- \`type\`: \`wav\`, \`aif\`, \`aiff\`, \`ogg\`, \`mp3\`, \`m4a\`, or \`flac\`.
- \`category\`: Broad Sound Taxonomy category, for example \`Instrument samples\`.
- \`username\`: uploader name.
- \`channels\`, \`minSamplerate\`, \`minRating\`, \`minDownloads\`: technical and popularity filters.
- \`minTempo\` / \`maxTempo\`, \`tonality\`, \`loop\`, \`singleEvent\`: acoustic descriptor filters (\`bpm\`, \`tonality\`, \`loopable\`, \`single_event\`).
- \`isGeotagged\`: restrict to field recordings with geographic coordinates.
- \`rawFilter\`: advanced Freesound Solr filter expression appended to structured filters.

## Sorting and pagination

- \`sort\`: \`score\`, \`duration_asc\`, \`duration_desc\`, \`created_asc\`,
  \`created_desc\`, \`downloads_asc\`, \`downloads_desc\`, \`rating_asc\`, or
  \`rating_desc\`.
- \`page\` and \`pageSize\` (1-150) control pagination.

## Follow-up tools

- \`freesound_get_sound\`: full metadata for one sound (including \`packId\` when part of a pack).
- \`freesound_get_analysis\`: AudioCommons tempo, tonality, loudness, loop, and timbre metrics.
- \`freesound_get_pack\`: inspect a sound pack and list sounds inside it.
- \`freesound_get_user\`: inspect a creator's profile and curated packs.
- \`freesound_similar\`: acoustically/semantically related sounds.
- \`freesound_download\`: preview MP3/OGG (\`hq\`/\`lq\`, \`previewFormat: "mp3" | "ogg"\`) or the original upload
  (\`original\`, requires \`FREESOUND_OAUTH_TOKEN\`), with optional \`conflictStrategy\` and \`writeAttribution\`.
- \`freesound_batch_download\`: download up to 25 sounds concurrently and auto-generate \`CREDITS.md\`.
- \`freesound_generate_credits\`: generate or refresh \`CREDITS.md\` and \`freesound-manifest.json\`.
`;

function parseNumericId(uri: URL, resourceKind: "sound" | "pack"): number {
  const match = uri.pathname.match(/^\/(\d+)\/?$/);
  if (!match) {
    throw new Error(
      `Invalid ${resourceKind} resource URI "${uri.toString()}". Expected freesound://${resourceKind}s/<id>.`
    );
  }
  const id = Number(match[1]);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`Invalid ${resourceKind} ID in resource URI "${uri.toString()}".`);
  }
  return id;
}

export function registerResources(
  server: McpServer,
  client: FreesoundClient = defaultClient
): void {
  server.registerResource(
    "freesound-license-guide",
    "freesound://guides/licensing",
    {
      title: "Freesound License Guide",
      description:
        "Creative Commons license rules and an attribution template for Freesound sounds.",
      mimeType: "text/markdown",
      cacheHint: STATIC_GUIDE_CACHE_HINT,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.toString(),
          mimeType: "text/markdown",
          text: LICENSING_GUIDE,
        },
      ],
    })
  );

  server.registerResource(
    "freesound-search-guide",
    "freesound://guides/search",
    {
      title: "Freesound Search Guide",
      description:
        "Keyword syntax, filters, sorting, pagination, and follow-up tools for Freesound searches.",
      mimeType: "text/markdown",
      cacheHint: STATIC_GUIDE_CACHE_HINT,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.toString(),
          mimeType: "text/markdown",
          text: SEARCH_GUIDE,
        },
      ],
    })
  );

  server.registerResource(
    "freesound-sound-metadata",
    new ResourceTemplate("freesound://sounds/{soundId}", { list: undefined }),
    {
      title: "Freesound Sound Metadata",
      description:
        "Detailed JSON metadata for a Freesound sound, addressed by freesound://sounds/<id>.",
      mimeType: "application/json",
      cacheHint: DYNAMIC_METADATA_CACHE_HINT,
    },
    async (uri, _variables, ctx) => {
      const details = await getSound(parseNumericId(uri, "sound"), client, {
        signal: ctx.mcpReq.signal,
      });
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(details, null, 2),
          },
        ],
      };
    }
  );

  server.registerResource(
    "freesound-pack-metadata",
    new ResourceTemplate("freesound://packs/{packId}", { list: undefined }),
    {
      title: "Freesound Pack Metadata",
      description:
        "Detailed JSON metadata and first page of sounds for a Freesound pack, addressed by freesound://packs/<id>.",
      mimeType: "application/json",
      cacheHint: DYNAMIC_METADATA_CACHE_HINT,
    },
    async (uri, _variables, ctx) => {
      const pack = await getPack(
        {
          packId: parseNumericId(uri, "pack"),
          includeSounds: true,
        },
        client,
        { signal: ctx.mcpReq.signal }
      );
      return {
        contents: [
          {
            uri: uri.toString(),
            mimeType: "application/json",
            text: JSON.stringify(pack, null, 2),
          },
        ],
      };
    }
  );
}
