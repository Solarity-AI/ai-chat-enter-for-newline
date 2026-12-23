#!/bin/sh
# SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
# SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
# Stops Claude Enter Newline for macOS and removes its LaunchAgent and build.
# A HOME that is not the signed-in user's own home folder removes that folder's files only.
set -eu
label=ai.solarity.claude-enter-newline
# The loaded job belongs to the signed-in user, not to HOME: a run with a temporary HOME must not stop it (#134).
login_home="$(id -P 2>/dev/null | cut -d: -f9)"
if [ "$HOME" -ef "$login_home" ]; then
    launchctl bootout "gui/$(id -u)/$label" >/dev/null 2>&1 || true
fi
rm -f "$HOME/Library/LaunchAgents/$label.plist" "$HOME/.local/state/claude-enter-newline/ClaudeEnterNewline"
printf '\033[32m%s\033[0m\n' "✅ Claude Enter Newline for macOS removed"
