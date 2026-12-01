import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSound } from "./freesound/sounds.js";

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
- \`minTempo\` / \`maxTempo\`, \`tonality\`, \`loop\`, \`singleEvent\`: AudioCommons acoustic filters (\`ac_tempo\`, \`ac_tonality\`, \`ac_loop\`, \`ac_single_event\`).
- \`isGeotagged\`: restrict to field recordings with geographic coordinates.
- \`rawFilter\`: advanced Freesound Solr filter expression appended to structured filters.

## Sorting and pagination

- \`sort\`: \`score\`, \`duration_asc\`, \`duration_desc\`, \`created_asc\`,
  \`created_desc\`, \`downloads_asc\`, \`downloads_desc\`, \`rating_asc\`, or
  \`rating_desc\`.
- \`page\` and \`pageSize\` (1-150) control pagination.

## Follow-up tools

- \`freesound_get_sound\`: full metadata for one sound.
- \`freesound_similar\`: acoustically/semantically related sounds.
- \`freesound_download\`: preview MP3/OGG (\`hq\`/\`lq\`) or the original upload
  (\`original\`, requires \`FREESOUND_OAUTH_TOKEN\`).
`;

function parseSoundId(uri: URL): number {
  const match = uri.pathname.match(/^\/(\d+)\/?$/);
  if (!match) {
    throw new Error(
      `Invalid sound resource URI "${uri.toString()}". Expected freesound://sounds/<id>.`
    );
  }
  const soundId = Number(match[1]);
  if (!Number.isInteger(soundId) || soundId <= 0) {
    throw new Error(`Invalid sound ID in resource URI "${uri.toString()}".`);
  }
  return soundId;
}

export function registerResources(server: McpServer): void {
  server.registerResource(
    "freesound-license-guide",
    "freesound://guides/licensing",
    {
      title: "Freesound License Guide",
      description:
        "Creative Commons license rules and an attribution template for Freesound sounds.",
      mimeType: "text/markdown",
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
    },
    async (uri) => {
      const details = await getSound(parseSoundId(uri));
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
}
