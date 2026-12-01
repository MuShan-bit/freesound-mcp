# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-01

### Added

- **Acoustic and technical search filters** in `freesound_search`:
  - Technical & popularity filters: `channels` (exact channel count),
    `minSamplerate` (Hz), `minRating` (0-5), `minDownloads`, and `excludeTags`
    (`-tag:` exclusions).
  - AudioCommons acoustic filters: `minTempo` / `maxTempo` (`ac_tempo` BPM
    range), `tonality` (`ac_tonality`), `loop` (`ac_loop`), and `singleEvent`
    (`ac_single_event`).
  - Field-recording filter `isGeotagged` (`is_geotagged`) and an optional
    `rawFilter` escape hatch for advanced Freesound Solr expressions.
- **Pack browsing (`freesound_get_pack`)** and resource template
  `freesound://packs/{packId}`:
  - Inspect Freesound pack metadata and list paginated sounds belonging to a
    pack (`includeSounds`, `page`, `pageSize`).
  - `freesound_get_sound` now extracts and returns a numeric `packId` whenever
    the sound belongs to a pack, making it easy to chain pack lookups.
- **AudioCommons acoustic analysis (`freesound_get_analysis`)**:
  - Retrieve tempo/BPM, tonality/key, dominant musical note, integrated loudness
    (LUFS), dynamic range, loop/single-event flags, and timbral scores
    (brightness, warmth, hardness, depth, roughness, boominess, sharpness,
    reverb) without downloading audio files.
- **Creator profile exploration (`freesound_get_user`)**:
  - Fetch a Freesound uploader's public profile and paginated list of curated
    sound packs.
- **Batch downloads & automatic Creative Commons attribution**:
  - `freesound_download` now supports `previewFormat` (`"mp3"` or `"ogg"`),
    `conflictStrategy` (`"overwrite"`, `"skip"`, or `"rename"`), and
    `writeAttribution` (auto-updating `CREDITS.md` and
    `freesound-manifest.json`), plus `username`, `pageUrl`, and `skipped`
    fields in the result.
  - `freesound_batch_download`: download up to 25 sounds per call with
    configurable concurrency (`1-5`), deduplicated IDs, per-item error isolation,
    and automatic `CREDITS.md` + `freesound-manifest.json` generation.
  - `freesound_generate_credits`: generate or refresh `CREDITS.md` and
    `freesound-manifest.json` from sound IDs and/or an existing download
    directory, highlighting `Attribution NonCommercial` restrictions.
- **In-memory TTL/LRU read cache** in `FreesoundClient`:
  - Caches non-OAuth JSON GET responses (default 60 s TTL, 200 entries) with
    defensive cloning to prevent mutation leaks and reduce `429` rate-limit hits.
  - Configurable via `FREESOUND_CACHE_TTL_MS` (`0` disables caching) and
    `FREESOUND_CACHE_MAX_ENTRIES`.
- **Unified release automation**:
  - Upgraded `.github/workflows/publish-mcp.yml` to run version consistency
    checks, typecheck + tests, idempotent `npm publish --provenance --access public`
    (supporting npm Trusted Publishing OIDC or `NPM_TOKEN`), MCP Registry
    publishing, and automatic GitHub Release creation from `CHANGELOG.md`.
  - Added `scripts/check-version.mjs` (`npm run check:version`) and
    `scripts/extract-release-notes.mjs`, and wired version checking into CI.

### Changed

- Updated `freesound://guides/search` resource, `README.md`, `server.json`, and
  `lhm.plugin.json` (synced to 9 tools, 4 resources, 3 prompts) for `1.3.0`.
- Bumped version to 1.3.0.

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

[1.3.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/MuShan-bit/freesound-mcp/releases/tag/v1.0.2
