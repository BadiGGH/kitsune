# Changelog

All notable changes to Kitsune are documented here.

## [1.0.0] - 2026-12-31

### Added

- Chrome MV3 and Firefox MV2 browser extensions
- Per-tab color palette with `Kitsune` tab groups and child-tab inheritance
- `X-Kitsune-Color` request header injection
- Named proxy manager with add, edit, select, delete and one footer toggle
- Popup updater that checks the latest GitHub Release and opens the matching download
- Burp Suite extension that highlights matching Proxy history, strips `X-Kitsune-*` headers, rescans history and unloads cleanly
- Firefox per-color session isolation using containers
- Chrome per-color session isolation inspired by SplitSession: DNR cookie jars, `Set-Cookie` capture, DNR beacon and page-storage shims
- GitHub Actions release workflow that builds Chrome zip, Firefox XPI, Burp jar and all-in-one bundle
- Versioning through the root `VERSION` file and `scripts/set-version.sh`
- Zen paper-and-ink popup theme and minimal kitsune seal logo
- `INSTALL.md`, `SECURITY.md`, issue templates, pull request template, CI workflow, license and contributor docs
- Local OpenCode session persistence through `scripts/opencode-local.sh`
