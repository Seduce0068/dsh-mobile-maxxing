# dsh-mobile-maxxing

> [日本語の README はこちら](README.md) · [简体中文](README.zh-CN.md)


Make the DeepSeek Harness Web UI useful on phones and tablets without changing the stock desktop experience.
The release contains three independent components: mobile UX and notifications, mobile Markdown tables, and an optional Japanese locale.

**[v1.0.19 release](https://github.com/Seduce0068/dsh-mobile-maxxing/releases/tag/v1.0.19)** · **[Fork release notes (v1.0.10–v1.0.19)](RELEASE-NOTES-v1.0.19.md)**

> This is a fork of the [upstream repository by @kuraneko1](https://github.com/kuraneko1/dsh-mobile-maxxing). Distribution and update checks point at `Seduce0068/dsh-mobile-maxxing`; upstream implementation and contributions are credited in [Contributors](#contributors).

## Install all three components

```sh
curl -fsSL https://raw.githubusercontent.com/Seduce0068/dsh-mobile-maxxing/main/scripts/install-mobile-bundle.mjs | node --input-type=module
```

The installer targets the `web` profile by default. Restart DSH and reload the browser after installation.
Set `DSH_PROFILE` to use another profile. `DSH_BUNDLE_TAG`, `DSH_LOCALE_VERSION`, and `DSH_MD_VERSION` pin the released component versions. `DSH_LOCALE_REF` explicitly switches the locale to a Git ref instead.

To install only the mobile package:

```sh
dsh plugin --profile web add https://github.com/Seduce0068/dsh-mobile-maxxing
```

## Highlights

- Installable PWA, offline app shell, safe-area and keyboard-aware mobile layouts
- In-app banners while visible and Web Push while backgrounded or closed
- Request-ID turn correlation, per-device subscriptions, parallel delivery with deadlines, and subscription recovery
- HTTPS-only push transport with validation of every DNS answer and no redirect following
- Per-browser theme, typography, chat, permission, and notification settings without changing shared Host settings
- Standalone mobile Markdown table styling with a desktop no-op
- Optional Japanese UI covering 65 namespaces and 2915 keys with zero English fallbacks

HTTPS or localhost is required for the service worker and Web Push. Enable notifications in **Settings → Mobile** and use the test action to verify the browser and OS configuration.

## Fork-specific behaviour (v1.0.10+)

These changes are made on top of upstream [`kuraneko1/dsh-mobile-maxxing`](https://github.com/kuraneko1/dsh-mobile-maxxing). Commit-level evidence is in the [combined release notes](RELEASE-NOTES-v1.0.19.md).

- **Intermediate goal rounds are silent** — automatic rounds admitted with `source.kind === "goal"` suppress both the in-app banner and Web Push. The final round that completes the goal, and ordinary human turns, still notify (`db2c6b9`).
- **Pull-to-refresh on standalone phones** — a top-edge pull refreshes the page again in home-screen apps. Only the vertical axis is reopened; horizontal drawer/edge gestures stay suppressed (`e7b696c`).
- **Turn rail side switch** — Settings → Mobile → Display lets this device put the conversation's turn rail on the left or right. The choice is saved in this browser's `localStorage`; shared settings and the PC are unaffected (`b7d87ae`, `c388c0d`, `43b2307`).
- **Anonymous PWA shell assets only** — the manifest, `sw.js`, icons and other static shell files are served before a session cookie exists. Conversations, `/api` and update checks still require authentication (`259799c`).
- **Update-check 503 fixed** — newer DSH runtimes no longer expose `connection.requestRejection`; its absence no longer turns every update check into a 503. The same compatibility fix covers push registration (`f994d9f`, `8669231`).
- **Distribution owner unified** — plugin update and settings links point at `Seduce0068/dsh-mobile-maxxing` (`e33a5bc`, `6aa76ac`).

See [detailed English usage](packages/dsh-mobile-maxxing/docs/USAGE.en.md) for the full description.

## Documentation and development

- [Detailed English usage](packages/dsh-mobile-maxxing/docs/USAGE.en.md)
- [Japanese usage](packages/dsh-mobile-maxxing/docs/USAGE.ja.md)
- [Detailed usage (简体中文)](packages/dsh-mobile-maxxing/docs/USAGE.zh-CN.md)
- [Fork release notes (v1.0.10–v1.0.19)](RELEASE-NOTES-v1.0.19.md)
- [Upstream v1.0.0 release notes](RELEASE-NOTES-v1.0.0.md)

```sh
npm test
npm run test:locale
npm run check:locale
npm run check:locale:generated
```

Use the [release command](README.md#リリース). It requires a complete locale and attaches only the four current artifacts, not older files retained in `dist/`.

## Contributors

- [@kuraneko1](https://github.com/kuraneko1), including commits under `_ryu15_`
- [@AliceSaikawa](https://github.com/AliceSaikawa)
- [@FlowingSPDG](https://github.com/FlowingSPDG)
- [@sahenjp](https://github.com/sahenjp)
- [@RNA4219](https://github.com/RNA4219)
- [@yebisu0529-ship-it](https://github.com/yebisu0529-ship-it)
- [@LYB926](https://github.com/LYB926)
- [@PyGuy2](https://github.com/PyGuy2)
- Issue reporters & reviewers: [@neutron42-jp](https://github.com/neutron42-jp), [@tjm8874](https://github.com/tjm8874), [@henaxxx](https://github.com/henaxxx), [@onemunanoyo](https://github.com/onemunanoyo), and everyone who contributed code review and verification

## License

MIT. See [LICENSE](LICENSE).
