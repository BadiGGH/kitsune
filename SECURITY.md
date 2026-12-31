# Security Policy

> [!IMPORTANT]
> Supported versions: security fixes target the latest released version (see [`VERSION`](VERSION)).

## Reporting a vulnerability

> [!CAUTION]
> Please **do not open a public issue** for security problems.

Use GitHub's private vulnerability reporting as the safe channel:

1. Open this repository on GitHub.
2. Go to the **Security** tab.
3. Click **Report a vulnerability**.
4. Include the affected component/version, reproduction steps and impact.

The report stays private between you and the maintainer while a fix is prepared. Please do not include real user data, production cookies/tokens, or details about third-party targets. Use a local lab target if possible.

If private reporting is not enabled on the repository yet, open a minimal public issue asking for a private channel **without vulnerability details**.

## Security model

| Area | Protections |
| --- | --- |
| **Permissions** | Only permissions needed for tab coloring, header injection, proxying and isolation. Chrome requests `webRequest` for observational `Set-Cookie` capture and registers two small isolation content scripts. Firefox requests `contextualIdentities` and `cookies` for containers and has no content scripts. No externally connectable messaging, no remote code, no runtime dependencies. |
| **CSP** | Both browser manifests enforce `script-src 'self'; object-src 'self';`. No `eval`, inline scripts or `innerHTML`. |
| **Messages** | The background accepts runtime messages only from its own extension (`sender.id`) and only known message types and setting keys. |
| **Validation** | Proxy names, hosts, ports, IDs, tab colors and list lengths are validated and normalized in the background. Proxy list capped at 50. |
| **Proxy** | Only the active saved proxy is applied. Turning the proxy off clears or removes it so system proxy settings stay untouched. |
| **Burp extension** | `X-Kitsune-Color` values are parsed against an allowlist; unknown values are ignored. All `X-Kitsune-*` headers are stripped before forwarding. Pending message tracking is bounded and errors are caught. Rescanning runs on a background thread; unloading deregisters handlers and interrupts the worker. |
| **Supply chain** | The Burp build verifies the Montoya API jar against a pinned SHA-256. The browser extensions have zero third-party JS dependencies. |

## Chrome isolation limits

Kitsune's Chrome isolation is inspired by [SplitSession](https://github.com/Misyuk-T/splitsession) (MIT). Colored tabs get a per-color cookie jar (DNR session rules replace `Cookie` and strip `Set-Cookie`; an observational `webRequest` listener with `extraHeaders` captures `Set-Cookie`). Page storage is namespaced by a MAIN-world shim that learns the tab color from a DNR-redirected `ctr.localhost` beacon. Service worker registration is rejected and existing workers are unregistered before reload; `SharedWorker` is disabled.

**Isolated:** network cookies (including HttpOnly), `document.cookie` (HttpOnly hidden), `localStorage`, `sessionStorage`, IndexedDB, Cache Storage, `BroadcastChannel`, color switches and redirect login races.

**Not fully isolated:**

- HTTP cache, HTTP auth, client certificates, history and browser fingerprint
- `SameSite` and `Path` semantics; CHIPS partitions
- Popups and `target=_blank` tabs opened before their color is applied
- XHR/fetch requests immediately following a `Set-Cookie` response can race the rule rebuild
- Chrome DNR limits: 900 regex rules and 4900 session rules; cookie jars capped at 300 cookies per color
- Content scripts run on all HTTP(S) pages to service the isolation beacon
- Blocking service workers can break sites that require them

## Caveats

- `X-Kitsune-Color` is advisory. Any client can send it, and direct or non-proxied requests expose it to the origin. Highlight colors are a workflow aid, not an authorization signal.
- Proxies are user-configured. Only route traffic through proxies you control.
- Broad host permissions (`<all_urls>`) are required so colored tabs can be tagged, isolated and routed on any target.
