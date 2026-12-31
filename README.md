<div align="center">

<img src="browser/icons/icon128.png" alt="Kitsune" width="112" height="112">

# Kitsune

**Nine colors. Nine tails. One Burp.**

A color-coded proxy workflow for Chrome, Firefox and Burp Suite. Color a tab and its traffic is highlighted in Burp with the same color. Save named proxies, switch between them in one click, and drop FoxyProxy.

![Chrome MV3](https://img.shields.io/badge/Chrome-MV3-4285F4?style=flat-square)
![Firefox MV2](https://img.shields.io/badge/Firefox-MV2%20%7C%20142%2B-FF7139?style=flat-square)
![Burp Montoya API](https://img.shields.io/badge/Burp-Montoya%20API-FF6633?style=flat-square)
![License MIT](https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square)

</div>

<p align="center">
  <img src="docs/popup.png" alt="Kitsune - Color tab" width="330">
  &nbsp;
  <img src="docs/proxies.png" alt="Kitsune - Proxies tab" width="330">
</p>

## The problem

Testing multiple accounts, roles or tenants usually means stacking two extensions: **PwnFox** colors tabs and highlights matching Burp traffic (Firefox-only, container-based, single proxy toggle), while **FoxyProxy** handles toggling and switching proxies (separate config, no idea about tab colors or Burp). Working with more than one Burp instance means editing proxy settings back and forth, and on Chrome the PwnFox workflow isn't available out of the box.

## What Kitsune solves

**Kitsune is PwnFox + FoxyProxy bundled into one and better integrated for Burp work.**

- **Tab color → Burp highlight, built in.** Pick a color for a tab; its requests carry `X-PwnFox-Color`, and the Burp extension highlights matching Proxy history entries in that color, then strips the header before forwarding.
- **Proxy manager, built in.** Save Burp listeners as named proxies (`Burp` → `127.0.0.1:8080`, `Burp Admin` → `127.0.0.1:28080`, …), click to switch, and toggle proxying with one switch, no second extension.
- **Chrome and Firefox.** Chrome MV3 (`declarativeNetRequest`) and Firefox MV2 (`webRequest`) share one UI and workflow.
- **Compatible.** Uses the `X-PwnFox-Color` header and values, so it works with PwnFox-aware tooling too.

## Features

- 9 per-tab colors with `Kitsune` tab groups (badge fallback for your own groups), inherited by child tabs
- Named proxies (name + host + port) with add/edit/delete/select in the **Proxies** tab
- Persistent footer showing the active proxy's name and `host:port` next to the on/off switch
- Burp **Kitsune** tab: highlighting toggle, header-stripping toggle, color legend, and **Rescan existing Proxy history**
- Header values: `red`, `orange`, `yellow`, `green`, `cyan`, `blue`, `pink`, `magenta` (Purple), `gray`; Burp also accepts `purple`, `turquoise`, `grey` and `#rrggbb`

## Install

```bash
make            # builds browser + burp
# artifacts: browser/build/{chrome,firefox} and dist/kitsune-{chrome,firefox,burp}-<version>.*
```

Requires `bash`, `zip`, `python3`, JDK 17+; `curl`/`sha256sum` only if the Montoya API jar needs downloading.

- **Chrome (121+):** `chrome://extensions` → Developer mode → **Load unpacked** → `browser/build/chrome`
- **Firefox (142+):** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → `browser/build/firefox/manifest.json`
  (temporary until restart; sign the XPI or use Developer Edition / ESR for permanent installs)
- **Burp:** **Extensions → Installed → Add → Java** → `dist/kitsune-burp-<version>.jar` (e.g. `dist/kitsune-burp-1.0.0.jar`)

## Usage

1. Start your Burp listener(s), e.g. `127.0.0.1:8080` and `127.0.0.1:28080`.
2. Open Kitsune → **Color** → pick a color for the tab.
3. Open **Proxies** → add `Name`, `Host`, `Port` (duplicate names/addresses and invalid hosts/ports are rejected) → click a proxy to activate it.
4. Toggle the switch in the footer bar on. The footer shows the active proxy name and `host:port`; switching proxies re-points the browser immediately.
5. Browse. Burp highlights requests from colored tabs. Use **Clear tab color** to stop.

Tab colors last for the browser session; saved proxies and settings persist. Old profile/port settings migrate automatically to `127.0.0.1`.

## Releases

The version lives in [`VERSION`](VERSION) and is synced to the build outputs:

```bash
./scripts/set-version.sh 1.1.0
git add VERSION browser/manifest.*.json
git commit -m "Release 1.1.0"
git tag v1.1.0
git push origin main v1.1.0
```

Pushing a `v*` tag runs [`.github/workflows/release.yml`](.github/workflows/release.yml): it verifies the tag matches `VERSION`, builds everything and attaches `kitsune-chrome-<version>.zip`, `kitsune-firefox-<version>.xpi` and `kitsune-burp-<version>.jar` to the GitHub Release.

Store installs (Chrome Web Store / AMO) update automatically. Unpacked and temporary builds cannot replace themselves, so the popup footer has a **Check for updates** button: it checks the latest GitHub Release, shows if a newer version exists, and opens the matching download.

## Contributing

Issues and PRs are welcome, please use the issue templates.

1. Fork the repo and make your change.
2. Run `make all` (build + Burp unit tests).
3. Load the unpacked/test builds in Chrome/Firefox/Burp and describe what you tested in the PR.
4. Never include real targets, cookies, tokens or project files in issues or PRs.

## Security

See [SECURITY.md](SECURITY.md) for the security model and caveats.

**Safe channel:** use GitHub's private vulnerability reporting: **Security tab → Report a vulnerability**. Please do **not** open public issues for security problems.

## Disclaimer

Created with AI assistance. Provided as-is, without warranty of any kind. Use only against systems you are authorized to test. Review the code before relying on it in production or high-risk environments.

## License

[MIT](LICENSE) © 2026 BadiGGH
