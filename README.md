<h1 align="center">Freesound MCP</h1>

<p align="center">
  <strong>Search, inspect, and download Creative Commons sounds from Freesound inside any MCP-compatible AI client.</strong>
</p>

<p align="center">
  <a href="https://github.com/MuShan-bit/freesound-mcp/actions/workflows/ci.yml">
    <img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/MuShan-bit/freesound-mcp/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white">
  </a>
  <a href="https://www.npmjs.com/package/@mushan_bit/freesound-mcp">
    <img alt="npm version" src="https://img.shields.io/npm/v/@mushan_bit/freesound-mcp?style=flat-square&logo=npm&logoColor=white">
  </a>
  <a href="https://www.npmjs.com/package/@mushan_bit/freesound-mcp">
    <img alt="npm downloads" src="https://img.shields.io/npm/dm/@mushan_bit/freesound-mcp?style=flat-square&logo=npm&logoColor=white">
  </a>
  <a href="LICENSE">
    <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green?style=flat-square">
  </a>
  <a href="https://nodejs.org">
    <img alt="Node.js 20 or newer" src="https://img.shields.io/badge/node-%3E%3D20-339933?style=flat-square&logo=nodedotjs&logoColor=white">
  </a>
  <a href="https://lobehub.com/mcp/mushan-bit-freesound-mcp">
    <img alt="LobeHub MCP version" src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fmarket.lobehub.com%2Fapi%2Fv1%2Fplugins%2Fmushan-bit-freesound-mcp&query=%24.version&label=LobeHub%20MCP&prefix=v&color=blue&style=flat-square">
  </a>
  <a href="https://lobehub.com/mcp/mushan-bit-freesound-mcp?activeTab=score">
    <img alt="LobeHub MCP score" src="https://img.shields.io/badge/MCP%20Score-88%2F100%20%C2%B7%20A-brightgreen?style=flat-square">
  </a>
  <a href="https://glama.ai/mcp/servers/mushan-bit/freesound-mcp">
    <img alt="Glama MCP rating" src="https://glama.ai/mcp/servers/mushan-bit/freesound-mcp/badges/score.svg">
  </a>
</p>

---

A [Model Context Protocol](https://modelcontextprotocol.io/) server that lets AI
applications search, inspect, discover similar sounds, and download audio from
[Freesound](https://freesound.org/) using natural language.

Freesound-MCP speaks MCP over stdio, keeps no database, and runs as a single
Node.js process. It is designed for Claude Desktop, Cursor, VS Code, and any
other MCP-compatible host.

## Contents

- [Overview](#overview)
- [Tools](#tools)
- [Resources](#resources)
- [Prompts](#prompts)
- [Requirements](#requirements)
- [Installation](#installation)
- [Directory listings](#directory-listings)
- [Configuration](#configuration)
- [Usage](#usage)
- [Security and licensing](#security-and-licensing)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)
- [Acknowledgments](#acknowledgments)

## Overview

- 🔍 **Search** by keywords with pagination, sorting, duration ranges, license,
  tags, file type, category, uploader, and pack grouping.
- 🎵 **Inspect** full metadata for a single sound: description, author, license,
  technical audio properties, preview URLs, and waveform/spectrogram images.
- 🔗 **Discover similar** sounds using Freesound's acoustic and semantic
  similarity spaces, with relevance scores.
- ⬇️ **Download** preview MP3/OGG files, or the original upload when OAuth2 is
  configured. Files are streamed to disk and safely named.
- 📎 **Resources and prompts** for license guidance, search syntax, attribution,
  and layered sound-design workflows.
- 🛡️ **Resilient** requests with timeouts, exponential backoff, and
  `Retry-After` support.

## Tools

| Tool | Description | Read-only |
| --- | --- | --- |
| `freesound_search` | Search sounds with filters, sorting, and pagination | Yes |
| `freesound_similar` | Find sounds similar to a reference sound | Yes |
| `freesound_get_sound` | Get detailed metadata for one sound | Yes |
| `freesound_download` | Download a preview or original file to disk | No |

### `freesound_search`

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `query` | string | — (required) | Keywords; pass an empty string to browse all sounds |
| `page` | integer | `1` | Page number |
| `pageSize` | integer | `15` | Results per page, 1-150 |
| `sort` | string | `score` | `score`, `duration_asc`, `duration_desc`, `created_asc`, `created_desc`, `downloads_asc`, `downloads_desc`, `rating_asc`, or `rating_desc` |
| `minDuration` | number | — | Minimum duration in seconds |
| `maxDuration` | number | — | Maximum duration in seconds |
| `license` | string | — | `Creative Commons 0`, `Attribution`, or `Attribution NonCommercial`; values with spaces are quoted automatically |
| `tags` | string[] | — | Tags that every result must contain (AND) |
| `type` | string | — | `wav`, `aif`, `aiff`, `ogg`, `mp3`, `m4a`, or `flac` |
| `category` | string | — | Broad Sound Taxonomy category, for example `Instrument samples` |
| `username` | string | — | Uploader username |
| `groupByPack` | boolean | `false` | Return at most one sound per pack |

Returns `count`, `page`, `pageSize`, `totalPages`, and `results`. Each result
contains `id`, `name`, `duration`, `license`, `preview`, and, when available,
`username`, `tags`, `type`, `channels`, `samplerate`, `filesize`, `downloads`,
`rating`, and `score`.

```json
{
  "count": 128,
  "page": 1,
  "pageSize": 15,
  "totalPages": 9,
  "results": [
    {
      "id": 123456,
      "name": "Rain on a tin roof",
      "duration": 12.4,
      "license": "Creative Commons 0",
      "preview": "https://cdn.freesound.org/previews/...",
      "username": "fieldrecordist",
      "tags": ["rain", "ambience"],
      "type": "wav",
      "samplerate": 48000,
      "downloads": 421,
      "rating": 4.6
    }
  ]
}
```

### `freesound_similar`

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `soundId` | integer | — (required) | Reference Freesound sound ID |
| `page` | integer | `1` | Page number |
| `pageSize` | integer | `15` | Results per page, 1-150 |
| `similaritySpace` | string | API default | `laion_clap` (semantic + acoustic) or `freesound_classic` (low-level acoustic features) |

Returns the same paginated structure as `freesound_search`, including a
relevance `score` for every result.

### `freesound_get_sound`

| Parameter | Type | Description |
| --- | --- | --- |
| `soundId` | integer | Freesound sound ID (required) |

Returns `id`, `name`, `description`, `tags`, `license`, `username`, and
`duration`, plus optional `type`, `channels`, `samplerate`, `filesize`,
`bitrate`, `bitdepth`, `created`, `url`, `downloadUrl`, `previewHqMp3`,
`previewLqMp3`, `previewHqOgg`, `previewLqOgg`, `waveformUrl`,
`spectrogramUrl`, `downloads`, `rating`, `numRatings`, `numComments`,
`category`, `subcategory`, `pack`, and `genAiPreference`.

`downloadUrl` points at the original file endpoint and requires OAuth2.

### `freesound_download`

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `soundId` | integer | — (required) | Freesound sound ID |
| `quality` | string | `lq` | `hq`/`lq` for previews, or `original` for the uploaded file |
| `filename` | string | generated | Output filename; unsafe characters are stripped and the extension is enforced |
| `downloadDir` | string | `~/.freesound-mcp/downloads` | Target directory; supports `~` |

Returns `filePath`, `soundId`, `name`, `quality`, `format`, `bytes`,
`duration`, `license`, and `sourceUrl`.

Notes:

- Preview downloads do not require OAuth2 and are MP3/OGG transcodes, not the
  original upload.
- `quality: "original"` requires `FREESOUND_OAUTH_TOKEN` and downloads the file
  as uploaded.
- Files are streamed to a temporary file and atomically renamed, so an
  interrupted download never leaves a partial file under the final name.

## Resources

MCP resources provide reference material and live metadata that clients can
attach as context.

| URI | Description |
| --- | --- |
| `freesound://guides/licensing` | Creative Commons license table, attribution template, and checklist |
| `freesound://guides/search` | Keyword syntax, filters, sorting, pagination, and follow-up tools |
| `freesound://sounds/{soundId}` | Detailed JSON metadata for one sound (resource template) |

## Prompts

Prompt templates guide the model through common Freesound workflows.

| Prompt | Arguments | Description |
| --- | --- | --- |
| `freesound_search_plan` | `brief`, optional `maxDuration`, `license` | Plan and execute a filtered search |
| `freesound_license_attribution` | `soundName`, `author`, `license`, optional `sourceUrl` | Generate attribution text and license obligations |
| `freesound_sound_design_palette` | `scene`, optional `mood`, `maxDuration` | Build a layered ambience/foley/accent palette |

## Requirements

- Node.js 20 or newer
- npm 9 or newer (or pnpm/yarn)
- A Freesound API key from the
  [Freesound API documentation](https://freesound.org/docs/api/authentication.html)
- Optional: a Freesound OAuth2 access token for original-quality downloads

## Installation

### From npm

```bash
npx -y @mushan_bit/freesound-mcp
```

The server speaks MCP over stdio, so it is normally launched by your MCP client
rather than run by hand.

### From source

```bash
git clone https://github.com/MuShan-bit/freesound-mcp.git
cd freesound-mcp
npm ci
npm run build
```

## Directory listings

- [npm](https://www.npmjs.com/package/@mushan_bit/freesound-mcp)
- [LobeHub MCP](https://lobehub.com/mcp/mushan-bit-freesound-mcp)
- [Glama](https://glama.ai/mcp/servers/mushan-bit/freesound-mcp)
- [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.MuShan-bit%2Ffreesound-mcp)

## Configuration

### Environment variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FREESOUND_API_KEY` | Yes | — | API token used for search and metadata requests |
| `FREESOUND_OAUTH_TOKEN` | No | — | OAuth2 access token for `quality: "original"` downloads |
| `FREESOUND_DOWNLOAD_DIR` | No | `~/.freesound-mcp/downloads` | Default download directory |
| `FREESOUND_TIMEOUT_MS` | No | `20000` | Per-request timeout in milliseconds |
| `FREESOUND_MAX_RETRIES` | No | `2` | Retries for 429/5xx, timeouts, and network errors (0-5) |
| `FREESOUND_RETRY_BASE_MS` | No | `500` | Base delay for exponential backoff |
| `FREESOUND_API_BASE_URL` | No | `https://freesound.org/apiv2` | API base URL override (testing or proxy) |

Requests that receive `429 Too Many Requests` honour the `Retry-After` header
(up to 10 seconds) before retrying. Other retryable failures use exponential
backoff with jitter.

### Claude Desktop

Add this to `claude_desktop_config.json`:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "freesound": {
      "command": "npx",
      "args": ["-y", "@mushan_bit/freesound-mcp"],
      "env": {
        "FREESOUND_API_KEY": "your_freesound_api_key"
      }
    }
  }
}
```

To run a local build instead:

```json
{
  "mcpServers": {
    "freesound": {
      "command": "node",
      "args": ["/absolute/path/to/freesound-mcp/build/index.js"],
      "env": {
        "FREESOUND_API_KEY": "your_freesound_api_key",
        "FREESOUND_OAUTH_TOKEN": "optional_oauth2_token"
      }
    }
  }
}
```

Restart the client after editing the configuration.

### Cursor

Add the same `mcpServers` object to `~/.cursor/mcp.json` (global) or
`.cursor/mcp.json` (project).

### VS Code

Add the server to `.vscode/mcp.json`:

```json
{
  "servers": {
    "freesound": {
      "command": "npx",
      "args": ["-y", "@mushan_bit/freesound-mcp"],
      "env": {
        "FREESOUND_API_KEY": "your_freesound_api_key"
      }
    }
  }
}
```

## Usage

Ask your AI client in natural language:

- "Find me a rainforest ambience under 30 seconds with a Creative Commons 0 license."
- "Search for CC0 piano samples, newest first, 5 per page."
- "Show me the details for sound #123456."
- "Find sounds similar to #123456."
- "Download sound #123456 as a high-quality preview."
- "Download the original file for #123456." (requires OAuth2)

The model calls the tools above and reports the license and author returned by
Freesound.

## Security and licensing

- Keep `FREESOUND_API_KEY` and `FREESOUND_OAUTH_TOKEN` secret. Pass them through
  your MCP client's `env` block, never through source control.
- Freesound content is licensed under Creative Commons terms. Check the
  `license` field before use, credit the author, and respect
  `Attribution NonCommercial` restrictions.
- `freesound_download` writes to the local filesystem. Choose a writable
  `downloadDir` and avoid running the server with elevated privileges.
- Filenames supplied by callers are sanitized, and downloads are written to a
  temporary file before being renamed into place.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `401 Unauthorized` | Check `FREESOUND_API_KEY` and restart the client |
| `429 Too Many Requests` | Lower request frequency or increase `FREESOUND_MAX_RETRIES`; Freesound enforces API quotas |
| `FREESOUND_OAUTH_TOKEN is not set` | Set an OAuth2 token to use `quality: "original"` |
| "does not expose a downloadable preview" | The sound has no previews; try another sound or original download |
| Download fails with `EACCES`/`ENOENT` | Choose a writable `downloadDir` |
| Server missing from the client | Run `npm run build`, use an absolute path, and check the client's MCP logs |

## Development

```bash
npm ci
npm run build       # compile TypeScript to build/
npm run typecheck   # type-check without emitting
npm test            # build + run the node:test suite
npm start           # run the compiled stdio server
```

The test suite uses Node's built-in test runner and mocks `fetch`, so it runs
offline without a Freesound API key. The runner collects `*.test.js` files
explicitly, so `npm test` also works on Node.js 20 and Windows shells. CI runs
the same commands on Node.js 20, 22, and 24.

Project layout:

- `src/index.ts` — stdio entry point and shutdown handling
- `src/server.ts` — MCP tool registration, schemas, and error mapping
- `src/freesound/client.ts` — authenticated HTTP client, timeouts, retries
- `src/freesound/search.ts` — search parameters, filters, and result mapping
- `src/freesound/similar.ts` — similar-sounds endpoint
- `src/freesound/sounds.ts` — sound details, preview/original downloads
- `src/freesound/errors.ts` — structured error types
- `src/resources.ts` — MCP resources and the sound metadata template
- `src/prompts.ts` — MCP prompt templates
- `server.json` — official MCP Registry metadata
- `test/` — unit tests, in-memory MCP tests, and a real stdio end-to-end test

## Contributing

Contributions are welcome! Please open an issue first for major changes, then
submit a pull request. Keep the test suite green and update the README and
CHANGELOG for user-visible changes.

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for
details.

## Acknowledgments

- [Freesound](https://freesound.org/) for the audio resources and API
- [Model Context Protocol SDK](https://github.com/modelcontextprotocol/sdk)
- [LobeHub](https://lobehub.com/mcp) for the MCP directory badge
