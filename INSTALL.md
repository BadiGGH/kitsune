# Installing Kitsune

Kitsune has two parts:

1. **Browser extension** for Chrome or Firefox
2. **Burp Suite extension** (`kitsune-burp-<version>.jar`)

> [!IMPORTANT]
> Requirements: Chrome 121+ or Firefox 142+, and Burp Suite 2025.x or 2026.x (Montoya API). Source builds also need `bash`, `zip`, `python3` and JDK 17+. `curl` and `sha256sum` are used only if the Montoya API jar needs to be downloaded.

## Step 1: Get the files

### Option A: Download the release

Grab what you need from the [latest GitHub Release](https://github.com/BadiGGH/kitsune/releases/latest):

| File | Use in |
| --- | --- |
| `kitsune-chrome-<version>.zip` | Chrome / Chromium |
| `kitsune-firefox-<version>.xpi` | Firefox |
| `kitsune-burp-<version>.jar` | Burp Suite |
| `kitsune-bundle-<version>.zip` | All three files in one zip |

### Option B: Build from source

```bash
make all
```

| Build output | Use |
| --- | --- |
| `browser/build/chrome/` | Chrome unpacked folder |
| `browser/build/firefox/manifest.json` | Firefox add-on manifest |
| `dist/kitsune-chrome-<version>.zip` | Chrome release archive |
| `dist/kitsune-firefox-<version>.xpi` | Firefox package |
| `dist/kitsune-burp-<version>.jar` | Burp extension |
| `dist/kitsune-bundle-<version>.zip` | All three files in one zip |

> [!NOTE]
> The version lives in [`VERSION`](VERSION) (currently `1.0.0`). Run `./scripts/set-version.sh 1.1.0`, commit the change, then push a matching tag (`git tag v1.1.0 && git push origin v1.1.0`). The release workflow builds all four files and attaches them to the GitHub Release.

## Step 2: Install the browser extension

### Chrome

1. Unzip `kitsune-chrome-<version>.zip`. It extracts a folder named `kitsune-chrome-<version>/` that contains `manifest.json`.
   If you built from source, use `browser/build/chrome/` instead.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** in the top right.
4. Click **Load unpacked**.
5. Select the folder from step 1 (the one containing `manifest.json`).
6. Pin Kitsune from the extensions (puzzle) menu.
7. Click the Kitsune icon to open the popup.

> [!TIP]
> In Chrome, each color gets its own cookie jar and isolated page storage (`document.cookie`, `localStorage`, `sessionStorage`, IndexedDB, Cache Storage and `BroadcastChannel`). Changing a tab's color reloads it into the new color session.

> [!WARNING]
> Colored tabs block service worker registration and disable `SharedWorker`. See [SECURITY.md](SECURITY.md#chrome-isolation-limits) for the full list of Chrome isolation limits.

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…**.
3. Select `kitsune-firefox-<version>.xpi`, or `browser/build/firefox/manifest.json` if you built from source.
4. Pin Kitsune from the extensions menu.

> [!NOTE]
> Every color uses a Firefox container named `Kitsune <Color>` (for example `Kitsune Red`). Cookies, localStorage and logins are separate for each color. When you color a tab, Kitsune reopens it in that color's container, so the page refreshes in the isolated session.

> [!WARNING]
> Temporary add-ons are removed when Firefox closes. To load this unsigned build permanently, use Firefox Developer Edition or ESR and set `xpinstall.signatures.required` to `false` in `about:config`.

## Step 3: Install the Burp extension

1. Start Burp Suite.
2. Open **Extensions → Installed** (called **Extender** in older versions).
3. Click **Add**.
4. Select extension type **Java**.
5. Choose `kitsune-burp-<version>.jar`.
6. Click **Next**.
7. Open the new **Kitsune** tab in Burp.

From the **Kitsune** tab you can toggle highlighting, toggle `X-Kitsune-*` header stripping, view the color legend, and rescan existing Proxy history.

## Step 4: First run

1. Start a Burp Proxy listener, for example `127.0.0.1:8080`.
2. Open the Kitsune popup, go to **Proxies**, and add a proxy with a name, host `127.0.0.1`, and port `8080`. Click it to make it active.
3. Go to **Color** and pick a color for the current tab. This gives the tab its own session: Chrome reloads it into that color's cookie and storage namespace, and Firefox moves it into that color's container.
4. Turn on the switch in the footer bar. The footer shows the active proxy name and `host:port`.
5. Browse. Requests from the colored tab are highlighted in Burp Proxy history with the matching color.
6. Click **Clear tab color** to stop highlighting the tab.

> [!TIP]
> To use a second Burp instance, start another listener such as `127.0.0.1:28080`, add it as another named proxy in the **Proxies** tab, and select it when needed.

## Updating

Unpacked Chrome extensions and temporary Firefox add-ons do not update automatically. Use **Check for updates** in the popup footer to check the latest GitHub Release and open the matching download, then repeat the install step for that tool.
