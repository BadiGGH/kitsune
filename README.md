<div align="center">

<img src="browser/icons/icon128.png" alt="Kitsune logo" width="112" height="112">

# Kitsune

**Nine colors. Nine tails. One Burp.**

PwnFox + FoxyProxy merged into one browser extension for Chrome and Firefox, plus a Burp Suite extension that handles the colors.

[![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-4285F4?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/BadiGGH/kitsune)
[![Firefox MV2](https://img.shields.io/badge/Firefox-MV2%20%7C%20142%2B-FF7139?style=flat-square&logo=firefoxbrowser&logoColor=white)](https://github.com/BadiGGH/kitsune)
[![Burp Montoya API](https://img.shields.io/badge/Burp-Montoya%20API-FF6633?style=flat-square)](https://github.com/BadiGGH/kitsune)
[![GitHub release](https://img.shields.io/github/v/release/BadiGGH/kitsune?style=flat-square&label=release)](https://github.com/BadiGGH/kitsune/releases/latest)
[![License MIT](https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square)](LICENSE)

</div>

<p align="center">
  <img src="docs/popup.png" alt="Kitsune Color tab" width="330">
  &nbsp;
  <img src="docs/proxies.png" alt="Kitsune Proxies tab" width="330">
</p>

> [!NOTE]
> Kitsune replaces two extensions with one. PwnFox gives color-coded traffic in Burp. FoxyProxy switches proxies. Kitsune does both in a single browser extension and adds a Burp extension that reads `X-Kitsune-Color`, highlights matching Proxy history entries and strips the header before forwarding.

## Why Kitsune?

| Before Kitsune | With Kitsune |
| --- | --- |
| PwnFox for tab colors and Burp highlighting | Built-in `X-Kitsune-Color` and the Kitsune Burp extension |
| FoxyProxy for proxy switching | Built-in named proxies and one footer switch |
| Two extensions, two configs | One browser extension and one Burp jar |
| Firefox-only PwnFox workflow | Chrome and Firefox support |

## Features

| Area | What it does |
| --- | --- |
| Colors | 9 per-tab colors with `Kitsune` tab groups, inherited by child tabs |
| Sessions | Separate cookies and page storage per color in Chrome and Firefox |
| Proxy | Named `name`, `host`, `port` proxies with add, edit, select, delete and one toggle |
| Burp | Highlights Proxy history with the matching color, strips `X-Kitsune-*` headers, rescans existing history |
| Updates | Popup footer **Check for updates** checks the latest GitHub Release and opens the matching download |

### Session isolation

| Browser | How a color gets its own session |
| --- | --- |
| **Firefox** | Each color uses a Firefox container named `Kitsune <Color>` with separate cookies and storage |
| **Chrome** | Each color gets a cookie jar enforced with declarativeNetRequest, plus a page shim for `document.cookie`, `localStorage`, `sessionStorage`, IndexedDB, Cache Storage and `BroadcastChannel` |

<details>
<summary><b>Chrome isolation details and limits</b></summary>

<br>

**Isolated:** network cookies (including HttpOnly), `document.cookie`, Web Storage, IndexedDB, Cache Storage, `BroadcastChannel`, popups opened from colored tabs, and color switches.

**Not fully isolated:** HTTP cache, HTTP auth, client certificates, history, browser fingerprint, `SameSite` and `Path` semantics, CHIPS partitions, and the first request of a tab or popup opened before its color is applied.

**Trade-offs:** colored tabs reload when their color changes, service worker registration is blocked and existing workers are unregistered, and `SharedWorker` is disabled. DNR rules are capped at 900 regex rules / 4900 session rules. Full details are in [SECURITY.md](SECURITY.md#chrome-isolation-limits).

</details>

## Install

> [!TIP]
> Full step-by-step instructions for Chrome, Firefox and Burp Suite are in **[INSTALL.md](INSTALL.md)**.

| Release asset | Use in |
| --- | --- |
| `kitsune-chrome-<version>.zip` | Chrome / Chromium |
| `kitsune-firefox-<version>.xpi` | Firefox |
| `kitsune-burp-<version>.jar` | Burp Suite |
| `kitsune-bundle-<version>.zip` | All three files in one zip |

**Download:** grab the assets from the [latest GitHub Release](https://github.com/BadiGGH/kitsune/releases/latest).

**From source:**

```bash
make all
# browser builds: browser/build/{chrome,firefox}
# release files:  dist/kitsune-{chrome,firefox,burp}-<version>.*
```

> [!IMPORTANT]
> Requires `bash`, `zip`, `python3` and JDK 17+. `curl` and `sha256sum` are used only if the Montoya API jar needs to be downloaded.

## Usage

1. Start your Burp listener(s), for example `127.0.0.1:8080` and `127.0.0.1:28080`.
2. Open Kitsune, go to **Color** and pick a color for the tab.
3. Go to **Proxies**, add `Name`, `Host` and `Port`, then click the proxy to activate it.
4. Turn on the switch in the footer bar. The footer shows the active proxy name and `host:port`.
5. Browse. Burp highlights requests from colored tabs with the matching color.
6. Use **Clear tab color** to return the tab to the normal profile session.

> [!TIP]
> Use more than one Burp instance? Add both listeners as named proxies and switch between them from the **Proxies** tab.

## Special Thanks

- **[SplitSession](https://github.com/Misyuk-T/splitsession)** by Misyuk-T (MIT): inspired the Chrome per-color cookie jars, DNR beacon and page-storage shims.
- **[PwnFox](https://github.com/YesWeHack/PwnFox)**: the original colored-tab Burp workflow.
- **[FoxyProxy](https://github.com/foxyproxy/browser-extension)**: the proxy switching workflow Kitsune replaces.

## Contributing

Contributions are welcome. See **[CONTRIBUTING.md](CONTRIBUTING.md)** and the issue templates.

- Run `make all` before opening a PR.
- Never include real targets, cookies, tokens or Burp project files in issues or PRs.
- Local OpenCode sessions are stored inside this repo with `./scripts/opencode-local.sh` and ignored by git.

## Security

See **[SECURITY.md](SECURITY.md)** for the security model, permissions and Chrome isolation limits.

> [!CAUTION]
> **Safe channel:** use GitHub's private vulnerability reporting: **Security tab → Report a vulnerability**. Do not open public issues for security problems.

## Disclaimer

Created with AI assistance. Provided as-is, without warranty of any kind. Use only against systems you are authorized to test. Review the code before relying on it in production or high-risk environments.

## License

[MIT](LICENSE) © 2026 BadiGGH
