# Privacy Policy

Effective date: 2026-12-29

Hacker News UI does not collect, store, or share personal data.

- **Settings**: appearance preferences (theme, background, typography, visibility toggles) are stored locally in your browser profile via `browser.storage.local`. They are not synced and never leave your device.
- **Network requests**: the extension makes no requests of its own. There is no telemetry, analytics, account system, remote code, remote fonts, or backend. When you click Hacker News' own vote, favorite, hide, or flag links while signed in, the extension sends that action to Hacker News as a same-origin request, equivalent to the link's normal navigation.
- **Page access**: the content script runs only on `https://news.ycombinator.com/*` to apply your appearance settings and inject the settings panel. Page content is not read for any other purpose and is never transmitted.
- **Permissions**: `storage` (save settings locally) and host access to `https://news.ycombinator.com/*` (restyle the site).
- **Changes**: updates to this policy will be published in this repository.
- **Contact**: questions or concerns can be raised at https://github.com/caisah/hacker-news-ui/issues.
