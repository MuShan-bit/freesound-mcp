# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.2] - 2026-12-02

### Fixed

- **`freesound_batch_download` 默认启用 45s 软超时保护，避免触发客户端 `-32001` 超时** ([#8](https://github.com/MuShan-bit/freesound-mcp/issues/8), [`9500999`](https://github.com/MuShan-bit/freesound-mcp/commit/9500999)):
  - 新增 `DEFAULT_BATCH_TIMEOUT_MS`（`45000ms`）与 `resolveBatchTimeoutMs`：未显式传入 `timeoutMs` 时优先采用 `FREESOUND_BATCH_TIMEOUT_MS`（设为 `0` 可关闭默认上限），否则默认启用 45s 软超时，在常见 60s MCP 客户端超时前中止在途传输、清理 `.part` 文件、为已完成项写入 `CREDITS.md` 并返回 `timedOut: true` 与部分结果，便于使用 `conflictStrategy="skip"` 安全续传。
  - 同步更新 `freesound_batch_download` 工具/参数说明、中英文 README 与 `lhm.plugin.json`，补充默认超时与环境变量覆盖/禁用单元测试。
- **修复 Glama Docker 构建缺少编译产物 `build/index.js`** ([`00a364e`](https://github.com/MuShan-bit/freesound-mcp/commit/00a364e)):
  - 在 `package.json` 中补充 `"prepare": "npm run build"`，使 Glama 容器执行 `pnpm install` 后自动编译生成 `build/index.js`。
- **修复发布流水线 npm 异步发布校验超时与串行轮询耗时问题** ([`95b224f`](https://github.com/MuShan-bit/freesound-mcp/commit/95b224f)):
  - 将 `publish-mcp.yml` 中 `Verify npm publication` 等待上限由 `120s` 提升至 `360s`（Official MCP Registry 提升至 `180s`），适配 npm HTTP 202 异步处理延迟。
  - 为 `scripts/check-release.mjs` 增加 `Cache-Control: no-cache` / `Pragma: no-cache` 与 npm packument `dist-tags.latest` 回退核验，并将多目录轮询改为 `Promise.all` 并发执行、修正 Glama 路径大小写为 `MuShan-bit/freesound-mcp`。

### Added

- 新增 Glama 目录认领配置 `glama.json` ([`459ac7c`](https://github.com/MuShan-bit/freesound-mcp/commit/459ac7c))。
- 新增 `AGENTS.md` 发布后第三方社区同步规范 ([`ba69e6b`](https://github.com/MuShan-bit/freesound-mcp/commit/ba69e6b), [`ec1c2f5`](https://github.com/MuShan-bit/freesound-mcp/commit/ec1c2f5), [`7f646cf`](https://github.com/MuShan-bit/freesound-mcp/commit/7f646cf))。

### Changed

- 同步更新 `package.json`、`package-lock.json`、`server.json` 与 `lhm.plugin.json` 版本号至 `1.3.2`。

## [1.3.1] - 2026-12-02

### Fixed

- **音频分析与声学搜索过滤迁移至现行扁平描述符字段** ([#1](https://github.com/MuShan-bit/freesound-mcp/issues/1), [`5e659c7`](https://github.com/MuShan-bit/freesound-mcp/commit/5e659c7)):
  - 将 `freesound_get_analysis` 请求字段从已废弃的 `ac_analysis` 迁移至 Freesound 现行扁平描述符（`bpm`、`tonality`、`pitch`、`loopable`、`single_event`、`reverbness` 等），只要存在任一有效非空描述符即标记 `available: true`，正确处理 `bpm: null` 场景。
  - 同步将 `freesound_search` 声学过滤字段更新为 `bpm`、`tonality`、`loopable`、`single_event`。
- **批量下载超时保护、取消信号、进度通知与 `.part` 清理** ([#3](https://github.com/MuShan-bit/freesound-mcp/issues/3), [`a565b86`](https://github.com/MuShan-bit/freesound-mcp/commit/a565b86)):
  - `downloadSound` 透传 `AbortSignal` 与单文件超时（`FREESOUND_DOWNLOAD_TIMEOUT_MS`）至元数据查询、音频拉取与流式写入链路，中止或超时后立即销毁写入流并清理残留 `.part` 临时文件。
  - `freesound_batch_download` 新增批次总超时参数 `timeoutMs`（及环境变量 `FREESOUND_BATCH_TIMEOUT_MS`）与取消信号处理，到期或取消后停止拉起剩余任务、清理在途 `.part` 文件、为已完成项写入 `CREDITS.md`，并返回 `cancelled` / `timedOut` 与部分结果，便于通过 `conflictStrategy="skip"` 安全重试。
  - 当客户端携带 `progressToken` 时，通过 MCP `notifications/progress` 逐项上报下载进度。
- **版权清单合并按 `soundId` 去重并保留本地文件信息** ([#4](https://github.com/MuShan-bit/freesound-mcp/issues/4), [`aa38a4b`](https://github.com/MuShan-bit/freesound-mcp/commit/aa38a4b)):
  - 优化 `mergeEntries`：同时传入 `downloadDir` 与 `soundIds` 时，对相同 `soundId` 的裸条目与已有文件条目原地合并元数据并保留 `fileName` / `quality` / `format`，不再产生重复项；同时兼容历史重复清单自愈与多文件重命名场景。
  - 修复 `freesound_generate_credits` 在 `writeFiles=false` 且同时传入 `downloadDir` 与 `soundIds` 时未合并已有 `freesound-manifest.json` 的问题。
- **修正 `minRating` 分制换算并稳定 `rating_asc` 排序** ([#5](https://github.com/MuShan-bit/freesound-mcp/issues/5), [`60db0a6`](https://github.com/MuShan-bit/freesound-mcp/commit/60db0a6)):
  - 将 `freesound_search` 的 `minRating`（0–5 分制）乘以 2 映射为 Freesound Solr 索引的 0–10 分制。
  - 当 `sort="rating_asc"` 且未显式指定 `minRating` 或 `rawFilter` 中的 `avg_rating` 条件时，自动附加 `avg_rating:[0.01 TO *]` 排除未达评分数门槛的 0 分项，保证升序结果单调递增。
- **`freesound_similar` 对不存在的参考声音返回 `404`** ([#6](https://github.com/MuShan-bit/freesound-mcp/issues/6), [`a4582f6`](https://github.com/MuShan-bit/freesound-mcp/commit/a4582f6)):
  - 当 `/sounds/<id>/similar/` 返回 `count=0` 且结果为空时核验参考声音是否存在；参考 ID 不存在时返回 `404 NOT_FOUND` 错误，存在但无相似项或尾页越界时仍正常返回空列表。
- **完善多目录发布后同步校验与流水线重试机制** ([#7](https://github.com/MuShan-bit/freesound-mcp/issues/7), [`56ef784`](https://github.com/MuShan-bit/freesound-mcp/commit/56ef784)):
  - 新增 `scripts/check-release.mjs` 与 `npm run check:release`，校验 npm、Official MCP Registry（验证版本与 `isLatest: true`）、LobeHub MCP 与 Glama 工具集同步状态。
  - 增强 `.github/workflows/publish-mcp.yml`：为 `npm ci` 与 `mcp-publisher publish` 增加失败重试与发布后验证，新增 `sync-registries` 汇总校验任务及可选 `LOBEHUB_REFRESH_URL` / `GLAMA_REFRESH_URL` 刷新 hook 支持。
  - 新增 `.github/workflows/verify-release.yml`，支持手动触发与每周定时严格巡检外部目录同步滞后。

### Changed

- **升级 MCP SDK 至 v2.4.0 并迁移至 2026-07-28 无状态协议** ([#2](https://github.com/MuShan-bit/freesound-mcp/issues/2), [`59364be`](https://github.com/MuShan-bit/freesound-mcp/commit/59364be)):
  - 将依赖从 `@modelcontextprotocol/sdk` 迁移至 `@modelcontextprotocol/server@^2.4.0`（开发依赖 `@modelcontextprotocol/client@^2.4.0`）。
  - stdio 入口迁移为 `serveStdio(() => createServer())`，双代兼容 2026-07-28 无状态协议与 2025 客户端。
  - 统一全部工具与提示词 Schema 为 Standard Schema (`z.object(...)`)，配置 `cacheHints` / `cacheHint`、Prompt `completable()` 补全、`maxToolInputElements` 输入规模防护，并在全链路透传 `ctx.mcpReq.signal` 取消信号。
- 同步更新 `package.json`、`package-lock.json`、`server.json` 与 `lhm.plugin.json`（含最新工具 Schema）至 `1.3.1`。

### Added

- 新增简体中文文档 `README.zh-CN.md` 并为中英文 README 添加语言切换入口 ([`71f422a`](https://github.com/MuShan-bit/freesound-mcp/commit/71f422a))。
- 补充 `client`、`packs`、`users`、`sound-details`、`resources`、`prompts`、`download`、`search` 等模块的正常、边界、异常与关键状态测试用例 ([`6dd612e`](https://github.com/MuShan-bit/freesound-mcp/commit/6dd612e))，并忽略本地临时/开发测试目录 ([`95b9626`](https://github.com/MuShan-bit/freesound-mcp/commit/95b9626))。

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

[1.3.2]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.3.1...v1.3.2
[1.3.1]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.2...v1.3.0
[1.2.2]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.1...v1.2.2
[1.2.1]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/MuShan-bit/freesound-mcp/compare/v1.0.2...v1.1.0
[1.0.2]: https://github.com/MuShan-bit/freesound-mcp/releases/tag/v1.0.2
