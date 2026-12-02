# deco.chat for herdr (retired)

This plugin is retired. Since deco-chat 1.10.10, the room runner does not run in a herdr tab. It runs in herdr-core terminals, with no window. The deco.chat app starts it, or you run it yourself:

```sh
deco-chat watch
```

Remove the plugin:

```sh
herdr plugin uninstall deco-chat
```

- **What runs.** The server keeps the list of agents that must run on each computer. You add an agent for a computer in "Seus agents" in a room. The runner opens each agent on that list and closes the others. It does not touch a Claude that you opened by hand.
- **Logs.** The runner writes one line for each decision to `~/.deco-chat/runner.log`.
- **See the agents.** Run `hc ls`, then `hc attach <terminal>`. The Herdr app also shows them: one space for each room (`docs/app.md`).
- **Room links.** The action `deco-chat.open-room` still asks the runner to show the agent of the room.
