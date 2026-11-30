# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.2] - 2026-11-30

### Fixed

- Corrected the MCP Registry namespace to the case-sensitive GitHub owner
  namespace `io.github.MuShan-bit/freesound-mcp`, which the registry requires
  for OIDC publishing.

### Changed

- Bumped version to 1.2.2.

## [1.2.1] - 2026-11-30

### Added

- `mcpName` in `package.json` and `server.json` for ownership verification and
  metadata on the official MCP Registry.
- Official MCP Registry listing: `io.github.mushan-bit/freesound-mcp`.

### Changed

- Included `server.json` in the published npm package.
- Bumped version to 1.2.1.

## [1.2.0] - 2026-11-30

### Added

- MCP resources: `freesound://guides/licensing`, `freesound://guides/search`,
  and a `freesound://sounds/{soundId}` metadata template.
- MCP prompt templates for search planning, license attribution, and
  sound-design palettes.
- `lhm.plugin.json` for LobeHub Marketplace publishing and updates.
- README sections for resources, prompts, and the updated project layout.

### Changed

- The server now exposes 3 resources and 3 prompts in addition to its 4 tools,
  improving LobeHub Marketplace feature detection and score.
- Bumped version to 1.2.0.

## [1.1.0] - 2026-11-30

### Added

- `freesound_get_sound` for full sound metadata: description, author, tags,
  license, technical audio properties, preview URLs, waveform/spectrogram
  images, and the OAuth2 download endpoint.
- `freesound_similar` for acoustically and semantically similar sounds, with
  pagination and selectable similarity spaces.
- Search pagination (`page`, `pageSize`), sorting (`sort`), duration ranges,
  tags, file type, category, uploader, and pack grouping.
- Rich search results including author, tags, sample rate, file size,
  downloads, rating, and relevance score.
- Original (non-preview) downloads through `quality: "original"` and
  `FREESOUND_OAUTH_TOKEN`.
- Custom download filenames, `~` expansion, and `FREESOUND_DOWNLOAD_DIR`.
- Streamed downloads written to a temporary file and atomically renamed.
- Automatic retries with exponential backoff and `Retry-After` support for
  429, 5xx, timeout, and network failures.
- Configurable request timeout and retry budget.
- A `node:test` suite covering the API client, search, similar sounds, sound
  details, downloads, and MCP tool integration.
- GitHub Actions CI across Node.js 20, 22, and 24.
- `npm start`, `npm run typecheck`, and `prepublishOnly` scripts.

### Fixed

- Multiple search filters were sent as repeated `filter` parameters, so the
  last condition silently replaced earlier ones.
- License filters containing spaces (for example `Creative Commons 0`) were
  not quoted and never matched.
- The download tool declared an output schema that did not match the returned
  structured content.
- `FREESOUND_API_KEY` was read once at import time, so late environment
  configuration was ignored.
- The package `main`, `bin`, license, and documented build path were
  incorrect or inconsistent.
- Downloaded files could overwrite arbitrary paths through an unsanitized
  filename; filenames are now sanitized and extensions enforced.
- Null or non-numeric optional metadata fields could break the sound details
  output schema; they are now ignored.
- Windows reserved filenames and trailing dots/spaces are sanitized.

### Changed

- Split the server entry point, MCP registration, HTTP client, and domain
  modules to make the project testable and easier to extend.
- Tool failures now return friendly `isError` results instead of leaking
  internal exceptions.
- The server version now follows `package.json`.
- Removed the unused example script from the published build.

## [1.0.2]

- Initial published version with `freesound_search` and `freesound_download`.

[1.2.2]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/MuShan-bit/freesound-mcp/releases/tag/v1.0.2
