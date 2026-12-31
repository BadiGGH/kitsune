# Contributing to Kitsune

Thanks for taking the time to improve Kitsune. Issues and pull requests are welcome.

> [!IMPORTANT]
> Never include real targets, cookies, tokens, credentials, Burp project files or private data in issues, PRs or commits. Use a local lab target for reproduction.

## Quick start

```bash
git clone git@github.com:BadiGGH/kitsune.git
cd kitsune
make all
```

| Command | What it does |
| --- | --- |
| `make all` | Browser builds, Burp jar, unit tests and all-in-one bundle |
| `make browser` | `browser/build/{chrome,firefox}` and browser archives |
| `make burp` | Burp jar and Java unit tests |
| `make clean` | Remove build output and `dist/` |

## Local OpenCode sessions

OpenCode can keep its session database inside this repository:

```bash
./scripts/opencode-local.sh
```

The script runs `opencode --standalone` with `OPENCODE_DB=.opencode/opencode.db`. Sessions, messages and settings live in `.opencode/` and are ignored by git.

`opencode.jsonc` pins the project to `opencode-go/deepseek-v4.1-flash` and disables other models and providers in this directory. Update that file only if you intentionally want to change the model policy.

## Project layout

| Path | Contents |
| --- | --- |
| `browser/common/` | Shared palette, validation, background core, cookie jars |
| `browser/chrome/` | MV3 background worker and isolation content scripts |
| `browser/firefox/` | MV2 background page with containers |
| `browser/popup/` | Shared popup UI |
| `burp/src/` | Montoya API Burp extension |
| `burp/test/` | Java unit tests |
| `docs/` | Screenshots used by the README |
| `scripts/` | Versioning and local OpenCode helpers |

## Testing

Before opening a PR:

```bash
make all
npx --yes web-ext lint --source-dir browser/build/firefox
```

- Load `browser/build/chrome` in Chrome or Chromium and verify tab colors, proxies, headers and session isolation.
- Load `browser/build/firefox/manifest.json` in Firefox and verify container sessions, colors and proxies.
- Load `dist/kitsune-burp-<version>.jar` in Burp and verify highlighting, header stripping and rescanning.

## Guidelines

- Keep changes small and focused.
- Follow the existing vanilla JS, Java 17 and shell style.
- Avoid adding third-party runtime dependencies.
- Never commit API keys, tokens, `.env` files, private keys or local session databases.
- Keep em dashes out of docs and comments.

## Commit messages

Use short imperative messages, for example:

```text
feat: add named proxy editing
fix: reload tabs after Set-Cookie navigation race
docs: clarify Chrome isolation limits
ci: upload all-in-one bundle
```

## Pull requests

- Describe what changed and why.
- List the browser and Burp versions you tested.
- Mention any new permissions or security implications.
- Make sure the PR checklist is complete.
