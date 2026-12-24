# Hacker News UI

A Chrome (MV3) and Firefox (MV2) extension that adds a default dark theme and reading-comfort controls to `https://news.ycombinator.com/*`. It uses one WXT content script, vanilla DOM/CSS, and local extension storage. No accounts, sync, telemetry, remote fonts, backend, or toolbar popup.

## Requirements

- Bun 1.5.0
- Node.js 24 for upstream tooling that loads the type-aware Oxlint config (`oxlint`, `tsrs`)
- Git

## Setup and checks

```sh
bun install --frozen-lockfile
bun run dev            # Chrome dev build
bun run dev:firefox    # Firefox dev build
bun run lint           # oxlint . (exact @cloudflare/oxlint-config 0.3.0)
bun run typecheck      # tsc --noEmit
bun test
bun run check          # lint, typecheck, test
bun run build          # chrome and firefox production builds
bun run zip            # production build + ZIPs for both browsers
```

Individual targets are available as `build:chrome`, `build:firefox`, `zip:chrome`, and `zip:firefox`. `wxt prepare` runs on postinstall and generates `.wxt/` types.

Build output:

- Chrome unpacked MV3: `.output/chrome-mv3/` (manifest at `.output/chrome-mv3/manifest.json`)
- Firefox unpacked MV2: `.output/firefox-mv2/` (manifest at `.output/firefox-mv2/manifest.json`)
- Unsigned ZIPs: `.output/hacker-news-ui-<version>-chrome.zip` and `.output/hacker-news-ui-<version>-firefox.zip`

The Firefox build includes `browser_specific_settings.gecko` in `wxt.config.ts` with ID `hacker-news-ui@local` and `data_collection_permissions.required: ["none"]` (no data collection, stable temporary add-on identity across reloads). The Chrome build omits Firefox-only settings.

Generated files (`.wxt/`, `.output/`, `node_modules/`, `.mds/`, local env files, OS clutter) are gitignored. `bun.lock` is tracked.

## Load locally

Always run `bun run build` (or `bun run zip`) first. Reload open Hacker News tabs after installing or rebuilding.

Chrome:

1. Open `chrome://extensions` and enable Developer mode.
2. Choose **Load unpacked** and select `.output/chrome-mv3`.
3. Confirm the extension version matches `package.json` and that no loading errors appear.

Firefox:

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and select `.output/firefox-mv2/manifest.json`.
3. Temporary add-ons are removed when Firefox closes; reload them after rebuilding.

Both ZIPs are unsigned. Chrome will warn about unpacked/unsigned extensions; Firefox temporary loading is for development only. Store submission, signing, and auto-updates are out of scope.

## Behavior and privacy

- Settings live on a top-right button with a 32px edge inset, opening a right-hand drawer. The launcher stays in the same viewport position at every width and does not reserve space or move page content. The drawer shares the page palette, radius scale, soft white/grey button borders and background preset (Graphite, Ink, Slate, Espresso) in both dark and light mode, and follows the same accent/control-hover colors. All content is inside a closed shadow root so HN styles cannot affect the controls and page scripts cannot read the controls.
- Defaults: dark mode on, Graphite background, System font, 18px text, 0em letter spacing, 0.8em paragraph spacing, 1.5 line spacing, 85% page width, tooltips off, and all detail and comment visibility switches on. Ranges: text 12–30px, letter spacing -0.05–0.15em, paragraph spacing 0–2em, line spacing 0.8–2.2, page width 25–100%.
- Backgrounds are the four bundled presets only (Graphite, Ink, Slate, Espresso), each with dark and light variants that follow the dark mode switch; fonts are local system families only (System, Verdana, Georgia, Monospace). There is no color picker or arbitrary CSS injection.
- Headlines scale proportionally larger than body text with the text-size setting. Navigation and metadata links stay underline-free; inline prose links (comments, story text, and replies) keep a persistent underline plus accent and hover styling, and hover details appear as color/highlight changes plus focus outlines.
- Sliders are larger and paired with accessible minus/plus step buttons. The font selector sits below its label and fills the container width.
- The HN header is larger and more modern with a larger logo, rounded corners, padded navigation pills without pipe delimiters, and extra story/comment/footer spacing. Ranking numbers are smaller, centered in their block, and vertically centered; story points stay under the headline in orange without the word “points”. The front-page date renders on its own dimmed line. Story title and metadata rows highlight together at full width with rounded corners on hover. Upvote controls use a larger centered SVG arrow that toggles a pressed look and removes the separate unvote link. Hide and flag links become tooltip-bearing X/flag icons, favorite links become a tooltip-bearing star that toggles favorite/unfavorite in place, past links become a tooltip-bearing history icon, and metadata pipe delimiters are removed in favor of spaced flex items. Tooltips are off by default; enable the Tooltips switch to show them. Text colors are softened while keeping normal/muted contrast at or above 4.5:1 on every preset, including muted text on card and drawer surfaces.
- User profiles become a centered card with a subtle username-tinted header, formatted karma, joined date plus membership duration, an about section when present, and icon action buttons for submissions, comments, and favorites. On your own logged-in profile, the same card holds the edit form: full-width email, about textarea, two-column preference fields, paired icon buttons for flagged/upvoted/favorite submissions and comments, a muted email privacy hint, and an Update button. Empty about rows are hidden on public profiles; long bios wrap; all added markup and label edits are removed in Original HN and restored on toggle.
- The `/login` page becomes a centered auth card with a brand header, side-by-side login and create-account forms on desktop, stacked forms on narrow screens, and action buttons matching the rest of the extension. The `/changepw` page becomes a centered password card with uppercase labels, filled fields with a visible boundary and a Change Password button. The `/submit` page uses the same card pattern for title/url/text inputs, an OR divider, muted instruction and bookmarklet notes, and a full-width Submit button, and restores the standard header navigation links. Form controls across HN pages (inputs, selects, textareas, buttons and More links) are filled fields with a visible boundary and quiet surface buttons with soft white/grey borders and focus outlines; cards use one radius/shadow scale, 44px controls, 12px control radii and the same neutral surface button with accent-soft hover text. Both follow the active palette, dark mode, typography settings, and Original HN.
- Settings are stored with `browser.storage.local`, one key per preference, in the current browser profile only. There is no browser sync, telemetry, account, or backend.
- The extension requests only the `storage` permission and matches only `https://news.ycombinator.com/*` in the top frame at `document_start`. It does not read credentials or collect data. User-initiated votes and favorites send same-origin requests to Hacker News only when signed in; all other behavior is local. The extension edits page markup reversibly for styling and restores it in Original HN or when disabled.
- **Original HN** removes all page overrides (colors, typography, spacing, width) without losing saved preferences or the settings button, and disables appearance controls. Toggle it off to restore the previous look.
- **Reset** restores all first-run defaults, including dark mode and leaving Original HN, and persists them after older pending writes.
- Invalid or missing stored values fall back per field to defaults; unknown presets are ignored. If a save fails, live changes remain on the page and the drawer shows an unsaved warning with a Retry action. Writes from other tabs appear live.

## Manual smoke checklist

Use a disposable browser profile without other extensions against public HN; do not vote, submit forms, or change account data.

1. Open `https://news.ycombinator.com/`: dark surfaces, orange `#ff6600` header bar, readable titles/metadata/visited links, visible vote arrows, one top-right settings button. Scroll and navigate listing tabs and pagination. Open `https://example.org/` and confirm no button or theme.
2. Open settings by pointer and keyboard: right drawer, focus inside, Tab/Shift+Tab cycle inside the dialog, Escape and close return focus to the button, repeated opens do not duplicate UI. Test the radio group, font select, switches, sliders, and Reset with the keyboard.
3. On a threaded discussion, change text size 12→30, letter spacing -0.05→0.15em, paragraph spacing 0→2em, line spacing 0.8→2.2, page width 25→100%, each font, and each background in both dark and light mode. Each change applies immediately without closing the drawer and updates the shown value/unit; the drawer typography does not change. Check long URLs and code blocks on a narrow (~360px) viewport and at 200% zoom.
4. Check a profile page (card with formatted karma, joined date and membership duration, about text when present, and icon action links; long bios wrap and the card stacks on narrow viewports), a comment thread with collapsed/expanded comments (toggle and next/prev SVG icons, count-aware expand labels, colored comment names, and `Comments` → `Collapse` off keeping the expand control on collapsed rows), the `Tooltips` switch (off by default; hover/focus tooltips persist while hovered and dismiss with Escape), a favorite star toggle (star fills/unfills in place and Original HN shows the matching favorite/unfavorite label and URL), `/login` (bare page with no `#hnmain`: centered auth card with brand header, side-by-side forms stack on narrow screens, fields and links remain usable, no layout clipping, no credentials entered), `/changepw` (centered password card with visible field boundaries), and `/submit` (card with header navigation links, visible field boundaries, OR divider, notes, and full-width Submit button).
5. Open two HN tabs: change different settings rapidly, drag a slider, close the drawer immediately, and reload. Final values persist and both tabs converge. Enable Original HN (native colors/type/width, launcher still available), reload, disable it, and confirm preferences remain. Use Reset during rapid changes, reload both tabs, and confirm all defaults. Confirm two browser profiles do not share settings.
6. In a disposable extension context, seed invalid storage values (wrong types, unknown preset, out-of-range numbers) alongside a valid preference, reload, and confirm per-field fallback with no arbitrary CSS. Reset restores defaults. Optionally stub a failed write to check the unsaved warning and Retry, then disable the extension and reload to confirm HN is native again.

## Local release helper

Prerequisites: clean checkout on an attached branch, at least one commit (`HEAD`), no existing target tag, and a working `git`, `bun`, and installed dependencies.

```sh
bun run release --help
bun run release patch --dry-run
bun run release minor --dry-run
bun run release major --dry-run
bun run release patch        # or minor / major
```

- Versions are strict stable `X.Y.Z`, each component `0..65535` (browser-compatible). Overflow is rejected; lower components reset on bump.
- Guards run for both dry-run and real runs: clean tracked/untracked working tree, existing `HEAD`, attached branch, and no existing `vX.Y.Z` tag. Dry-run prints the proposed version and tag and changes nothing.
- A real run edits only `package.json` (two-space JSON matching the repository), runs `bun run check` then `bun run zip`, re-checks the working tree and package file, then commits only the verified `package.json` with message `Release vX.Y.Z` and creates local tag `vX.Y.Z`. It never pushes, resets files, or moves tags.
- Failure stops at the first failing step and reports what remains. Recovery:
  - checks or packaging fail: `package.json` has the bumped version and no commit/tag exists. Fix the failure, then either commit/tag manually or edit `package.json` back; do not rerun `release patch` expecting the same version.
  - commit fails: `package.json` is modified/staged and no tag exists. Inspect `git status`, fix, commit that exact version change, then create `vX.Y.Z`.
  - tag fails: the release commit exists but the tag is missing. Create it manually with `git tag vX.Y.Z`; do not rerun the bump.
  - tag collision or dirty tree, missing `HEAD`, or detached branch: the run stops before changing files.

### Maintainer push and GitHub release

Nothing is pushed or published automatically by the local script or by the implementation. When ready, the maintainer configures a remote and explicitly pushes the branch, then the exact tag:

```sh
git push -u origin main
bun run release patch --dry-run
bun run release patch
git push origin main
git push origin vX.Y.Z
```

GitHub Actions (`.github/workflows/ci.yml`):

- Runs on pull requests, branch pushes, and `v*` tag pushes. Top-level `permissions: contents: read`; no secrets on PRs.
- Build job installs Bun 1.5.0 and Node 24, runs `bun install --frozen-lockfile`, `bun run check`, `bun run zip`, inspects both manifests (version, MV3/MV2, single HN HTTPS content script at `document_start`, only `storage` permission, no host permissions/background/popup) and both ZIP roots/contents, then uploads only the two browser ZIPs as `chrome-extension` and `firefox-extension` artifacts (no Firefox source ZIP, no stale or dev builds).
- Release job depends on the build job, runs only for tag pushes whose tag is `vX.Y.Z` and equals `package.json` version, and is the only job with `permissions: contents: write`; concurrency is serialized per tag with cancel disabled. It downloads the two artifacts and requires exactly one ZIP per browser with the versioned name.
- Release creation uses GitHub CLI with the workflow token: looks up the tag release via GraphQL (GraphQL/API failures are errors, not absence), creates a draft with `--draft --verify-tag --generate-notes` when absent, uploads missing assets without overwriting, verifies names and sizes, then publishes. An existing matching draft is reused after partial failure. A published release with both complete assets is a no-op; missing or conflicting assets on a published release stop with recovery instructions and are never overwritten. Push the exact tag to trigger it.
- Release assets are the two unsigned ZIPs at `https://github.com/<owner>/<repo>/releases/tag/vX.Y.Z` (plus GitHub's generated source archives), named `hacker-news-ui-<version>-chrome.zip` and `hacker-news-ui-<version>-firefox.zip`.
