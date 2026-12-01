#!/bin/sh
# Retired (Dec 2026): the runner no longer runs in a herdr tab. It runs in herdr-core, started by `deco-chat watch`
# (the deco.chat app, or deco-chat.service). This plugin can be removed.
. ./lib.sh
"$HERDR" notification show "deco.chat" --body "The room runner now runs with the deco.chat app or \`deco-chat watch\`. Remove this plugin: herdr plugin uninstall deco-chat" 2>/dev/null || true
