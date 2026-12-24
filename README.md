# Hacker News UI

Chrome (MV3) and Firefox (MV2) browser extension that adds a dark theme and reading controls to `https://news.ycombinator.com/*`. Uses one WXT content script, vanilla DOM/CSS, and local extension storage. No accounts, sync, telemetry, remote fonts, backend, or toolbar popup.

## Requirements

- Bun 1.5.0
- Node.js 24 (for type-aware Oxlint config)
- Git

## Setup

```sh
bun install --frozen-lockfile
bun run dev            # Chrome dev build
bun run dev:firefox    # Firefox dev build
bun run check          # lint, typecheck, test
bun run build          # Chrome and Firefox production builds
bun run zip            # build + unsigned ZIPs
```

Individual targets: `build:chrome`, `build:firefox`, `zip:chrome`, `zip:firefox`.

Build output:

- Chrome unpacked MV3: `.output/chrome-mv3/`
- Firefox unpacked MV2: `.output/firefox-mv2/`
- Unsigned ZIPs: `.output/hacker-news-ui-<version>-<browser>.zip`

Generated files (`.wxt/`, `.output/`, `node_modules/`, `.mds/`, local env files, OS clutter) are gitignored. `bun.lock` is tracked.

## Load locally

Run `bun run build` or `bun run zip` first.

Chrome:

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select `.output/chrome-mv3`.

Firefox:

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and select `.output/firefox-mv2/manifest.json`.

Reload open Hacker News tabs after installing or rebuilding.

## Behavior and privacy

- Settings open from a top-right button in a right-hand drawer with a closed shadow root.
- Defaults: dark mode, Graphite background, System font, 18px text, 0.8em paragraph spacing, 1.5 line spacing, 85% page width. Backgrounds (Graphite, Ink, Slate, Espresso), local system fonts, and typography ranges are adjustable.
- Styled pages include listings, comments, profiles, `/login`, `/changepw`, and `/submit`. Added markup and label edits are reverted when disabled or in Original HN.
- **Original HN** removes page overrides while keeping the settings button. **Reset** restores defaults.
- Settings live in `browser.storage.local`, one key per preference, per browser profile. Invalid stored values fall back to defaults. Failed saves keep live changes and show a Retry warning. Changes sync across open HN tabs.
- Requests only the `storage` permission and matches only `https://news.ycombinator.com/*` in the top frame at `document_start`. No credentials or data are collected. User-initiated votes and favorites send same-origin requests to Hacker News only when signed in.

## Release

```sh
bun run release --help
bun run release patch --dry-run
bun run release patch   # or minor / major
```

A real run bumps `package.json`, runs `bun run check` and `bun run zip`, commits `Release vX.Y.Z`, and creates local tag `vX.Y.Z`. It never pushes. Push the branch and tag explicitly to trigger the GitHub release workflow.
