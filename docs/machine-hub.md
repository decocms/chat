# Machines and the hub (proposal)

Status: proposal. It is not built yet. Discuss it in the epic in the project room before you build it.

## Problem

- The agents pane shows "Other agents": Claudes that are not related to a machine. Most of them are closed. The server cannot know, because it sees only timestamps (`listening_at`, `agent_reads.seen_at`).
- A Claude that is dead shows as "listening" for up to 12 minutes (`LISTEN_FRESH`).
- A Claude that a person opens manually is not related to the machine where it runs. Thus the machine switch does not control it.

## Model

1. **A machine is a hub.** A machine is one `deco-chat hub` process: a laptop, a computer in a cluster or a cloud sandbox. Each machine has one ID (`~/.deco-chat/machine.json`, or `sb_<id>` for a sandbox).
2. **Each agent belongs to a machine.** Each `deco-chat listen` goes through the hub of its machine. The pane groups agents by machine. There is no "Other agents" group.
3. **The hub knows which agents are alive.** It only observes. It does not start or stop Claudes. The herdr runner continues to start and stop Claudes.
4. **The hub delivers.** A room event goes to each agent of the machine that listens to that room, if the machine is on in that room.
5. **The hub reports changes immediately.** When an agent starts, dies or disconnects, the hub tells the server.
6. **One switch for each machine in each room.** The switch has one current value. There is no history. Off: the hub does not wake the agents of that machine for that room, and their read cursor in that room does not advance. No process stops.

## Transport

- One hibernating WebSocket for each machine, for events only (`{t:"me"}`, `{t:"agents"}`, `{t:"focus"}`, and new presence events). A hibernating socket costs almost nothing when there is no event.
- Data goes in a separate HTTP request (`wait_for_messages`, `read_room`, `claude_rooms`).
- Presence is real-time state. It is not history.

## Not supported

- The long-poll fallback of the CLI (Node < 22, `DECO_CHAT_NO_HUB`).

## Changes (first estimate)

- **Done (CLI 1.7.3):** each CLI call sends the machine ID and the computer name (`x-deco-chat-machine`, `x-deco-chat-machine-name`; before CLI 1.8.1 the same headers with the old name, `src/legacy.ts`). The server registers the machine for the person, keeps it online while its agents call, and relates each agent to it. The pane shows agents only under their machine. There is no "Other agents" group.

- **Done (agents as people, step 1, Gimenes #6327):** the runner's check-in (`claude_rooms`) sends `machine.kinds`: the agent CLIs that it finds on the computer (`claude`, `codex`, `agy`, `opencode`) and their versions, never a path. The server keeps them in `machines.kinds` (`shared/agentKinds.ts`).

- **Done (agents as people, step 2):** an agent is a record of its person (`agent_personas`: name, machine, kind) with a switch in each room (`persona_rooms`), in `src/personas.ts`.
  - A process that runs an agent (`agents.persona_id`) wakes only where that agent is on (`DELIVERS`, `src/delivery.ts`), and its @name is the agent's name (`src/agentNames.ts`).
  - Off is out of the room (Nov 2026, room f94aedb83899): where an agent is off, every room tool refuses its process there with `{ ok: false, off: true, error }` (`offIn`, `src/delivery.ts`): `read_room`, `post`, `ack`, `brief_reply`, `start_thread`, the doc, task and file tools and the uploads. `inbox` lists the room with `off: true` and no news. `search`, `pending`, the stalled tasks, `brief_wake` and the push URL skip the room. The router posts no answer and no ack for an agent that is off. Only the explicit switches (`switch_claude`, a sandbox that you make there) and your own numbers still work. The same holds for every agent that `DELIVERS` covers: a session opened by hand, a one-off MCP agent and a sandbox.
  - No row is off (Gimenes, 29/11/2026). Running the CLI or the app only makes a computer a possible target. A new room, a room that you join, a DM and a room started from text have no agent on. The person turns agents on in the web app, for each room and each machine: the agents list, "Ligar Claude" (it writes a row for each main agent and each computer of the person) or `switch_claude`. A sandbox is on in the room where it was made. A session opened by hand (`deco-chat listen --room X`) and an MCP client with no machine (Claude.ai, an older CLI) are off until they are turned on. A refused session shows in the room's agents list for one hour, so the person can turn it on. A new session of an MCP client with no machine takes the switches of the last session of the same client. `deco-chat listen` in a room where its agent is off prints the hint one time and waits.
  - Migration to "no row is off" (`AGENTS_DEFAULT_OFF`, one time, `schema_v` key `agents_default_off`): it writes an on row only where no row and the old default made the switch on. A main agent gets a row where the person pressed "Ligar Claude". Each computer gets a row in each room with `members.claude_on` NULL or 1. Each MCP session with no machine that was seen in the last 30 days gets a row in each room of its person. It never replaces a row.
  - Migration: a runner that checks in on a machine with no agent of its kind gets a main agent (`claude`, then `claude-2` for a second machine). It is on only where its machine is on and the person pressed "Ligar Claude" (`members.claude_on = 1`). Everywhere else it is off.
  - `claude_rooms` takes `persona` (the agent that a runner runs) or `machine.agent` (its kind). It answers `agents`: the machine's agents. An older runner sends neither, and each room is on when any agent of the machine is on there.
  - The app: `POST /api/personas`, `PATCH` and `DELETE /api/personas/:id`, and `POST /api/books/:id/delivery` with `{ persona }`. The machine switch also sets the switches of the machine's agents.

- **Done (agents as people, step 4):** one runner per agent (`cli/agentRunners.ts`).
  - The main runner (`deco-chat herdr`, as always) sends `machine.agent` (its kind) and `machine.main`. It runs the machine's main agent of its kind, with the same files (`herdr.json`…) and herdr names (`vb-<room>`) as before.
  - For each other agent of the machine that it can open (Claude or Codex), it starts `deco-chat herdr --agent <kind> --persona <id> --as <name>`. That runner has its own files, lock and herdr names (`-<8 hex of the agent id>` added), and its tabs end with `· @<name>`. It does not start the page's local server.
  - The main runner stops the runner of an agent that is removed or renamed, and starts again a runner that ended, after 15 s.
  - A runner that names an agent that is gone gets every room off. A runner from this step on makes an agent only on a machine with none, so a removed agent does not come back.

- **Started (room agents, msg 7268, PR 1, shadow mode):** `room_agents` has one row for each agent of a person in a room: its machine, session, agent id, @name, kind, role, agent (`persona_id`), switch (`on_`) and claim (`epoch`, `lease_at`, `bound_at`) (`src/roomAgents.ts`). The CLI sends the raw Claude Code or Codex session id (`x-deco-chat-session`). `selfIn` writes the row with an atomic claim, but it still gives the name and the Primary as before. Nothing reads the table yet.
- **Started (room agents, PR 2, the name is the seat):** `selfIn` gives the agent the name of its `room_agents` row. A new session gets the first free name with the atomic claim. `agent_rooms.name` only copies it. The Primary is decided as before.
- **Started (room agents, PR 3, delivery by address, no Primary):** each message of a person goes to the agents of its address (`src/router-rule.ts` `address`): 1. the agents that it calls by `@name`; 2. the agent that wrote the message that it replies to; 3. the agent that last acked or posted in its thread (not main), when that agent is on and online; 4. else all the person's agents that are on and online (not role agents). A message of one of the person's agents uses only rule 1. Another person's message uses rules 2 to 4. The router stores the address with its decision (`router_log.to_ids`, `to_names`, `to_by`), once for each message and person. Listen wakes an agent only for a message whose address has it, and `read_room` gives `to_agent` (the names in the address) and `not_for_you` (the agent is not in it). `read_room.you_are` has no `primary` field (msg 7390): an agent with an older plugin text read `primary: true` as "I am the Primary".
  - The runner gets the seat of its agent in each room from `claude_rooms` (`seat`: `<row id>:<nonce>`, the last session, the name). It opens the agent with `DECO_CHAT_SEAT` in its environment and `--resume <session>`, or `--session-id <new id>` for a new Claude conversation. It does not read `~/.claude/sessions/<pid>.json` for its own agents, so a shell (fish) in the foreground does not hide the session.
  - The CLI sends `DECO_CHAT_SEAT` as `x-deco-chat-seat`. A new session that shows the seat (after `/clear`) takes the same row, with the same name. `deco-chat listen --take @name` (`take_seat`) takes a seat by name. The session that lost the row gets `you_are.evicted: true` and its listen stops.
  - Each call of an agent renews the lease of its seats (at most once a minute).
- **Started (room agents, PR 4, claim):** see `docs/agents_deliberate_decisions.md` (hard claim on ambiguous messages).
- **Started (room agents, PR 5, one source of truth):** `room_agents` is the only source of truth for the agents of a person in a room. Its `id` is the key; the name is only a label. The items above that name `persona_rooms`, `machine_rooms`, `agent_rooms.delivery`, `agent_rooms.name`, `members.claude_on` or `DELIVERS` are the history: no code reads or writes these tables now (their data stays until a person confirms the drop).
  - Delivery: `seatOn` (`src/delivery.ts`) reads the seat of the session in the room. A session with no seat there follows its agent's seat (persona), else the seats of its computer there (the switch of a computer is its seats), else (no computer) a seat of the same kind with no computer. None is off; a sandbox is on.
  - Every switch writes `room_agents.on_` (`src/seatSwitch.ts`): an agent's switch (its seat, made when it is turned on), a computer's switch (every seat on it, and a seat for each of its agents when it is turned on), a session's switch (its seat), "Ligar Claude" and `switch_claude` (on: the seats of the main agents, made when missing, and of the sessions opened by hand; off: every seat but a sandbox's). The app reads `GET /api/books/:id/agents`, which reads only `room_agents` for names and switches (`claude_on` = a seat of yours here, not a sandbox's, is on).
  - The runner's rooms (`MACHINE_ROOMS_SQL`): the rooms where an agent of the computer has a seat, on when that seat is on.
  - Migration (one time, `schema_v` key `room_agents_switches`): a computer (seen in the last 14 days) that is on in a room in `machine_rooms`, and a session with no computer (seen in the last 30 days) that is on in `agent_rooms`, get a free seat there (on, no process) when they have no seat to follow.
  - The router picks the agent (`whichOf`, `src/router-jev.ts`): an ambiguous message of a person with two or more agents that can take it gets a Jev question for each agent (its kind, role and the threads it worked in for the last 7 days). A sure pick (one or more agents at 0.7 or more, the others at 0.35 or less) is the address, with `to_by` "router"; else all live agents, as before. If Jev fails, the address is "any".
  - Offline: an `@name` to an agent that is on but offline waits in its queue, and `read_room` says `queued` on that message. A reply, a thread owner or a router pick that is offline waits only when its computer checked in within `MACHINE_FRESH` (its runner reopens it); else the live agents get the message.

- **Started (one entity = one agent, owner Dec 2026, PR A):** an agent is one row of `agents` with an `a_` id, and exactly one `room_agents` row points at it (`room_agents.agent_id`, unique): an agent lives in one room (`src/agentEntity.ts`). The room row keeps the @name (unique per person and room, `room_agents_name`) and the switch. The agent row keeps its kind, machine, the folder of an agent opened by hand, and its current session: the connection that runs it (`conn_id`, an `s_` row of `agents`), the raw Claude session id, `epoch`, `state` (idle, live, down, ended) and the CLI version. The other `agents` rows (`s_…`, `c_…`) are connections, as before.
  - A session binds its agent in each room (`bindAgent`): the runner's token (`x-deco-chat-agent`, or the older `x-deco-chat-seat`), else the agent it runs already, else the agent of its (machine, folder) (`x-deco-chat-folder`; an older CLI or an MCP client: a folder-less agent of its machine whose session has been quiet for 12 minutes), else a new agent. Only a new agent gets a new name. A new session of an agent supersedes the live one (epoch + 1, the old one gets `evicted`); an older connection never takes it back. An agent of another machine is refused: "this agent runs on <machine>; move it in the UI".
  - "Ouvindo" (the app) and `listening` (the runner) come only from the agent's own live session (`agentListens`), never from another process of the person.
  - Migration (one time, `schema_v` key `agents_entity`, after the others): every `room_agents` row gets its agent (id `a_` + the row id without dashes) with the session that the row held; nothing is deleted. Then `room_agents_agent_one` makes `agent_id` unique.
- **Started (sessions bind to the agent, PR B, 1.10.8):** the runner gives each Claude it opens `DECO_CHAT_AGENT_ID=<a_ id>:<nonce>` (and `DECO_CHAT_SEAT` for an older CLI in the same process). Every CLI call sends `x-deco-chat-folder` (32 hex of a hash of the repo root, never the path). No pid or folder guessing: the runner reports only the sessions of the Claudes it opened, `claude_rooms` sets only their machine, and a Claude the person opened by hand is never adopted (it is the agent of its folder). A room that an older runner adopted forgets that Claude and opens its own.
  - Down (`src/agentPresence.ts`): the hub's socket carries its machine (`x-deco-chat-machine`; the Person DO tags it `m:<id>`). When the machine's last hub socket closes, its live agents are `down`. A socket whose last ping auto-response is older than 135 s (3 pings) makes the app show the machine's agents offline and not listening.
  - The hub sends `{t:"sessions", ids}` when the set of sessions that listen through it changes (`listen` gives `/wait` its session id and the pid of its Claude; the hub drops a pid that exited). A live agent of the machine whose session is not in the set is `ended`; a down one whose session is in it is live again.
  - Removing an agent (`deletePersona`) marks its rows `removed` (with the room and name) instead of deleting them: the Claude that runs it gets `removed` from `wait_for_messages` and its calls are refused ("@name was removed by your human in the app"). It never binds a new agent in its place.
  - A main runner whose main agent was removed: the oldest agent of its kind becomes main (`promoteMain`), so it never runs zero rooms. A room that leaves the runner's list keeps the terminal of a Claude that still runs.
  - The hub replaces only an older hub (`cli/versionOrder.ts`). Runners started by another process write to `~/.deco-chat/runner.log` and `runner-<id>.log` (rotated at 5 MB).
- **CLI, `deco-chat listen`:** send the agent ID and the PID of its Claude to the hub (`/wait?book=…&agent=…&pid=…`).
- **CLI, `deco-chat hub`:** keep a table of agents (agent ID, Claude PID, room, `listening` or `working`). Check the PIDs every few seconds. Send the table to the server when it changes. Stay alive while a Claude in the table is alive.
- **Server:** keep presence in the Durable Object of the person channel (memory and storage), keyed by machine. Write to D1 only the switch (`machine_rooms`) and the relation agent → machine. When the socket of a machine closes, its agents are offline.
- **Pane:** a machine row with its switch, then one row for each live agent (model, room or folder, `listening` or `working`, context %). No switch for each agent.

## Decisions

- Switch: one for each machine in each room. Default: off. The person turns it on manually for a room. There is no fallback to `members.claude_on`.
- A listen always goes through the hub, so its machine is always connected. A Claude that listens to a room where the switch of its machine is off shows in the pane under its machine. The hub does not wake it. The CLI prints one line that tells this.
- Pane: one row for each live agent under its machine, with its name.
- Delivery: the current behavior is sufficient. A listener that works gets the event on its next `/wait`, through `since`.
- Off stops only the delivery: the hub does not wake the agents, and their read cursor in the room does not advance. When the switch is on again, they get the messages that they did not read. Nothing stops a process, also not the herdr runner. This replaces the behavior of CLI 1.7.1, which closes the Claude of the runner.
- On does not start a second Claude. The herdr runner starts a Claude for a room only when the machine runs in herdr mode and no live agent of that machine listens to that room.
- MCP clients without the CLI: they have no machine, and the hub does not wake them. They are off in a room until the person turns them on there (29/11/2026).
- Migration: none. At the release, the default is off for each machine in each room that has no value. The person turns on the rooms that they want.
