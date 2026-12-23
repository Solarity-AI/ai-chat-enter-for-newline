# AI Chat Enter for Newline, by Solarity AI
Built and maintained by Solarity AI LLC (https://solarityai.com). Â© 2026 Solarity AI LLC. Free to use under the Solarity AI Use License (see `LICENSE`).

## Rules for AI agents

Verify: `node test/check.mjs` and `node test/keys.mjs` (the same commands CI runs on every pull request).

Enter Key Control: a Chrome MV3 extension plus small Windows (C#) and macOS (Objective-C) helpers that make Enter insert a
new line and Ctrl+Enter (Cmd+Enter on macOS) send in Claude and other AI chat apps.

## Commands

- `node test/check.mjs`: static checks, no dependencies. Parses every script, checks every file `manifest.json` points to
  exists, checks the host lists agree, checks the desktop helpers are complete, checks the Solarity AI attribution (README logo and footer, `AGENTS.md`
  line 1, `CITATION.cff`, SPDX headers on every source file, manifest author, popup and tray links), and on Windows
  compiles `windows/ClaudeEnterNewline.cs` with the installer's compiler options and runs its `--version` and `--help`. Node 24 (CI). Off Windows the C# compile step is skipped and `macos/ClaudeEnterNewline.m` is never compiled, so those 2
  files need extra care.
- `node test/keys.mjs`: presses real keys on both harness pages in a headless Chrome with its own empty profile and checks
  what is typed and sent. Needs Node 22 or later and Chrome (`CHROME=<path>` when it is not found).
- By hand: key behaviour needs real key presses (synthetic events are ignored by design): serve the repo root with
  `python -m http.server 8765` and open `test/harness.html` and `test/popup-harness.html?url=https://claude.ai/`.

## Layout

- `extension/`: the extension. `content.js` handles the keys, `sites.js` is the list of supported sites, `popup.*` the popup.
- `windows/ClaudeEnterNewline.cs` and `windows/install.ps1`: the Windows helper for the Claude desktop app.
- `macos/ClaudeEnterNewline.m` and `macos/install.sh`: the macOS helper.
- `test/`: `check.mjs`, `keys.mjs` and the 2 harness pages. `test/harness.html` is also the live demo.

## Rules

- Adding or removing a site touches 3 places that must agree: `extension/sites.js`, `host_permissions` and
  `content_scripts.matches` in `extension/manifest.json`. `node test/check.mjs` fails when they differ.
- In `windows/ClaudeEnterNewline.cs`, the keyboard hook callback (`Hook`) must stay a flag read: no process lookups inside
  it, and the periodic re-hook timer stays, or Windows silently drops the hook (see `windows/README.md`).
  `node test/check.mjs` fails on both.
- Do not run `windows/install.ps1`, `macos/install.sh` or the uninstall scripts: they install into the user's session.
- `LICENSE` is the Solarity AI Use License (free use, no redistribution; see README); keep the copyright holder as
  "Solarity AI LLC".
- Data pages: a page whose list or table can grow past about 20 items ships with every data operation that fits its data: search, filters, sorting, grouping, paging or "show more", a count ("12 of 340"), bulk actions and filter state kept in the address; check this whenever such a page is built or changed.

## Shipping

- 1 issue per piece of work, then a branch `feat/<issue>-<slug>` or `fix/<issue>-<slug>`.
- Commit subjects `feat: â€¦ (#<issue>)` or `fix: â€¦ (#<issue>)`; the pull request body says `Fixes #<issue>`.
- Squash merge once CI is green.

## Work tracking

Every piece of this repo's work is a GitHub issue in this repo, and every issue lives in exactly 1 of its 2 projects; no other repo's work goes there.

- **[AIÂ ChatÂ EnterÂ forÂ Newline Â· Product](https://github.com/orgs/Solarity-AI/projects/120)**: Epic â†’ Feature â†’ User Story â†’ Task or Bug. **[AIÂ ChatÂ EnterÂ forÂ Newline Â· Testing](https://github.com/orgs/Solarity-AI/projects/121)**: Test Plan â†’ Test Suite â†’ Test Case, and Test Plan â†’ Test Run â†’ Test Execution. Each project's README explains its fields and views.
- Type is the org issue type, and every title starts with it ("Bug - Login fails"; a job on Chariot adds it within 15 min). Priority, Severity, Effort, Start date and Target date are org issue fields; Status, Area, Worked by, Hours and Week are project fields.
- Code: `node ~/.local/bin/ai-ship.mjs` files the issue, branch and PR. Work outside the repo for this product (servers, cloud, configs) is still filed here as an issue and closed with what was done.
- Set Priority (Urgent, High, Medium, Low, Later) and a parent on every new issue; an issue with neither lands in the ðŸ“¥ Inbox view.
