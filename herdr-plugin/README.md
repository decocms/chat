# deco.chat for herdr

This plugin opens one Claude Code for each deco.chat room, as herdr workspaces. Turn on **✻ Ligar Claude** in a room at [chat.decocms.com](https://chat.decocms.com). A workspace then opens in the project folder of the room, with Claude listening to the room. Turn it off, and the room stops waking that Claude. The workspace stays open with its context. Nothing stops a process.

```sh
herdr plugin install decocms/chat/herdr-plugin
```

- **Runner tab.** When herdr starts, the plugin opens a `deco-chat` tab that runs `deco-chat herdr` (one on each computer). The first time, it asks you to sign in through the browser. The action `deco-chat.start` opens it manually.
- **Room links.** Ctrl+click a `https://chat.decocms.com/b/<id>` link in a terminal to go to the workspace of that room. The action `deco-chat.open-room` does the same for the room that is linked to the current folder (`.deco-chat`, or the old `.vibebook`).
- **Logs.** The runner tab shows one line for each event, in English: `time  level  topic  message  key=value`. It shows when the runner opens, adopts or restarts a Claude, the rooms that are on, and the version of the CLI, the plugin and the hub. To see each pass, the room list cache and the room activity that the hub hears, run `deco-chat herdr --verbose`. To get JSON lines, add `--json`. The log does not show the text of messages.
- **Codex.** The runner opens Claude Code by default. To open Codex in each room, run `deco-chat herdr --agent codex` (or set `DECO_CHAT_AGENT=codex`). The runner installs the deco-chat plugin in Codex, and writes `~/.codex/rules/deco-chat.rules`, which lets only the `deco-chat` and `vibebook` commands run outside the Codex sandbox (it needs the network and `~/.deco-chat`).
- **What it changes.** Only the workspaces that it opened (or adopted) for rooms. It does not run anything that you did not turn on. Folder paths stay on your computer.

The build needs `curl`. If the deco-chat CLI is not installed, the build installs it into `~/.deco-chat`. The plugin works on macOS and Linux.
