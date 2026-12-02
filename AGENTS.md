# Agent Release Guidelines

This file defines mandatory steps that AI agents must follow whenever cutting an official release (`vX.Y.Z`) of `@mushan_bit/freesound-mcp`.

## 1. Pre-Release Preparation

1. Bump the version consistently across all metadata files:
   - `package.json` (`version`)
   - `package-lock.json` (root and `packages[""]` `version`)
   - `server.json` (`version` and `packages[0].version`)
   - `lhm.plugin.json` (`version`, plus synced `tools`, `resources`, and `prompts` schemas matching the built MCP server)
2. Ensure `glama.json` remains valid at the repository root.
3. Update `CHANGELOG.md` with a clear `## [X.Y.Z] - YYYY-MM-DD` section detailing all fixes/changes with corresponding GitHub issue and commit links, plus the compare link at the bottom.
4. Run all local verification checks and ensure they pass:
   ```bash
   npm run typecheck
   node scripts/check-version.mjs vX.Y.Z
   node scripts/extract-release-notes.mjs vX.Y.Z
   npm test
   ```

## 2. Tag, Push, and Verify Release Pipeline

1. Commit the release changes, create an annotated tag `vX.Y.Z`, and push both `main` and the tag to `origin`.
2. Monitor the GitHub Actions workflow `.github/workflows/publish-mcp.yml` until all jobs complete:
   - `publish-npm` (`@mushan_bit/freesound-mcp@X.Y.Z`)
   - `publish-mcp` (Official MCP Registry `io.github.MuShan-bit/freesound-mcp`, `isLatest: true`)
   - `github-release` (auto-generated from `CHANGELOG.md`)
   - `sync-registries`

## 3. Mandatory Third-Party MCP Community Sync

After npm and the Official MCP Registry confirm `X.Y.Z` is live, **always** run the third-party directory sync commands below:

### LobeHub MCP Marketplace (`mushan-bit-freesound-mcp`)

Run the LobeHub Market CLI from the repository root to push the updated `lhm.plugin.json`:

```bash
npx -y @lobehub/market-cli plugin update --dir .
```

- If the command fails due to a missing or expired OAuth2 session (`Not logged in` / `Session expired`), do not bypass authentication—inform the maintainer to run `npx -y @lobehub/market-cli login` once locally, then re-run `npx -y @lobehub/market-cli plugin update --dir .`.

### Glama (`MuShan-bit/freesound-mcp`)

- Glama re-indexes automatically from GitHub (hourly after recent pushes) using `glama.json` for maintainer ownership.
- If `check:release` still shows stale tools after the release, report the lag clearly and remind the maintainer to click **Sync** on `https://glama.ai/mcp/servers/MuShan-bit/freesound-mcp`.

## 4. Final Multi-Registry Verification

Verify synchronization across all four registries and report the table to the user:

```bash
npm run check:release
```

(Or `node scripts/check-release.mjs --version X.Y.Z --warn-crawlers` if Glama's crawler has not refreshed yet.)

- **Required PASS**: `npm` and `mcp-registry` (`isLatest: true`), plus `lobehub` once `lhm plugin update` succeeds.
- **Advisory**: `glama` crawler lag must be explicitly reported until all expected tools appear.
