# Freesound-MCP

[![CI](https://github.com/MuShan-bit/freesound-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/MuShan-bit/freesound-mcp/actions/workflows/ci.yml)
[![MCP Badge](https://lobehub.com/badge/mcp/mushan-bit-freesound-mcp)](https://lobehub.com/mcp/mushan-bit-freesound-mcp)

A Model Context Protocol (MCP) server that enables AI applications to search and download audio resources from the [Freesound](https://freesound.org/) platform via natural language commands.

## Overview

Freesound-MCP is designed to simplify the integration of copyright-free sound resources into AI tools. It follows the Model Context Protocol standard and communicates with host applications via stdin/stdout. The server provides two main capabilities:

- 🔍 **Search Sounds**: Search by keywords with pagination, sorting, and filters for duration, license, tags, file type, category, and uploader
- 🔗 **Similar Sounds**: Discover acoustically and semantically related sounds with relevance scores
- ⬇️ **Download Sounds**: Download preview MP3s by sound ID and save them locally
- 🎵 **Metadata Support**: Inspect full sound details (author, license, tags, sample rate, preview links, waveform images) with `freesound_get_sound`

## Features

- Lightweight MCP server built with Node.js
- Standard input/output communication mechanism compliant with MCP protocol
- Secure API key management through environment variables
- Automatic retries with exponential backoff for rate limits, 5xx responses, timeouts, and network errors
- No database required - simple, stateless design

## Prerequisites

- Node.js 20 or newer
- npm or yarn package manager
- A Freesound API key (get one at [Freesound API page](https://freesound.org/docs/api/authentication.html))

## Installation

1. Clone the repository:
```bash
git clone https://github.com/MuShan-bit/freesound-mcp.git
cd freesound-mcp
```

2. Install dependencies:
```bash
npm install
```

3. Build the project:
```bash
npm run build
```

## Setup

1. Get your Freesound API key from [Freesound API page](https://freesound.org/docs/api/authentication.html)

2. Set your API key as an environment variable:
```bash
export FREESOUND_API_KEY=your_freesound_api_key_here

# Optional: required only for original (non-preview) downloads
export FREESOUND_OAUTH_TOKEN=your_freesound_oauth2_access_token

# Optional: default download directory
export FREESOUND_DOWNLOAD_DIR=~/freesound-downloads
```

### Environment variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FREESOUND_API_KEY` | Yes | — | Freesound API token used for search and metadata requests |
| `FREESOUND_OAUTH_TOKEN` | No | — | OAuth2 access token required for `quality: "original"` downloads |
| `FREESOUND_DOWNLOAD_DIR` | No | `~/.freesound-mcp/downloads` | Default download directory |
| `FREESOUND_TIMEOUT_MS` | No | `20000` | Per-request timeout in milliseconds |
| `FREESOUND_MAX_RETRIES` | No | `2` | Retries for 429/5xx, timeouts, and network errors (0-5) |
| `FREESOUND_RETRY_BASE_MS` | No | `500` | Base delay for exponential backoff |
| `FREESOUND_API_BASE_URL` | No | `https://freesound.org/apiv2` | API base URL override (testing or proxy) |

Requests that receive `429 Too Many Requests` honour the `Retry-After` header
(up to 10 seconds) before retrying. Other retryable failures use exponential
backoff with jitter.

## Configuration in Claude Desktop

To configure this MCP server in Claude Desktop:

1. Open Claude Desktop preferences
2. Navigate to "Beta Features" → "Model Context Protocol (MCP) Tools"
3. Click "Configure" to manage MCP servers
4. Add a new server configuration with these details:
   - Name: "Freesound MCP"
   - Command: `node` 
   - Arguments: `/path/to/freesound-mcp/build/index.js` (after running `npm run build`)
   - Environment Variables: Ensure `FREESOUND_API_KEY` is available to the process
5. Save the configuration and restart Claude

After restarting Claude, you'll be able to use the Freesound tools in your conversations.

## Usage

Once configured in Claude, you can use natural language commands such as:

- "Find me a rainforest ambient sound under 30 seconds"
- "Search for CC0 piano samples, newest first, 5 per page"
- "Show me the details for sound #123456"
- "Find sounds similar to #123456"
- "Download sound #123456 as high quality"

### Available Tools

#### 1. Freesound Search (`freesound_search`)

Search for sounds on Freesound by providing keywords and optional filters.

Parameters:
- `query` (required): Search keywords; pass an empty string to browse all sounds
- `page` (optional): Page number, starting at 1 (default `1`)
- `pageSize` (optional): Results per page, 1-150 (default `15`)
- `sort` (optional): `score` (default), `duration_asc`, `duration_desc`, `created_asc`, `created_desc`, `downloads_asc`, `downloads_desc`, `rating_asc`, or `rating_desc`
- `minDuration` / `maxDuration` (optional): Duration range in seconds
- `license` (optional): License name, for example `Creative Commons 0`, `Attribution`, or `Attribution NonCommercial`. Values containing spaces are quoted automatically
- `tags` (optional): Tags that every result must contain (AND)
- `type` (optional): Original file type (`wav`, `aif`, `aiff`, `ogg`, `mp3`, `m4a`, or `flac`)
- `category` (optional): Broad Sound Taxonomy category, for example `Instrument samples`
- `username` (optional): Uploader username
- `groupByPack` (optional): Return at most one sound per pack (default `false`)

Returns:
- `count`: Total number of matching sounds
- `page`, `pageSize`, `totalPages`: Pagination metadata
- `results`: Array of sound objects containing:
  - `id`, `name`, `duration`, `license`, `preview`
  - `username`, `tags`, `type`, `channels`, `samplerate`, `filesize`, `downloads`, `rating`, `score` (when provided by the API)

#### 2. Freesound Sound Details (`freesound_get_sound`)

Get detailed metadata for a single sound, including its description, author,
license, technical audio properties, preview URLs, and visualization links.

Parameters:
- `soundId` (required): Freesound sound ID

Returns:
- `id`, `name`, `description`, `tags`, `license`, `username`, `duration`
- `type`, `channels`, `samplerate`, `filesize`, `bitrate`, `bitdepth`, `created`
- `url`, `downloadUrl` (the original download endpoint requires OAuth2)
- `previewHqMp3`, `previewLqMp3`, `previewHqOgg`, `previewLqOgg`
- `waveformUrl`, `spectrogramUrl`
- `downloads`, `rating`, `numRatings`, `numComments`
- `category`, `subcategory`, `pack`, `genAiPreference`

#### 3. Freesound Similar Sounds (`freesound_similar`)

Find sounds that are acoustically or semantically similar to a reference sound.
This is useful for building variations of a sound effect or discovering
complementary ambiences.

Parameters:
- `soundId` (required): Reference Freesound sound ID
- `page` (optional): Page number, starting at 1 (default `1`)
- `pageSize` (optional): Results per page, 1-150 (default `15`)
- `similaritySpace` (optional): `laion_clap` (semantic + acoustic) or `freesound_classic` (low-level acoustic features); uses the API default when omitted

Returns: the same paginated structure as `freesound_search`, including a
relevance `score` for every result.

#### 4. Freesound Download (`freesound_download`)

Download a preview MP3/OGG, or the original uploaded file when OAuth2 is configured.

Parameters:
- `soundId` (required): ID of the sound to download
- `quality` (optional): `hq` or `lq` for previews, or `original` for the uploaded file (default `lq`). `original` requires `FREESOUND_OAUTH_TOKEN`
- `filename` (optional): Output filename. Path separators and unsafe characters are stripped, and the correct extension is enforced
- `downloadDir` (optional): Custom download directory (supports `~`), defaults to `FREESOUND_DOWNLOAD_DIR` or `~/.freesound-mcp/downloads`

Returns:
- `filePath`, `soundId`, `name`, `quality`, `format`, `bytes`, `duration`, `license`, `sourceUrl`

Notes:
- Previews are MP3/OGG transcodes, not the original upload. Use `quality: "original"` with OAuth2 to fetch the uploaded file
- Downloads are streamed to a temporary file and atomically renamed, so interrupted downloads never leave a partial file under the final name

## Security Considerations

- Keep your `FREESOUND_API_KEY` secret and never expose it in client-side code
- Input parameters are validated to prevent malicious IDs from being passed to the API
- The server follows MCP security best practices for communication

## Development

```bash
npm install
npm run build       # compile TypeScript to build/
npm test            # build + run the node:test suite
npm run typecheck   # type-check without emitting
```

The test suite uses Node's built-in test runner and mocks `fetch`, so it runs
offline without a Freesound API key.

Project layout:

- `src/index.ts` — stdio entry point and shutdown handling
- `src/server.ts` — MCP tool registration and error mapping
- `src/freesound/` — typed API client, search, and download logic
- `test/` — unit tests and end-to-end MCP tests over an in-memory transport

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request. For major changes, please open an issue first to discuss what you would like to change.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Thanks to [Freesound](https://freesound.org/) for providing the audio resources API
- Built using the [Model Context Protocol SDK](https://github.com/modelcontextprotocol/sdk)