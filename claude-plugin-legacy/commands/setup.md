---
description: Old name of /deco-chat:setup - set up deco.chat for this project
argument-hint: "[room link or id, optional]"
---

The vibebook plugin is now called deco-chat. Room: $ARGUMENTS.

1. Use the Skill tool to run `deco-chat:setup` with the arguments `$ARGUMENTS`. Follow it exactly, as if I had typed `/deco-chat:setup $ARGUMENTS`.
2. Only if there is no `deco-chat:setup` (the deco-chat plugin is not installed yet): run `claude plugin install deco-chat@deco-chat` (if Claude Code says that marketplace is not found, use `deco-chat@vibebook`, its old name), tell me in one line that it loads in the next session, and ask me to open a new session and type `/deco-chat:setup` there. Do not set up the project now.
