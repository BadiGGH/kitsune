# Publishing Kitsune on Firefox (addons.mozilla.org)

Publishing on addons.mozilla.org (AMO) is free. No payment or store fee is required. Once the add-on is approved, Firefox updates installed users automatically.

## Before you submit

The Firefox manifest is already prepared for AMO:

- `browser_specific_settings.gecko.id`: `kitsune@badigg.github.io`
- `browser_specific_settings.gecko.strict_min_version`: `142.0`
- `data_collection_permissions.required`: `["none"]`
- Explicit CSP: `script-src 'self'; object-src 'self';`
- No remote code, no analytics, no third-party scripts

Build the package from a clean tag:

```bash
./scripts/set-version.sh 1.0.0
make all
npx web-ext lint --source-dir browser/build/firefox
```

Expected artifact: `dist/kitsune-firefox-1.0.0.xpi`.

`web-ext lint` should report 0 errors and 0 warnings.

## Step 1: Create an AMO account

1. Go to <https://addons.mozilla.org/developers/>.
2. Sign in or create a free Mozilla account.
3. Open the Developer Hub.

## Step 2: Submit the add-on (web upload)

1. In the Developer Hub choose **Submit a New Add-on**.
2. Choose how the add-on is distributed:
   - **On this site (listed)**: recommended. Kitsune appears in AMO search, users install it from AMO, and Firefox updates it automatically.
   - **On your own (unlisted)**: Mozilla signs the XPI but it is not listed publicly. Useful if you only want to attach a signed XPI to GitHub Releases. Updates are not automatic unless you set up an update URL.
3. Upload `dist/kitsune-firefox-1.0.0.xpi`.
4. Let AMO validate the package. Fix any reported errors and upload again if needed.
5. If asked for source code: Kitsune is plain readable JavaScript with no transpilation or minification. Point the reviewer to the GitHub repository at the matching tag (`https://github.com/BadiGGH/kitsune/tree/v1.0.0`) and mention `make browser` builds the XPI.

## Step 3: Fill in the listing

Suggested values:

- **Name**: `Kitsune`
- **Summary**: `Nine-tailed Burp sessions: color-code tabs, tag requests with X-PwnFox-Color and switch named Burp proxies.`
- **Category**: Privacy & Security (or Developer Tools)
- **License**: MIT
- **Homepage**: `https://github.com/BadiGGH/kitsune`
- **Support site**: `https://github.com/BadiGGH/kitsune/issues`
- **Privacy policy**: not collecting data; you can state that no user data is collected or transmitted. The only network request from Kitsune itself is the manual **Check for updates** call to the public GitHub Releases API.

Suggested description:

> Kitsune colors browser tabs, adds an X-PwnFox-Color header to requests from colored tabs, and includes a Burp Suite extension that highlights matching Proxy history entries in the same color. It also manages named Burp proxy profiles (name, host, port) with a one-click toggle. Works in Chrome and Firefox.

## Step 4: Notes to reviewer (copy and adapt)

```text
Kitsune is a color-coded Burp Suite workflow extension.

- Color a tab, and requests from that tab get an X-PwnFox-Color header.
- The companion Burp extension reads that header, highlights Proxy history entries with the matching color, and removes X-PwnFox-* headers before forwarding.
- The popup's Proxies tab stores named HTTP proxies (name, host, port) in storage.local and applies only the active proxy when the user turns the proxy switch on.
- No analytics, telemetry, ads, remote code, or eval. All code is plain readable JavaScript included in the package.
- Network access: requests are only routed through the user-configured proxy; the only built-in request is the manual Check for updates fetch to api.github.com when the user clicks the button.
```

## Step 5: Permission justifications

AMO review may ask why each permission is needed:

| Permission | Why Kitsune needs it |
| --- | --- |
| `<all_urls>` | Attach `X-PwnFox-Color` to requests from colored tabs on any target site, and proxy arbitrary sites through the user-configured Burp listener |
| `tabs` | Read tab IDs and opener relationships to apply/clear per-tab colors, group tabs, inherit color in child tabs, and open the update download |
| `tabGroups` | Color tabs using browser tab groups |
| `proxy` | Route browser traffic through the active named proxy; removed when the user turns the proxy off |
| `webRequest`, `webRequestBlocking` | Add the `X-PwnFox-Color` request header on requests from colored tabs (Firefox) |
| `storage` | Store tab colors for the session (`storage.session`) and saved proxies/settings locally (`storage.local`) |

## Step 6: Submit and wait for review

- Listed add-ons go through Mozilla review. Review time varies; unlisted signing is usually much faster.
- You will receive an email or see the status in the Developer Hub.
- Once approved, install Kitsune from its AMO page: `https://addons.mozilla.org/firefox/addon/kitsune/` (the final slug is shown in the Developer Hub).

## Command line alternative (web-ext sign)

For CI or repeat submissions, use `web-ext sign`. Get API credentials from the AMO Developer Hub (Account → API credentials) and never commit them:

```bash
export WEB_EXT_API_KEY="user:12345678:123"
export WEB_EXT_API_SECRET="your-secret"

npx web-ext sign \
  --source-dir browser/build/firefox \
  --channel listed \
  --api-key "$WEB_EXT_API_KEY" \
  --api-secret "$WEB_EXT_API_SECRET"
```

Use `--channel unlisted` for a signed but unlisted XPI. Store credentials in environment variables or GitHub Actions secrets, never in the repository.

## Publishing updates

1. Bump the version:

```bash
./scripts/set-version.sh 1.1.0
```

2. Update and commit, then build:

```bash
make all
npx web-ext lint --source-dir browser/build/firefox
```

3. In the AMO Developer Hub open Kitsune and choose **Submit a New Version**, then upload `dist/kitsune-firefox-1.1.0.xpi`.
4. After approval, Firefox users receive the update automatically.

The same `v1.1.0` tag also triggers the GitHub Release workflow, which attaches the Chrome zip, Firefox XPI and Burp jar. If you publish a signed build on AMO, remember that AMO users update through AMO, while manual GitHub installs use the popup's **Check for updates** button.
