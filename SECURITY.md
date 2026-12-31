# Security Policy

## Supported versions

Security fixes target the latest released version (see [`VERSION`](VERSION)).

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private vulnerability reporting as the safe channel:

1. Open this repository on GitHub.
2. Go to the **Security** tab.
3. Click **Report a vulnerability**.
4. Include the affected component/version, reproduction steps, and impact.

The report stays private between you and the maintainer while a fix is prepared. Please don't include real user data, production cookies/tokens, or details about third-party targets; use a local lab target if possible.

If private reporting isn't enabled on the repository yet, open a minimal public issue asking for a private channel **without vulnerability details**.

## Security model

- **Least privilege:** only permissions needed for tab coloring, header injection and proxying are requested. No content scripts, no externally connectable messaging, no remote code, no runtime dependencies.
- **Explicit CSP:** both browser manifests enforce `script-src 'self'; object-src 'self';`. No `eval`, inline scripts or `innerHTML`.
- **Message hardening:** the background accepts runtime messages only from its own extension (`sender.id`) and only the known settings keys.
- **Validation:** proxy names, hosts, ports, IDs, tab colors and list lengths are validated and normalized in the background. Proxy list is capped at 50.
- **Proxy safety:** only the active saved proxy is applied; turning the proxy off clears/removes it so system proxy settings stay untouched.
- **Burp extension:** `X-Kitsune-Color` values are parsed against an allowlist; unknown values are ignored. All `X-Kitsune-*` headers are stripped before forwarding. Pending message tracking is bounded and errors are caught.
- **Supply chain:** the Burp build verifies the Montoya API jar against a pinned SHA-256.

## Caveats

- `X-Kitsune-Color` is advisory. Any client can send it, and direct/non-proxied requests expose it to the origin. Highlight colors are a workflow aid, not an authorization signal.
- Proxies are user-configured; only route traffic through proxies you control.
- Broad host permissions (`<all_urls>`) are required so colored tabs can be tagged and routed on any target.
