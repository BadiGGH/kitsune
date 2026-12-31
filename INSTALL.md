# Installing Kitsune

Kitsune has two parts:

- A browser extension for Chrome or Firefox
- A Burp Suite extension (`kitsune-burp-<version>.jar`)

You can either download the latest release assets or build everything from source.

## Requirements

- Chrome 121+ or Firefox 142+
- Burp Suite 2025.x / 2026.x (Montoya API)
- Only for source builds: `bash`, `zip`, `python3`, JDK 17+; `curl` and `sha256sum` are used only if the Montoya API jar needs to be downloaded

## Option A: Download the latest release

1. Open the [latest GitHub Release](https://github.com/BadiGGH/kitsune/releases/latest).
2. Download the asset for each tool you use:

| Asset | Install in |
| --- | --- |
| `kitsune-chrome-<version>.zip` | Chrome / Chromium |
| `kitsune-firefox-<version>.xpi` | Firefox |
| `kitsune-burp-<version>.jar` | Burp Suite |

3. Continue with the install steps below.

Note: unpacked Chrome extensions and temporary Firefox add-ons do not update themselves. Use **Check for updates** in the popup footer to check the latest GitHub Release and open the matching download. Firefox installs from addons.mozilla.org update automatically.

## Option B: Build from source

1. Clone or download the repository.
2. Run:

```bash
make all
```

3. Use the resulting files:

| Build output | Use |
| --- | --- |
| `browser/build/chrome/` | Load unpacked folder for Chrome |
| `browser/build/firefox/manifest.json` | Temporary add-on for Firefox |
| `dist/kitsune-chrome-<version>.zip` | Chrome release archive |
| `dist/kitsune-firefox-<version>.xpi` | Firefox package |
| `dist/kitsune-burp-<version>.jar` | Burp extension |

The version comes from the root `VERSION` file (currently `1.0.0`). To prepare a release, run `./scripts/set-version.sh 1.1.0`, commit the changes, then push a matching tag (`git tag v1.1.0 && git push origin v1.1.0`). The release workflow builds and attaches all three assets to the GitHub Release.

## Install in Chrome (121+)

1. If you downloaded the release zip, unzip `kitsune-chrome-<version>.zip`. It extracts a single folder named `kitsune-chrome-<version>/` with `manifest.json` directly inside it.
   If you built from source, the equivalent folder is `browser/build/chrome/`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** in the top right.
4. Click **Load unpacked**.
5. Select the extracted `kitsune-chrome-<version>/` folder from step 1 (the folder that contains `manifest.json`).
6. Pin Kitsune from the extensions (puzzle) menu so the icon stays in the toolbar.
7. Click the Kitsune icon. You should see the Color and Proxies tabs, `v1.0.0` and **Check for updates** in the footer.

## Install in Firefox (142+)

### Install from Firefox Add-ons (once published)

Once Kitsune is published on Firefox Add-ons (addons.mozilla.org), install it directly from Firefox itself:

1. In Firefox, open **Add-ons and themes** (`about:addons`) or go to <https://addons.mozilla.org/firefox/>.
2. Search for **Kitsune** or open the Kitsune add-on page.
3. Click **Add to Firefox** and confirm.
4. Pin Kitsune from the extensions menu.
5. Firefox updates the add-on automatically.

### Manual / temporary install (testing or before publishing)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `dist/kitsune-firefox-<version>.xpi` from a release/build, or `browser/build/firefox/manifest.json` from a source build.
4. Pin Kitsune from the extensions menu.
5. Temporary add-ons are removed when Firefox closes. Use this for testing.

A self-built unsigned XPI can also be loaded permanently in Firefox Developer Edition or ESR with `xpinstall.signatures.required` set to `false` in `about:config`, but it will not auto-update and is not recommended for regular use.

## Install in Burp Suite

1. Start Burp Suite.
2. Open **Extensions → Installed** (the **Extender** tab in older versions).
3. Click **Add**.
4. Set extension type to **Java**.
5. Select `dist/kitsune-burp-<version>.jar`.
6. Click **Next**.
7. A **Kitsune** suite tab appears. Use it to toggle highlighting, toggle `X-PwnFox-*` header stripping, view the color legend, or rescan existing Proxy history.

## First run checklist

1. Start a Burp Proxy listener, for example `127.0.0.1:8080`.
2. Open the Kitsune popup → **Proxies** → add a proxy with a name, host `127.0.0.1` and port `8080` → click it to make it active.
3. Switch to **Color** and pick a color for the current tab.
4. Turn on the proxy switch in the footer bar. The footer shows the active proxy name and `host:port`.
5. Browse. Requests from the colored tab appear in Burp Proxy history highlighted in the matching color.
6. Use **Clear tab color** to stop highlighting that tab.

Need more than one Burp instance? Start another listener (for example `127.0.0.1:28080`), add it as a second named proxy in the Proxies tab, and switch between them. The active proxy name and address are always shown in the footer and the proxies list.
