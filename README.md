# AI Usage Bar

<img width="1238" height="607" alt="AI Usage Bar screenshot" src="https://github.com/user-attachments/assets/fd71ac9c-0304-4913-b0e0-3d2ee20307a3" />

A macOS menubar app that tracks your [Claude](https://claude.ai) and [Codex](https://chatgpt.com/codex) usage in real time. See remaining quotas at a glance without leaving your editor.

**Website:** [toukanno.github.io/ai-usage-bar](https://toukanno.github.io/ai-usage-bar/)

## Download

**[Download for macOS (Apple Silicon)](https://github.com/toukanno/ai-usage-bar/releases/latest)**

> DMG を開いて Applications にドラッグ。それだけ。

### Initial launch

macOS Gatekeeper の警告が出る場合:

1. **システム設定** > **プライバシーとセキュリティ**
2. 「"AI Usage Bar" は開発元を確認できないため…」の横にある **「このまま開く」** をクリック

## Features

- **Menubar display** — remaining percentages (`C:81% / O:97%`) always visible in the macOS menu bar
- **Color-coded status** — green for 80%+, yellow for 51-80%, red for 50% and below
- **Display mode toggle** — switch between "Weekly" and "Session" values in the menubar
- **Claude tracking** — current session, all models, and Sonnet-only usage with reset timers (direct API)
- **Codex tracking** — 5-hour and weekly limits, per-model breakdowns
- **Chrome cookie import** — automatically imports your Chrome login session so you don't have to log in again
- **Retry and re-auth recovery** — refresh retries, Chrome cookie re-import, and login fallback
- **Auto-refresh** — configurable refresh interval (default: 5 minutes)
- **Login at startup** — enables launch-at-login on macOS automatically
- **Structured logs** — log output written to `~/Library/Logs/AI Usage Bar/ai-usage-bar.log`
- **Privacy first** — zero telemetry, zero analytics. Everything stays local.

## Tech Stack

| Category | Technology |
|----------|-----------|
| Framework | [Electron](https://www.electronjs.org/) |
| Language | TypeScript / JavaScript (Node.js) |
| Package Manager | pnpm |
| Build | electron-builder |
| Platform | macOS (Apple Silicon & Intel) |
| Data Sources | Claude API, Codex API (via Chrome cookies) |

## Getting Started

1. Log in to Claude / Codex in Chrome
2. Launch the app — Chrome cookies are imported automatically and data appears
3. Your session persists across restarts

> **Tip:** If data doesn't show up, click the **Refresh** button in the popup. Press **Login** to open the provider login page in Chrome.

## Development

```bash
git clone https://github.com/toukanno/ai-usage-bar.git
cd ai-usage-bar
npx pnpm install
npx pnpm dev
```

If `pnpm` is already on your `PATH`, you can replace `npx pnpm` with `pnpm`.

### Requirements

- macOS (Apple Silicon or Intel)
- Node.js 20+
- Google Chrome installed and already logged in to Claude / Codex

### Build

```bash
npx pnpm build                # production bundles only
npx pnpm run pack             # unpacked .app in dist/mac-arm64
npx pnpm dist                 # macOS distributable .dmg / .zip
npx pnpm dist:mac:prod        # arm64 DMG (Apple Silicon)
npx pnpm dist:mac:prod:x64    # x64 DMG (Intel)
```

### Logging

Set `USAGE_MONITOR_LOG_LEVEL` to control verbosity:

```bash
USAGE_MONITOR_LOG_LEVEL=debug npx pnpm dev
```

Available values: `debug`, `info`, `warn`, `error`.

### Troubleshooting

| Problem | Solution |
|---------|----------|
| Gatekeeper blocks app | System Settings > Privacy & Security > "Open Anyway" |
| Data doesn't appear | Click **Refresh** in the popup. If still blank, click **Login** to re-authenticate in Chrome |
| `Chrome cookie import failed` | Confirm Chrome is installed, logged in, and Keychain access for `Chrome Safe Storage` is allowed |
| `Login required` keeps appearing | Open the provider in Chrome, complete the login, then click Refresh |
| App icon shows in Dock | Rebuild the app — `LSUIElement=true` hides the Dock icon in production builds |
| `pnpm: command not found` (dev) | Use `npx pnpm ...` or install pnpm globally |

## Contributing

Bug reports, feature requests, and pull requests are welcome!

1. Fork this repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Commit your changes (`git commit -m 'feat: add your feature'`)
4. Push to the branch (`git push origin feature/your-feature`)
5. Open a Pull Request

Please test your changes on macOS before submitting.

## Credits

Originally inspired by [usage-menubar](https://github.com/iritec/usage-menubar) by Shingo Irie.

## License

[MIT](LICENSE)
