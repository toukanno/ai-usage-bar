# AI Usage Bar

![AI Usage Bar product illustration showing sample Claude and Codex quotas](docs/usage-bar-hero.jpg)

A macOS menubar app that tracks your [Claude](https://claude.ai) and [Codex](https://chatgpt.com/codex) usage in real time. See remaining quotas at a glance without leaving your editor.

**Website:** [toukanno.github.io/ai-usage-bar](https://toukanno.github.io/ai-usage-bar/)

## Download

**[Download for macOS (Apple Silicon)](https://github.com/toukanno/ai-usage-bar/releases/latest)**

First time installing? Read [Before opening the app](#before-opening-the-app) and [Getting Started](#getting-started) before opening the downloaded app. / 初めての方は、ダウンロード後に開く前に[初回起動の確認](#macos-の署名公証と初回起動)をご覧ください。

### Before opening the app

The v1.0.0 app uses an Apple Development certificate. We have not confirmed notarization. If Gatekeeper warns that it cannot verify the developer or the app’s safety, stop and wait for a verified release. The commands below inspect the app without launching it.

### macOS の署名・公証と初回起動

[公開版 v1.0.0](https://github.com/toukanno/ai-usage-bar/releases/tag/v1.0.0) の Apple Silicon 向け DMG と ZIP を確認しました。両方のアプリ本体は同じ実行ファイルです。

| 配布物 | アプリの署名 | Apple の公証 |
|---|---|---|
| v1.0.0 の DMG・ZIP | 主実行ファイルの証明書は開発用の **Apple Development**。配布用の Developer ID Application 署名はありません。 | 公証済みであることを確認できていません。 |
| Actions のテスト用 DMG | CI では署名証明書の自動検出を無効化しています。 | CI では公証用プロファイルを設定していません。 |

この確認は配布ファイルの静的な調査に基づきます。別バージョンの署名や Mac 上での起動可否は、バージョンごとに確認してください。ビルド時の `scripts/notarize.js` は `APPLE_KEYCHAIN_PROFILE` が未設定なら公証をスキップします。

**Gatekeeper が開発元や安全性について警告したら、起動を中止してください。** 配布元とバージョンを確認し、警告が解消しない場合は配布用署名・公証が確認された版をお待ちください。[Apple の案内](https://support.apple.com/ja-jp/102445) も参照してください。

macOS のターミナルで、アプリを起動せずに確認できます。パスは配置先に合わせて変更してください。

```bash
app="/Applications/AI Usage Bar.app"
# 署名の発行元、署名の整合性、Gatekeeper の判定を順に確認
codesign -dv --verbose=4 "$app"
codesign --verify --deep --strict --verbose=2 "$app"
spctl --assess --type execute --verbose=4 "$app"
```

## Features

- **Menubar display** — remaining percentages (`C:81% / O:97%`) always visible in the macOS menu bar
- **Color-coded status** — green above 80%, yellow above 50% through 80%, red at 50% and below
- **Display mode toggle** — switch between "Weekly" and "Session" values in the menubar
- **Claude tracking** — current session, all models, and Sonnet-only usage with reset timers (direct API)
- **Codex tracking** — 5-hour and weekly limits, per-model breakdowns
- **Chrome cookie import** — automatically imports your Chrome login session so you don't have to log in again
- **Retry and re-auth recovery** — refresh retries, Chrome cookie re-import, and login fallback
- **Auto-refresh** — configurable refresh interval (default: 5 minutes)
- **Login at startup** — enables launch-at-login on macOS automatically
- **Structured logs** — log output written to `~/Library/Logs/AI Usage Bar/ai-usage-bar.log`
- **Storage and network access** — Settings, session data and logs are stored on your Mac. The app uses imported session cookies to request usage data from Claude and ChatGPT. By default, it contacts `claude.ai` and `chatgpt.com`. Packaged builds also check GitHub Releases for updates. The `USAGE_MONITOR_CLAUDE_URL` / `USAGE_MONITOR_CODEX_URL` environment variables can override the usage page URL, but only within `https://*.claude.ai` / `https://*.chatgpt.com` / `https://*.openai.com`; anything else is ignored.

## Tech Stack

| Category | Technology |
|----------|-----------|
| Framework | [Electron](https://www.electronjs.org/) |
| Language | JavaScript (Node.js) |
| Package Manager | pnpm |
| Build | electron-vite (bundling), electron-builder (packaging) |
| Platform | macOS (v1.0.0 download is Apple Silicon only; Intel can be built from source) |
| Data Sources | claude.ai usage endpoints and the Codex usage page on chatgpt.com (signed in with imported Chrome cookies) |

## Getting Started

1. Log in to Claude / Codex in Chrome
2. Check the [release and signature](#download) before opening the app. Stop if Gatekeeper cannot verify the developer or the app’s safety.
3. When you launch the app, it imports the Chrome sessions and refreshes usage. Your sessions persist across restarts.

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
| Gatekeeper blocks app | Stop. Check the release, signing identity and Gatekeeper assessment above. |
| Data doesn't appear | Click **Refresh** in the popup. If still blank, click **Login** to re-authenticate in Chrome |
| `Chrome cookie import failed` | Confirm Chrome is installed, logged in, and Keychain access for `Chrome Safe Storage` is allowed |
| `Login required` keeps appearing | Open the provider in Chrome, complete the login, then click Refresh |
| Menu bar item not visible (notch / many icons) | The item shows `C:xx% / O:xx%` with a `Claude / Codex usage` tooltip; hold Cmd and drag menu bar icons to reorder, or quit other menu bar apps. The app intentionally has no Dock icon in production. |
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
