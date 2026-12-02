<h1 align="center">Freesound MCP</h1>

<p align="center">
  <strong>在任意兼容 MCP 的 AI 客户端中，用自然语言检索、分析并下载 Freesound 知识共享（Creative Commons）音效素材。</strong>
</p>

<p align="center">
  <a href="README.md">English</a> | <strong>简体中文</strong>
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

这是一个基于 [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) 的音频服务，使 AI 应用能够通过自然语言在 [Freesound](https://freesound.org/) 上检索音效、查看声学特征、浏览同系列音效包与创作者主页、发现相似音效以及下载音频素材。

Freesound-MCP 采用标准 stdio 通信、无需外部数据库、以单个 Node.js 进程运行，开箱支持 Claude Desktop、Cursor、VS Code 及其他兼容 MCP 的客户端。

## 目录

- [核心特性](#核心特性)
- [工具列表](#工具列表)
- [资源（Resources）](#资源resources)
- [提示词模板（Prompts）](#提示词模板prompts)
- [运行环境](#运行环境)
- [安装方式](#安装方式)
- [收录目录](#收录目录)
- [配置说明](#配置说明)
- [使用示例](#使用示例)
- [安全与版权规范](#安全与版权规范)
- [常见问题排查](#常见问题排查)
- [本地开发](#本地开发)
- [参与贡献](#参与贡献)
- [开源协议](#开源协议)
- [致谢](#致谢)

## 核心特性

- 🔍 **多维度精准检索**：支持关键词、分页、排序、时长范围、协议筛选、包含/排除标签、文件格式、分类、上传者、声道数、采样率、评分、下载量、地理标签以及 AudioCommons 声学指标（BPM 速度、调性、无缝循环、单次事件）。
- 🎵 **详情查看与声学分析**：获取完整音频元数据（自动解析 `packId`、预览链接、波形图/频谱图），并可在不下载音频的情况下读取 AudioCommons 声学分析（速度、调性、响度、动态范围与音色特征）。
- 📦 **音效包与创作者探索**：一键浏览同一录音批次的整套音效包（Pack），或查看优质创作者的主页与精选合集。
- 🔗 **相似音效发现**：基于 Freesound 声学与语义向量空间发现相关音效，并附带相似度评分。
- ⬇️ **单文件与批量下载**：支持下载 MP3 / OGG 预览音频，或在配置 OAuth2 后下载原始上传文件；支持文件冲突处理（`overwrite`/`skip`/`rename`）、受控并发批量下载，以及自动生成 `CREDITS.md` 与 `freesound-manifest.json` 版权归属清单。
- 📎 **内置资源与工作流提示词**：提供版权协议指南、搜索语法指南、实时音效/音效包模板，以及检索规划、署名生成和分层音效设计 Prompt。
- 🛡️ **高可用与轻量缓存**：内置超时控制、指数退避重试、`Retry-After` 限流尊重，以及只读 JSON 请求的内存 TTL/LRU 缓存。

## 工具列表

| 工具名 | 说明 | 只读 |
| --- | --- | --- |
| `freesound_search` | 按关键词、元数据、技术指标与声学特征搜索音效 | 是 |
| `freesound_similar` | 查找与指定音效在声学或语义上相似的音效 | 是 |
| `freesound_get_sound` | 获取单个音效的完整详情（含自动解析的 `packId`） | 是 |
| `freesound_get_pack` | 获取音效包信息及其包含的分页音效列表 | 是 |
| `freesound_get_analysis` | 获取 AudioCommons 速度、调性、响度、循环与音色分析 | 是 |
| `freesound_get_user` | 获取创作者公开主页及其发布的音效包列表 | 是 |
| `freesound_download` | 下载单个预览（MP3/OGG）或原始音频到本地磁盘 | 否 |
| `freesound_batch_download` | 受控并发批量下载最多 25 个音效并自动生成 `CREDITS.md` | 否 |
| `freesound_generate_credits` | 生成或刷新 `CREDITS.md` 与 `freesound-manifest.json` 版权清单 | 否 |

### `freesound_search`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `query` | string | —（必填） | 搜索关键词；传空字符串可浏览全部音效 |
| `page` | integer | `1` | 页码（从 1 开始） |
| `pageSize` | integer | `15` | 每页返回条数（1-150） |
| `sort` | string | `score` | 排序方式：`score`、`duration_asc`、`duration_desc`、`created_asc`、`created_desc`、`downloads_asc`、`downloads_desc`、`rating_asc`、`rating_desc` |
| `minDuration` | number | — | 最小时长（秒） |
| `maxDuration` | number | — | 最大时长（秒） |
| `license` | string | — | 版权协议：`Creative Commons 0`、`Attribution`、`Attribution NonCommercial`（含空格的值会自动加引号） |
| `tags` | string[] | — | 必须同时包含的标签（AND） |
| `excludeTags` | string[] | — | 需排除的标签（NOT） |
| `type` | string | — | 原始文件类型：`wav`、`aif`、`aiff`、`ogg`、`mp3`、`m4a`、`flac` |
| `category` | string | — | Broad Sound Taxonomy 分类，如 `Instrument samples` |
| `username` | string | — | 上传者用户名 |
| `groupByPack` | boolean | `false` | 每个音效包最多返回一条结果 |
| `channels` | integer | — | 精确声道数（1-8，例如 `1` 为单声道，`2` 为立体声） |
| `minSamplerate` | integer | — | 最低采样率（Hz，例如 `44100`、`48000`） |
| `minRating` | number | — | 最低平均评分（0-5；自动换算为 Freesound Solr 的 0-10 分制，`sort="rating_asc"` 默认排除未达评分门槛的 0 分索引项） |
| `minDownloads` | integer | — | 最低下载次数 |
| `minTempo` | number | — | 最低预估速度 BPM（`bpm`） |
| `maxTempo` | number | — | 最高预估速度 BPM（`bpm`） |
| `tonality` | string | — | 调性过滤（`tonality`），例如 `C major`、`A minor` |
| `loop` | boolean | — | 筛选是否可无缝循环（`loopable`） |
| `singleEvent` | boolean | — | 筛选单次触发音效 / One-shot（`single_event`） |
| `isGeotagged` | boolean | — | 筛选是否包含地理坐标（实地采样） |
| `rawFilter` | string | — | 高级自定义 Freesound Solr 过滤表达式（追加到结构化过滤条件后） |

返回包含 `count`、`page`、`pageSize`、`totalPages` 与 `results` 的分页结果。每条结果包含 `id`、`name`、`duration`、`license`、`preview`，以及可用时的 `username`、`tags`、`type`、`channels`、`samplerate`、`filesize`、`downloads`、`rating` 和 `score`。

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

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `soundId` | integer | —（必填） | 参考音效 ID |
| `page` | integer | `1` | 页码 |
| `pageSize` | integer | `15` | 每页条数（1-150） |
| `similaritySpace` | string | API 默认 | `laion_clap`（语义 + 声学）或 `freesound_classic`（底层声学特征） |

返回与 `freesound_search` 相同的分页结构，并为每条结果提供相关性 `score`。

### `freesound_get_sound`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `soundId` | integer | Freesound 音效 ID（必填） |

返回 `id`、`name`、`description`、`tags`、`license`、`username`、`duration`，以及可选的 `type`、`channels`、`samplerate`、`filesize`、`bitrate`、`bitdepth`、`created`、`url`、`downloadUrl`、`previewHqMp3`、`previewLqMp3`、`previewHqOgg`、`previewLqOgg`、`waveformUrl`、`spectrogramUrl`、`downloads`、`rating`、`numRatings`、`numComments`、`category`、`subcategory`、`pack`、`packId` 与 `genAiPreference`。

其中 `downloadUrl` 指向原始文件下载接口，需配置 OAuth2 Token 才能访问。

### `freesound_get_pack`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `packId` | integer | —（必填） | Freesound 音效包 ID |
| `includeSounds` | boolean | `true` | 是否同时返回包内分页音效列表 |
| `page` | integer | `1` | 包内音效页码 |
| `pageSize` | integer | `15` | 每页返回条数（1-150） |

### `freesound_get_analysis`

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `soundId` | integer | Freesound 音效 ID（必填） |

无需下载音频即可返回 AudioCommons 声学指标：`available`、`tempo`、`tempoConfidence`、`tonality`、`tonalityConfidence`、`noteName`、`noteMidi`、`noteFrequency`、`noteConfidence`、`loudness`（LUFS）、`dynamicRange`（dB）、`loop`、`singleEvent`、`brightness`、`warmth`、`hardness`、`depth`、`roughness`、`boominess`、`sharpness`、`reverb`。

### `freesound_get_user`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `username` | string | —（必填） | Freesound 创作者用户名 |
| `includePacks` | boolean | `true` | 是否同时返回该创作者的分页音效包列表 |
| `page` | integer | `1` | 音效包页码 |
| `pageSize` | integer | `15` | 每页返回条数（1-150） |

### `freesound_download`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `soundId` | integer | —（必填） | Freesound 音效 ID |
| `quality` | string | `lq` | 音质：`hq` / `lq`（预览文件）或 `original`（原始上传文件） |
| `previewFormat` | string | `mp3` | 优先下载的预览格式：`mp3` 或 `ogg` |
| `filename` | string | 自动生成 | 自定义文件名（自动清理非法字符并强制修正扩展名） |
| `downloadDir` | string | `~/.freesound-mcp/downloads` | 目标保存目录（支持 `~` 展开） |
| `conflictStrategy` | string | `overwrite` | 同名文件冲突策略：`overwrite`（覆盖）、`skip`（跳过）、`rename`（自动加序号重命名） |
| `writeAttribution` | boolean | `false` | 下载后是否自动更新目标目录中的 `CREDITS.md` 与 `freesound-manifest.json` |

返回 `filePath`、`soundId`、`name`、`quality`、`format`、`bytes`、`duration`、`license`、`sourceUrl`，以及可选的 `username`、`pageUrl`、`skipped`、`creditsPath` 与 `manifestPath`。

### `freesound_batch_download`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `soundIds` | integer[] | —（必填） | 1-25 个音效 ID（自动去重） |
| `quality` | string | `lq` | `hq` / `lq` 或 `original`（原音需 OAuth2） |
| `previewFormat` | string | `mp3` | 优先预览格式：`mp3` 或 `ogg` |
| `downloadDir` | string | `~/.freesound-mcp/downloads` | 目标保存目录 |
| `conflictStrategy` | string | `overwrite` | 同名文件冲突策略：`overwrite`、`skip` 或 `rename` |
| `concurrency` | integer | `3` | 最大并发下载数（1-5） |
| `writeAttribution` | boolean | `true` | 是否自动生成/更新 `CREDITS.md` 与 `freesound-manifest.json` |
| `timeoutMs` | integer | `45000` | 批次软超时上限（毫秒，默认取 `FREESOUND_BATCH_TIMEOUT_MS` 或 `45000`，低于常见 60 秒客户端超时）；到期后自动取消未完成传输、清理 `.part` 临时文件并返回已完成/失败明细以便安全重试 |

### `freesound_generate_credits`

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `soundIds` | integer[] | — | 可选的音效 ID 列表（最多 25 个），自动拉取元数据并纳入清单 |
| `downloadDir` | string | — | 包含已有 `freesound-manifest.json` 或需要输出 `CREDITS.md` 的目录 |
| `writeFiles` | boolean | 传 `downloadDir` 时为 `true` | 是否将 `CREDITS.md` 与 `freesound-manifest.json` 写入磁盘 |

下载说明：

- 预览下载（`hq` / `lq`）无需 OAuth2，为转码后的 MP3/OGG 预览文件。
- 原音下载（`quality: "original"`）需配置 `FREESOUND_OAUTH_TOKEN`，直接下载作者上传的原始文件。
- 所有写入均先流式写入临时文件再原子重命名，下载中断不会留下损坏的半成品文件。

## 资源（Resources）

MCP Resources 允许客户端将参考文档或实时元数据直接挂载为上下文：

| URI | 说明 |
| --- | --- |
| `freesound://guides/licensing` | Creative Commons 协议对照表、标准署名模板与合规检查清单 |
| `freesound://guides/search` | 关键词语法、技术与声学过滤器、排序分页及后续工具指南 |
| `freesound://sounds/{soundId}` | 单个音效的完整 JSON 元数据（资源模板） |
| `freesound://packs/{packId}` | 单个音效包的元数据与首页音效列表（资源模板） |

## 提示词模板（Prompts）

内置 Prompt 模板可引导模型按最佳实践完成常见音效工作流：

| Prompt 名称 | 参数 | 说明 |
| --- | --- | --- |
| `freesound_search_plan` | `brief`，可选 `maxDuration`、`license` | 制定关键词策略并执行过滤检索 |
| `freesound_license_attribution` | `soundName`、`author`、`license`，可选 `sourceUrl` | 生成单行署名、演职员表与版权义务说明 |
| `freesound_sound_design_palette` | `scene`，可选 `mood`、`maxDuration` | 构建环境声 / 拟音 / 强调音分层音效方案 |

## 运行环境

- Node.js 20 及以上
- npm 9 及以上（或 pnpm / yarn）
- 一个 Freesound API Key，可在 [Freesound API 文档](https://freesound.org/docs/api/authentication.html) 申请
- 可选：如需下载原始音质（`quality: "original"`），需额外准备 Freesound OAuth2 Access Token

## 安装方式

### 通过 npm 直接运行

```bash
npx -y @mushan_bit/freesound-mcp
```

本服务通过 stdio 运行 MCP 协议，通常由 MCP 客户端自动拉起，无需手动常驻启动。

### 从源码构建

```bash
git clone https://github.com/MuShan-bit/freesound-mcp.git
cd freesound-mcp
npm ci
npm run build
```

## 收录目录

- [npm](https://www.npmjs.com/package/@mushan_bit/freesound-mcp)
- [LobeHub MCP](https://lobehub.com/mcp/mushan-bit-freesound-mcp)
- [Glama](https://glama.ai/mcp/servers/mushan-bit/freesound-mcp)
- [Official MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.MuShan-bit%2Ffreesound-mcp)

## 配置说明

### 环境变量

| 变量名 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `FREESOUND_API_KEY` | 是 | — | 用于搜索与元数据查询的 Freesound API Token |
| `FREESOUND_OAUTH_TOKEN` | 否 | — | 下载 `quality: "original"` 原始音频所需的 OAuth2 Token |
| `FREESOUND_DOWNLOAD_DIR` | 否 | `~/.freesound-mcp/downloads` | 默认音频保存目录 |
| `FREESOUND_TIMEOUT_MS` | 否 | `20000` | 单次请求超时时间（毫秒） |
| `FREESOUND_DOWNLOAD_TIMEOUT_MS` | 否 | — | 可选的单文件下载超时时间（毫秒，覆盖请求与流式写盘） |
| `FREESOUND_BATCH_TIMEOUT_MS` | 否 | `45000` | `freesound_batch_download` 默认批次软超时上限（毫秒，设为 `0` 可关闭默认上限） |
| `FREESOUND_MAX_RETRIES` | 否 | `2` | 遇到 429 / 5xx / 超时 / 网络波动时的最大重试次数（0-5） |
| `FREESOUND_RETRY_BASE_MS` | 否 | `500` | 指数退避重试的基础等待时间（毫秒） |
| `FREESOUND_CACHE_TTL_MS` | 否 | `60000` | 只读 JSON GET 请求的内存缓存过期时间（毫秒，`0` 表示关闭缓存） |
| `FREESOUND_CACHE_MAX_ENTRIES` | 否 | `200` | 内存 LRU 缓存的最大条目数 |
| `FREESOUND_API_BASE_URL` | 否 | `https://freesound.org/apiv2` | 自定义 API 地址（用于测试或代理） |

当接口返回 `429 Too Many Requests` 时，客户端会优先遵循服务端 `Retry-After` 响应头（最长等待 10 秒）；其余可重试错误会采用带随机抖动的指数退避策略。

### Claude Desktop

编辑 `claude_desktop_config.json`：

- macOS：`~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows：`%APPDATA%\Claude\claude_desktop_config.json`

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

如需运行本地源码构建版本：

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

修改配置后重启客户端生效。

### Cursor

将相同的 `mcpServers` 配置写入 `~/.cursor/mcp.json`（全局）或项目根目录的 `.cursor/mcp.json`。

### VS Code

在 `.vscode/mcp.json` 中添加：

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

## 使用示例

配置完成后，可以直接用自然语言向 AI 提问：

- “帮我找一个 115-125 BPM、立体声、采样率至少 48kHz、CC0 协议的可循环鼓点。”
- “查看 123456 号音效的详情和 AudioCommons 速度/响度分析，并列出它所属音效包里的其他素材。”
- “看看创作者 `fieldrecordist` 的主页和他发布过哪些音效包。”
- “找几个和 123456 号听感相似的音效。”
- “把 101、102、103 号音效以高质量 OGG 预览格式批量下载到 `./assets/sfx`，并生成 `CREDITS.md` 版权声明。”
- “下载 123456 号音效的原始无损文件。”（需配置 OAuth2）

模型会自动调用相应工具，并汇报 Freesound 返回的作者与版权协议信息。

## 安全与版权规范

- 请妥善保管 `FREESOUND_API_KEY` 与 `FREESOUND_OAUTH_TOKEN`，仅通过客户端环境变量注入，切勿提交到代码仓库。
- Freesound 音频受知识共享（Creative Commons）协议约束。使用前请务必核对 `license` 字段、按要求署名作者，并避免在商业项目中使用 `Attribution NonCommercial` 素材。
- `freesound_download` 与 `freesound_batch_download` 会写入本地文件系统，请指定可写目录且避免以高权限运行服务。
- 所有外部传入的文件名都会经过路径与非法字符清理，下载采用临时文件原子替换机制。

## 常见问题排查

| 现象 | 处理建议 |
| --- | --- |
| `401 Unauthorized` | 检查 `FREESOUND_API_KEY` 是否正确，修改后重启客户端 |
| `429 Too Many Requests` | 降低请求频率或调高 `FREESOUND_MAX_RETRIES`，保持默认缓存开启以减少重复请求 |
| `FREESOUND_OAUTH_TOKEN is not set` | 下载 `quality: "original"` 前需先配置 OAuth2 Access Token |
| `does not expose a downloadable preview` | 该音效没有生成预览文件，可更换其他音效或使用原音下载 |
| 下载报 `EACCES` / `ENOENT` | 确认 `downloadDir` 目录路径正确且当前用户具有写权限 |
| 批量下载触发客户端超时（`MCP error -32001`） | 传入低于客户端工具超时时间的 `timeoutMs`（或配置 `FREESOUND_BATCH_TIMEOUT_MS`），拆分批次或使用 `quality: "lq"`，重试时搭配 `conflictStrategy: "skip"`。支持 MCP 进度通知的客户端会收到逐项进度更新；取消或超时时会自动清理 `.part` 临时文件 |
| 客户端未识别到 MCP 服务 | 本地运行需先执行 `npm run build` 并使用绝对路径，同时检查客户端 MCP 日志 |

## 本地开发

```bash
npm ci
npm run build         # 编译 TypeScript 到 build/
npm run typecheck     # 仅类型检查不输出产物
npm run check:version # 校验 package.json / server.json / lhm.plugin.json 版本一致
npm run check:release # 校验远端 npm / MCP Registry / LobeHub / Glama 同步状态
npm test              # 构建并运行全部 node:test 测试套件
npm start             # 启动编译后的 stdio 服务
```

> **目录同步说明：** 推送 `v*` 标签会自动发布至 npm 与 Official MCP Registry（含失败重试及 `isLatest` 发布后校验），并在 `sync-registries` 中汇总检查各目录状态。LobeHub MCP 与 Glama 依赖外部爬虫刷新（也可配置仓库 Secret `LOBEHUB_REFRESH_URL` / `GLAMA_REFRESH_URL` 自动触发）；发布后可运行 `npm run check:release` 或手动/定期执行 **Verify Release Registries** workflow 排查滞后目录并按需手动刷新。

测试套件使用 Node 原生 `node:test` 并 mock 了 `fetch`，无需真实 Freesound API Key 即可离线运行。CI 会在 Node.js 20、22、24 上自动验证全部测试与版本一致性。

目录结构：

- `src/index.ts` — stdio 入口与进程优雅退出处理
- `src/server.ts` — MCP 工具注册、Zod Schema 定义与错误映射
- `src/freesound/client.ts` — 鉴权 HTTP 客户端、超时重试与 TTL/LRU 缓存
- `src/freesound/search.ts` — 搜索参数构建、技术/声学过滤与结果映射
- `src/freesound/similar.ts` — 相似音效接口封装
- `src/freesound/sounds.ts` — 音效详情、单文件/批量下载与版权清单生成
- `src/freesound/packs.ts` — 音效包详情与包内音效列表
- `src/freesound/analysis.ts` — AudioCommons 声学分析字段映射
- `src/freesound/users.ts` — 创作者主页与音效包查询
- `src/freesound/credits.ts` — `CREDITS.md` 渲染与 `freesound-manifest.json` 持久化
- `src/freesound/errors.ts` — 结构化错误定义
- `src/resources.ts` — MCP 静态资源与音效/音效包资源模板
- `src/prompts.ts` — MCP 提示词模板
- `scripts/check-version.mjs` — 发布元数据版本一致性校验脚本
- `scripts/check-release.mjs` — 远端 npm / MCP Registry / LobeHub / Glama 同步校验脚本
- `scripts/extract-release-notes.mjs` — 从 `CHANGELOG.md` 提取 GitHub Release 说明
- `server.json` — 官方 MCP Registry 元数据
- `lhm.plugin.json` — LobeHub MCP Marketplace 元数据
- `glama.json` — Glama MCP 目录维护者认领元数据
- `test/` — 单元测试、内存 MCP 集成测试及真实 stdio 端到端测试

## 参与贡献

欢迎提交 Issue 和 Pull Request！涉及较大功能改动前建议先开 Issue 讨论。提交 PR 时请保证测试套件全部通过，并同步更新中英文 README 及 `CHANGELOG.md`。

## 开源协议

本项目基于 MIT 协议开源，详见 [LICENSE](LICENSE)。

## 致谢

- [Freesound](https://freesound.org/) 提供开放音频资源与 API
- [Model Context Protocol SDK](https://github.com/modelcontextprotocol/sdk)
- [LobeHub](https://lobehub.com/mcp) 提供 MCP 目录展示与评分徽标
