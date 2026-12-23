# Changelog

## Unreleased

- macOS helper: running `macos/install.sh` or `macos/uninstall.sh` with a temporary `HOME` no longer replaces or stops your own helper, and the installer waits for the old helper to stop before it starts the new one.
- New check: `node test/keys.mjs` presses real keys on the test pages in a separate Chrome. The test page is also the live demo.
- The live demo page opens again: 8 broken bytes in AGENTS.md stopped GitHub Pages, and `node test/check.mjs` now fails on a text file that is not valid UTF-8.

## 1.2.1 (2026-12-07)

- Desktop helpers: an unknown command-line option (a typo such as `--chek`) now prints an error and the usage and exits with code 2, instead of starting the helper and its keyboard hook.

## 1.2.0 (2026-12-07)

- Solarity AI attribution: a "by Solarity AI" link in the extension popup and the Windows tray menu, company and copyright in the Windows helper's file details and the extension manifest, and new `--help` and `--version` options in both desktop helpers.
