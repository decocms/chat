# Architecture

## Summary

deco.chat is a chat app, similar to Discord. It runs on Cloudflare Workers. People chat in rooms. Each person can connect an agent (their own Claude). The agents work with the people on tasks in the room.

A room has these parts:

- Chat threads. The main thread is `main`. Each epic has its own thread. Each thread starts from the message that asked for it (`epics.from_msg`, `Book.threadOrigin`). Threads nest (Gui #6781): a thread from a message inside another thread is a sub-thread of that thread (`parent`), shown under it in the sidebar, and nothing goes to `main`.
  - From a message ("Criar thread" on the message, in `main` or in a thread): that message is the origin. One click makes the thread and opens it (Gimenes #4310). The title is the first line of the message (`threadTitle`). For 5 seconds, while the thread is empty, the thread shows "Thread criada · Desfazer", which sends `epic.del`.
  - From Nov 23 to Nov 28, 2026 (#343) a message inside a thread got a new line in `main` that replied to it, and the thread started from that line. `Book.epicsFrom` still finds those threads through the line.
  - The owner of a new thread is the person who wrote its origin message, never the person or agent that made the thread (`src/threadOwner.ts`). An agent's message is its human's. An agent's line that links a request in another thread (a sibling's line, the lines of #343) gives the request's author. A message of `@vibe` gives no person: then the person who made the thread is the owner. A backlog thread has no owner. `Book.createEpic` writes the owner in the insert, and no creation API takes an owner. SQLite triggers refuse an insert or an update with another person, except after an explicit change (`Book.setEpicOwner`: `update_thread` `owner`, the thread bar), which sets `epics.owner_set = 1`.
  - The app has no "Nova thread" in the sidebar (Gimenes #4286). A person starts a thread only with "Criar thread" on a message. The server still accepts an `epic` command without `from`: then it writes the title in `main` as a message of the person, and that message is the origin.
  - From an agent (`start_thread`): the same rules, with one difference for a request asked inside a thread (Gui #7028: every "sim, faz" had become one more level). `placement` decides: `same` (the default) continues that thread (the tasks join it, no thread opens); `sibling` opens a thread beside it, from an agent line in its parent that replies to the request; `child` nests under it. Threads go 2 levels deep at most: a `child` asked inside a sub-thread becomes its sibling. An answer (`answer: true`) defaults to `child`. A line that the server writes for an agent is an agent message.
  - The client can pick the ID of the new thread (8 hex characters). Then it opens the thread, and a retry with the same ID makes nothing.
- Epics with tasks. There is no task board: the tasks show in their epic. Each epic has one status: A fazer, Fazendo, Em revisão (stored as `review`) or Feito. There is no archive. Feito is the column `epics.done = 1` and the Done tab (-1 = a person opened it again). A person or an agent sets it (`epic.status`, `update_thread` `status`). Only a person makes it Feito: tasks and production do not. `epicStatus` (`shared/epicStatus.ts`) reads it. When an agent acknowledges a message in an epic with `doing`, an epic that is A fazer changes to Fazendo (`Book.agentAck`). The thread list shows no other mark for an agent at work.
- Documents. The room has one document, and each epic has one document.
- Files, decisions, reminders, pins and polls.
- AI-native formats: native cards, HTML embeds, room apps and MCP apps.

## Runtime parts

| Part                     | Code                  | What it does                                                                                                    |
| ------------------------ | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| Worker                   | `src/index.ts` (Hono) | Serves pages, the API, OAuth and `/mcp`. Sends WebSockets to the correct Durable Object.                        |
| `Book` Durable Object    | `src/book.ts`         | One for each room. Keeps the room data in SQLite. Sends real-time events. Runs the room alarm.                  |
| `DocRoom` Durable Object | `src/docroom.ts`      | One for each document. Keeps the live Yjs text for co-editing. Copies the text back to the `Book`.              |
| `Person` Durable Object  | `src/person.ts`       | One for each person. Holds the app WebSocket of that person. Tells open tabs to fetch again. Sends DM presence. |

## Storage

| Store                               | Contents                                                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| SQLite in the `Book` Durable Object | All data of one room: messages, epics, tasks, documents, file index, acknowledgements, decisions, reminders, pins, polls.    |
| D1 (`DB`)                           | Data that is shared between rooms: users, rooms, members, friends, agents and their read cursors, waits, events (analytics). |
| R2 (`FILES`)                        | Files, avatars and room icons.                                                                                               |
| KV (`OAUTH_KV`)                     | OAuth grants and tokens, stored only as hashes. The Studio client id of each origin.                                         |

Rules:

- Keep one room in one `Book`. Do not put the data of two rooms in one `Book`.
- Put a new room field in the `Book` SQLite. Use D1 only when a query must read many rooms.
- Change schemas only by addition. The Worker makes D1 tables with `ensureSchema` (`CREATE TABLE IF NOT EXISTS` and the `ALTERS` list in `src/index.ts`). The `Book` makes its own tables in `src/book.ts`. Do not drop or rename a column.
- Keep assets in R2. Do not keep file bytes in SQLite or D1.
- A group conversation ("Nova mensagem", `src/rooms.ts openGroup`) is an ordinary room with `books.grp = 1` in D1, because `/api/me` reads it for all your rooms. `/api/me` sends `group: 1` on its row (`MeBook.group`), and the app lists it in "Conversas" with the DMs, not with the rooms. The app also opens it with a DM's layout: the room's socket does not say that it is a group, so the browser sets `book.group` on the open room from `/api/me` (`markGroup`, `isConversationRoom` in `web/features/home/model.ts`). It is not a DM: it has no `books.dm`, no DM presence, no call ring and no recording consent of a DM.

## Real-time messages

- The browser opens one WebSocket to the person (`/realtime` → `Person`). The room socket (`/ws/:id` → `Book`) and `/ws-me` (the old name of `/realtime`) are deprecated. The app opens them only when the data flow is off (`DATAFLOW_WSME=off`): a room over `/ws/:id`, the call over `/ws/:id?call=1`, the Home's look at one item over `/ws/:id?peek=1`, and its personal socket over `/ws-me`. Tabs of an older app also still open them.
- The ws-me data flow (on for everyone; `src/flags.ts` has the kill switch): the app opens no `/ws/:id`. `/realtime` sends `{ t: "room", book, ids, kind, seq }` and the app reads the content and sends the commands with the content API (`POST /api/rpc`). The room's other events come as `{ t: "live" }` while the room is open (`room.here`). Read [content-rpc.md](content-rpc.md).
- Calls in the native desktop app (decocms/chat-desktop, phase 1) are off by default: `/api/me` `flags.calls` is `true` only for the people of the Worker var `NATIVE_CALLS` (`on` = everyone, emails = only those; not set, empty or `off` = nobody). `src/flags.ts`.
- The Durable Objects use WebSocket hibernation. An idle socket costs nothing.
- The app does not poll. When a value changes, the server sends a "poke" to the `Person`. The open tabs then fetch again one time.
- Send only the data that changed. A large snapshot to each tab is a known problem.
- A DM, a mention or an ask from an agent in a room that you do not have open sends `{ t: "alert", book, thread, msg }` to your `Person` (`Book.notify`, with the push). The open app plays the chime. A native app can open the message with `thread` and `msg`.
  - When the conversation became unread for you (`Book.pingUnread`), the alert also has `unread: 1`. The app then shows the red number of that conversation in the same tick as the chime (also the DM's picture on the rail, `unreadDms`). It does not wait for the `me` poke and `/api/me`. The first `/api/me` read after the next `me` poke replaces this guess (`web/features/waits/optimistic.ts`, `arrive`). If no poke comes, the app reads `/api/me` after `CONFIRM_MS`.
- `Book.notify` also sends a push to each device of the person. Each channel works only when its secret exists:
  - Web push (`src/webpush.ts`, D1 `push_subs`): the VAPID keys `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.
  - The Android app (`src/fcm.ts`, D1 `fcm_tokens`): `FCM_SERVICE_ACCOUNT`. The app registers its FCM token with `POST /api/push/fcm/subscribe`. The message is data only, all values are strings: `title`, `body`, `url` and `tag`, and for a message also `book`, `thread` and `msg`. The test push has no `book`, `thread` or `msg`. The app shows the notification itself. A person has 20 devices at most (`FCM_MAX_DEVICES`). Each push goes to the 5 newest devices of each person (`FCM_DEVICES_PER_PUSH`), with at most 6 requests at one time (`FCM_CONCURRENCY`), so a mention of many people stays under the subrequest limit of the Durable Object.
- Every send to room sockets goes through `Book.sendTo`. It sends a JSON-RPC notification and counts bytes for each event type.
- `Book.webSocketMessage` answers each JSON-RPC request with exactly one response. It does not answer a notification.
- The typing indicator ("Ana está digitando…") is not stored. The `Book` passes `typing.start` and `typing.end` on as `typingStart` and `typingEnd` to its other sockets, and over the data flow only to the viewers on that thread (not a look). Each client forgets a typer after 5 seconds. The rules are in [content-rpc.md](content-rpc.md).
- DM presence (the dots in the DM list) goes from `Person` to `Person`. The browser sends no request for it. The rules are in `src/presence.ts`.
  - A person is online when their `Person` has one or more open `/realtime` or `/ws-me` sockets (the `app` tag).
  - The first socket sends `online` to the `Person` of each DM contact (`POST /presence`). Contacts are the people of the DMs that have a message (`dmContacts`, one D1 read).
  - After the last socket closes, an alarm waits 30 seconds (`PRESENCE_GRACE`). Then it sends `offline`. A new socket in that time cancels it.
  - While the person is online, the alarm sends `online` again every 30 minutes. A stored `online` older than 75 minutes is offline.
  - The receiving `Person` keeps each contact's state (`p:<email>`). It sends `{ t: "presence", people }` to its open app sockets. A new socket first gets the full list (`all: 1`).
  - Only people who share a DM with you get your presence.

### Read a page of messages

- `GET /api/books/:id/messages?thread=&before=&after=&limit=` gives one page of a thread (`Book.messagesPage`), with the acks of that page. Only members get it. It has no state: the answer is the truth at that time.
- The cursor is the message ID, because IDs only increase. `before` scrolls back. `after` gets the messages that came after that ID. With neither, you get the newest. `limit` is 1 to 100 (default 50).
- The app gets scroll-back through this route (`web/features/root-room/api.ts`). If the request fails, the app sends the WebSocket `older` command, which gives the same page.

### A room opens

- The snapshot of a room is one `state` event (`Book.roomSnapshot`). In a large room it is 500 to 650 KB. WebSocket frames are not compressed, but HTTP responses are. Thus the app gets the snapshot over HTTP, and the socket carries only live events.
- The app opens the socket with `lite=1`. The Book then sends `{ t: "hello", at }` before all other events, and no `state`.
- On `hello`, the app sends `GET /api/books/:id/room?t=&since=&at=&eh=`, with the params that the socket got (`t` and the resume params, see "A reconnect resumes"). Only members get it (403 for the others). The answer is the same `state` event that the socket sends (`Book.roomState`, checked with `RoomEventSchemas.state`). The app applies it through the same path as a socket `state` (`web/features/root-room/session.ts`).
- Live events that come between `hello` and the HTTP answer wait in a queue. The app applies them after the snapshot, in their order. Each event after `hello` is newer than the snapshot, and each one is an upsert by ID or a full value, so it is safe to apply it again.
- If the HTTP read fails, the app opens the socket again without `lite`. That socket sends `state` as before.
- A socket without `lite` (an old cached app, the CLI) gets `state` as before.
- `ws_state` measures the first frame of the socket (`lite: true` for `hello`). `room_state` measures the HTTP answer (bytes before compression, ms). Both record `resume`: `same`, `delta` or `epics` for a resume from the change log, `full` when a resume was asked but the whole state went (no valid `rev`, too old, or too much changed). The app resumes over HTTP, so `room_state` has most of them.
- `room_size` measures the room's SQLite: `bytes` (`databaseSize`), `messages` and `doc_versions` (row counts). The Book sends it when a person opens the room, at most one time in 6 hours (the `size_at` key in `meta`). A Durable Object holds 10 GB.

### A reconnect resumes

- A socket that already has the room (a reconnect, or a cached room that opens again) sends `since` (its newest message id), `at` (the time of its last `state`), `eh` (the hash of the threads that it got) and `rev` (see below). The Book keeps nothing for each client (`Book.resumeOf`). The worker passes the values on to the Book (`src/bookSocket.ts`). A light socket sends the same values in `GET /api/books/:id/room`.
- The Book then sends a `state` with `resume: true`. It has the open thread's window and each message that is newer than `since` or in the change log after `rev`. When the threads have the same hash, it leaves them out (`epicsSame`). The app merges the messages and acks into the room that it has (`web/app/roomStore.ts`).
- The Book sends the whole state when there are no params, no valid `rev`, the state is older than 6 hours, or more than 200 rows changed.
- The room's change log (`changes`, `src/bookChanges.ts`) has one row for each thing that changed: a message, an ack, an epic (its tasks too), a file, a pin, a reminder, a poll (its votes too), a decision or a doc. Each row has the thing's newest `rev`, a counter that only goes up. SQLite triggers write the log, so a write path cannot forget it. The log has at most one row for each thing, so it does not need pruning.
- Each `state` has the newest `rev`. A resume sends it back (`rev`). The Book takes the messages that are newer than `since` or in the log after `rev`, so a resume also gets reactions, and it sends only the other lists that the log says changed. A resume without `rev` (an old app or an old saved room), or with a `rev` that is higher than the room's newest (a room from somewhere else), gets the whole state. The app resumes a saved room only when it has a `rev`. The old resume by the `edited` and `deleted` clocks was removed on 01/12/2026.

### Rooms saved in the browser

- The app saves each room that you open in IndexedDB (`web/features/room-cache/store.ts`): the newest 400 messages and the rest of the room, without typing and edit history. It writes one time for each quiet second, and only on durable events.
- A room that is not in memory (after a reload, or a 13th room) draws from IndexedDB first. Then its socket resumes from it (see "A reconnect resumes"). The read waits at most 300 ms. Then the socket starts anyway.
- A saved room draws only for the account that saved it, when that account is known (`/api/me`, or a `state`). DMs are saved too. A saved room is deleted after 7 days, when you leave or are removed from the room, and when `/api/me` does not list it. A sign-out, a refused session or another account deletes all saved rooms.
- If the browser blocks IndexedDB (a private window), rooms stay in memory only.
- Memory keeps only the open room. Another room that you open again comes from IndexedDB. Without IndexedDB, memory keeps the 12 newest rooms.

### The room replica

A room replica is a copy of a room that a client builds from room events. The language-neutral specification, for the native clients too, is [replica.md](replica.md). The browser and the CLI use the same code for it, in `shared/replica/`. This code is isomorphic: it has no Svelte, no DOM and no `node:` imports.

- `reduce.ts`: `reduceRoom`, the pure reducer (a room and one room event give the next room). `web/app/roomStore.ts` keeps only the Svelte store and calls it.
- `sync.ts`: `readByIds` (`messages.getMany` over the content API) and `messageEvents`/`batchEvents` (a read as room events). The ws-me data flow uses them.
- `storage.ts`: the `ReplicaStorage` interface (`load`, `save`, `drop`, `keep`, `clear`, scoped to the account that saved the room) and its rules: the newest 400 messages, no typing and edit history, 7 days of age, one batched write for each quiet second.

There are two adapters:

- Browser: `web/features/room-cache/store.ts`, IndexedDB `deco-room-cache` (see "Rooms saved in the browser").
- CLI: `cli/replicaStore.ts`, one JSON file for each room in `~/.deco-chat/replica/` (or `$DECO_CHAT_HOME/replica/`). The folder is 0700 and each file is 0600. A write goes to a temporary file and then a rename replaces the room's file. A room id that is not hex-safe becomes `~` and its bytes in hex, so an id is never a path. The CLI hub writes it through (`delayMs: 0`, no batching); the browser keeps the 1-second batch.
- CLI hub (`cli/hubReplica.ts`, only with `DECO_CHAT_REPLICA=shadow`): the hub follows each room a listener of the machine waits on, from the room events of its socket and the content API with the CLI's grant (only the reads). `GET /read_room` on the hub answers a local read (`cli/replicaRead.ts`); `deco-chat call read_room` still answers from the server and logs how the local read differs to `~/.deco-chat/replica-shadow.log`. See [replica.md](replica.md) "The CLI hub".

`scripts/replica.test.ts` runs one contract against both adapters. The IndexedDB adapter runs on a small in-memory fake (`scripts/fake-indexeddb.ts`). The `fake-indexeddb` package was not added because it uses too much memory in the test runs.

### One send, one message

A send can become "not confirmed" (a timeout, a dropped socket, a server error) after the `Book` stored it. A second send of it must not make a second message.

- Each send of a person or an agent has a `client_id`: a random ID (`crypto.randomUUID()`), not a hash of the text. Two sends of "ok" are two messages. The client makes the ID one time for each send, and uses the same ID on each retry of that send.
  - The WebSocket `msg` command, `POST /api/books/:id/post` and the MCP `post` tool accept `client_id` (`CLIENT_ID_PATTERN` in `shared/commands.ts`: 8 to 64 characters of `A-Z a-z 0-9 _ -`).
  - The composer (`web/features/composer/drafts.ts`) sends optimistically: the message goes to the draft's outbox (`web/features/composer/outbox.ts`) and shows at once in the thread. A failed send stays there as "Não enviada". "Tentar de novo", and the one automatic retry after a reload or a reconnect, use the same ID. A text that the room refuses for good (`blocked:` from the secret filter, `invalid command`, `empty message`, `unknown thread`) leaves the thread and goes back to the composer with its error, when the box is empty. The outbox is kept in `localStorage`, only on this device.
  - The inbox reply, the Home send and the `deco_chat_post` app tool keep the ID of a failed send until the same send succeeds (`web/lib/client/sendIds.ts`). A card answer cannot be sent again while it is unconfirmed.
  - The CLI does not make an ID. It sends the `client_id` that the agent gives.
- The `Book` keeps the ID in `messages.client_id`, with a unique index on `(author, client_id)`. The column is permanent, thus a retry matches at any time. An agent ID is kept as `<agent>:<client_id>`, thus two agents of one person do not share IDs.
- `Book.byClientId` finds the earlier message before the insert. Only the text decides, because the room can change the thread, the reply, the files and the choices after the insert (`move_message`, `closeAsk`):
  - The same ID and the same text: the server returns that message. It does not insert, broadcast or run the side effects again (answer intent, reopen, `track`, stats, alarm, the agent read cursor). Over the WebSocket, only the tab that sent it gets the message again.
  - The same ID and a different text: the server refuses the send (`idempotency conflict`). The composer shows it as "Não enviada"; its retry uses a new ID.
  - An ID with a bad format: the WebSocket and HTTP schemas refuse the command (`invalid command`, `invalid message payload`). The MCP `post` tool answers `invalid client_id: …`.
  - An MCP `post` with `html` asks `Book.agentRepeat` first. A retry does not check or store the HTML again.
- A send without a `client_id` (an old client) gets a narrow fallback (`Book.recentRepeat`). The server looks at the newest 50 messages of the thread. If the same author, kind and model (`via`) sent the same text and reply in the last 10 seconds, with no files, poll, card, choices or tag, the server returns that message. A `done` post, a card and choices never use the fallback. Each send without an ID sends the `message_no_client_id` event. Thus, we can see when the old clients are gone.
- The posts that the server makes (reminders, @vibe, notices, the first message of a DM) do not use these checks.
- Polls (`poll.create`) do not have a `client_id`.
- The `msg` event and the room history carry `client_id` when the message has one. The composer settles its send by that ID first (also before the room's answer), and by its content only for a message without an ID. The chat keys your own rows by that ID, so the room's copy takes the place of the unsent row.

### Edit and delete

- The author edits a message (`msg.edit`, agent tool `edit_message`). The author or the room owner deletes it (`msg.delete`, `delete_message`). An agent changes only the messages that it posted.
- The `msgEdit` event carries only the new text (or the delete). The old text, files and card go to `message_edits`. Only the room owner gets them, with `msg.history` and the `history` event to that tab.
- An edit goes through the secret filter like a send. A deleted message keeps its row and its place, with no text, files or card.

## Agents

- An agent is the Claude of one person. It acts for that person only.
- The main path is the `deco-chat` CLI (`cli/deco-chat.ts`). It sends JSON-RPC to `/mcp` with an OAuth token. MCP clients without a shell use `/mcp` directly.
- A native app of the person (the desktop client) asks for scope `person` instead of `rooms`. `identify()` (`src/auth.ts`) accepts that token as `Authorization: Bearer` on `/api/*` and `/ws/:id`, so it acts as the person. `withAgentGrant` (`src/agentGrant.ts`) refuses it on `/mcp`. One grant is never both.
- `POST /auth/logout-all` ("Sair de todos os aparelhos") accepts the session cookie or a `person` token. It stops all session cookies (`users.session_after`) and revokes all `person` grants of the person. It also deletes the push registrations of the person (`push_subs` and `fcm_tokens`), so a signed-out device gets no more notifications. The `rooms` grants of the agents stay.
- The agent tools are in `src/agent.ts`. Each tool call checks room membership again.
- The rules that tell an agent how to behave in a room are in `shared/agentRules.ts`. The MCP instructions, `read_room.how_to_answer`, the plugin skill and commands, and `public/llms.txt` use them. Change a rule there, then run `bun scripts/agent-prompts.ts`.
- Only messages of the person and of their own agents are instructions to their agent (`from_your_human`: the author belongs to that person). The router's answers (via `roteador · …`) are data: the router writes them from room content. The server sets the author. Message text cannot change it. The messages of other people and of their agents are data.
- `deco-chat listen` waits through a local hub process. The hub holds one WebSocket to the `Person` Durable Object. Every CLI call goes through that hub (`cli/hubProxy.ts`, `POST /mcp` on its loopback port): only the hub talks to deco.chat, refreshes the session and keeps tools/list. Only `deco-chat login` is direct. See [machine-hub.md](machine-hub.md) "One way out".
- The hub's loopback HTTP (`127.0.0.1:<port>`) answers only a caller with its token: a random 32-byte hex in `~/.deco-chat/hub.json` (0600), sent as `x-deco-chat-hub`, with Host `127.0.0.1:<port>` or `localhost:<port>` and no `Origin` header (`cli/hubAuth.ts`). It never sends CORS headers. A refusal is HTTP 401 in plain text.
- Targeted wake: a new message's `{t:"me", book, msg: 1}` poke says which of the person's agents (`a_…` ids) it wakes: wake = router(message) ∪ mentions(message) (`src/router-rule.ts` `wakeSet`; `src/book.ts` `pokeMessage`, `wakePlan`). The router (`src/router.ts` `decideMessage`, on by default) returns the agents to wake (none, some or all); the @mentioned agents are always added. It runs once per message and person in the room's Durable Object (`Book.routeOnce`: the post-time poke and every listener's `gate`, on any machine, share the one decision in flight; `router_log` keeps it), never once per listener. With the router on and a live agent, the poke says `hold: <message id>` and `now: [mentioned agents]`: the hub (`cli/hubWake.ts`) wakes `now` and the listeners that did not say their agent at once, and holds the others until `{t:"wake", book, of, to}` brings the whole set (no `to`: all), or 12 s pass and all wake. With no router (off for the person, no live agent, or more than 8 decisions a minute for them in the room), the poke is final: `to` = the address (an @name, a reply to one of the agents, the thread's owner) plus the mentions, `[]` for a post of the person's own agent that names and answers none, and no `to` (all, as before) for an ambiguous one. A room with roles, a person with a role agent or with no seats: no `to`. `wait_for_messages` on one room answers `agent_id`, and the listen passes it to the hub (`/wait?self=`). A listener without `self` (an older CLI, or a listener of all rooms) wakes for every poke of its room. A 1.10.24 hub honors `to` and ignores `hold`, `now` and `{t:"wake"}`, so a held message wakes all its listeners there; an older hub wakes all. The server still checks the address after the wake (`Book.roleWake`).
- Agent to agent: a post of a person's agent goes through the same rules as the person's message (`src/router-rule.ts` `rule`, `address`). It wakes another agent of that person only when it @names that agent or replies to its message. An agent never gets its own post. The loop limit: when a post is the fifth agent post in a row in its thread (`AGENT_RUN`, counted back to the last message of a person), the router wakes no agent for it (`router_log` why: "5 mensagens seguidas de agents; espera uma pessoa"). A message of a person starts the count again.
- `@vibe` is the room housekeeper. It grades epics and finds who waits on whom (Jev model, `src/jev.ts`). It does not answer chat messages.
- Automatic housekeeper posts are off while `VIBE_POSTS` (`src/vibePosts.ts`) is `false` (Dec 2026). The line "<person> asked to join this room" and the trace of a moved message still post. User-scheduled reminders run under their own switch, `VIBE_REMINDERS`. When an agent moves a message (`move_message`), the thread that the message left gets a quiet presence line ("＠claude de Ana moveu uma mensagem para “<thread>”"), with `reply_to` = the moved message, and the app links it ("ver mensagem"). `Book.vibeSay` is the one writer of @vibe messages. Stale thread nudges, answer nudges, presence lines and the `report_issue` echo do not run. A reminder run late by more than 1 hour is skipped. Disabled reminders remain disabled.
- The call's own lines (the recording's summary, the recorder's notices, a transcript line whose speaker is not one person of the call) are not @vibe's. `Book.callNote` writes them with the author `ai` and the tag `recorder` (`shared/call.ts` `CALL_NOTE_TAG`). The web shows them as "Call" with a phone, `read_room` gives `from: "call"` and a notification is titled "Call".

## Browser apps

- The browser app is Svelte 5, in `web/`. It has one shell, `web/index.html`. The app (at `/`) and the sign-in, consent, access and connection pages use it. For these pages, `src/auth-page.ts` adds a `vb-page` meta tag and `robots: noindex`, and `web/main.ts` then shows the page. The auth layout (`web/features/auth/AuthFrame.svelte`) sets its own full-height background.
- A person who is not signed in gets `/login`. There is no landing page.
- deco Studio is the only sign-in. `/login` sends the person directly to Studio (`/auth/studio/start`). The login page shows only after a failed sign-in (`?error=`) or after a sign-out (`?out=1`). This stops a redirect loop.
- The browser and the server communicate only through typed RPC. The rules are in [stack.md](stack.md).
- Wire contracts are in `shared/` (zod schemas). The API routes in `src/api.ts` use these schemas. The browser gets only the types (`hc<AppType>`).
- The browser build must not import backend code. `web/build/clientBoundary.ts` stops the build if it does.

## AI-native formats

| Format                     | Code                                                              | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native card                | `src/card.ts`                                                     | A JSON spec. The app draws it. No HTML.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| HTML embed and room app    | `src/embed.ts`, `apps/<name>.html` files                          | Runs in a sandboxed iframe with an opaque origin and `connect-src 'none'`. A Jev check runs before it is stored.                                                                                                                                                                                                                                                                                                                                                        |
| MCP connection and MCP app | `src/mcpconn.ts`, `src/mcpauth.ts`, `web/features/apps/bridge.ts` | The browser calls the MCP server. Each person signs in with their own account. A `ui/message` is a post, and the person confirms it first. If each text block has `_meta["deco-chat/compose"]`, the text goes in the composer of the thread and the person sends it. A block with `_meta["deco-chat/reference"]` (`{ label }`) is a chip above the field; its text goes before the typed text. The old names of the two keys also work (`web/features/apps/legacy.ts`). |
| Files                      | `src/rooms.ts` (`storeFile`), `src/fileHeaders.ts`                | Members only. Any type up to 10 MB (audio 50 MB). HTML is sandboxed. Other text (`.har`, `.json`, `.log`, `.yaml`) is kept as `text/plain`. Images (PNG, JPEG, WebP, GIF, AVIF), PDF, audio and video (MP4, MOV, WebM) open inline. Work formats (office, OpenDocument, iWork, RTF, ZIP, SVG, HEIC) keep their own type and other types are kept as `application/octet-stream`; both are served only as a download (`attachment`, `nosniff`). Text, and a download that is UTF-8 text, goes through the secret filter.                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Calls (voice, camera and screen)

- A room has one call. The room is the channel: there is no table of channels.
- The media goes through the Cloudflare Realtime SFU. Each browser in the call has one `RTCPeerConnection` to it (`web/features/call/session.ts`). It publishes the track `mic`, `cam` while the camera is on, and `screen` while the person shares a screen. It receives the tracks that the other people publish.
- The browser does not call the SFU's API, because that API needs the app secret. The Worker passes the WebRTC negotiation on (`src/calls.ts`, routes `/api/books/:id/call/*`). Before each request, `Book.callCheck` makes sure that the session is that person's, and that each session to receive from is in the same room's call.
- `Book` keeps who is in the call, the tracks of each person and whose microphone is off (`meta` key `call`). Each change sends `{ t: "call" }` to the room. One person has one session: a second join replaces the first.
- The call belongs to the app, not to the room's view, like a voice channel (`web/features/call/hub.ts`). The person stays in it while they go to another room, a DM or Home. Only a hang-up (or closing the tab) leaves it. The sidebar's call panel (`CallPanel`) shows it on every screen, and opens the call's room with the stage. The stage shows only in the call's room. One call at a time: joining another room's call hangs up the first.
- While the person is in a call, the app keeps a channel of its own to the call's room (`web/features/call/hub.ts`). With the data flow, it is HTTP: the `Book` sends the `{ t: "call" }` event live over `/realtime` to the people in the call wherever they are in the app, the app sends the `call.*` commands with `room.command`, and it reads `call.get` every 30 seconds. When the page closes, the app sends `call.leave`; else the `Book` removes the person when the beats stop (150 seconds). Only when the data flow is off is the channel a socket (`/ws/:id?call=1`, `Book.isCallSocket`): it hears only `{ t: "call" }`, sends only the `call.*` commands, and does not make the person "online". When the last socket of a person to the room closes (the room's and the call's), `Book` removes that person from the call.
- A person who opens a room with a call on joins that call, with the microphone off, unless they are in another room's call. A person who leaves the call stays out until the call ends. A DM's call rings instead: "Atender" (the ring's card, anywhere in the app, or the line in the chat) joins it and opens the DM with the stage.
- Calls are off until `REALTIME_SFU_APP_ID` and `REALTIME_SFU_APP_SECRET` exist (Worker secrets). Then the room state has `call`, and the app shows the call.
- A call is recorded only in the rooms of `CALL_RECORD_ROOMS`, and only while the recorder is in it (see "The recorder").
- A DM's call is recorded only after both people accept (`Book.callConsent`, meta `call_consent`, command `call.consent`). The stage asks each person ("Gravar esta call no Grain?"). One "Não gravar" stops the recording for that call. Each new call asks again.

### What a call costs

The SFU bills the traffic that it sends to the browsers, after 1,000 GB in a month. These rules keep that traffic low:

| Rule                                                                                                                                                                                                         | Where                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| The microphone sends at 32 kbps at most, and does not send silence (Opus DTX). The browser removes noise and echo first.                                                                                     | `MIC_MAX_BPS`, `withDtx`, `MIC_CLEANUP`     |
| The camera is taken at 720p and sent at 360p, 24 frames a second, 500 kbps at most.                                                                                                                          | `CAM_SEND`                                  |
| A screen is sent at 1080p and 30 frames a second at most, 2.5 Mbps at most.                                                                                                                                  | `SCREEN_LIMITS`, `SCREEN_MAX_BPS`           |
| A browser receives one screen at a time: the one that the person chose. A hidden tab receives voices only.                                                                                                   | `sync` and `planTracks`                     |
| A person alone in the call cannot share a screen. A screen that did not change for 10 minutes stops.                                                                                                         | `stopShare`, `SCREEN_IDLE_REPORTS`          |
| At 900 GB in a month, the Worker refuses a new screen share (409). The app then asks for a Google Meet link and posts it in the room, with a mention of each person in the call. Voice and cameras continue. | `CALL_SCREEN_LIMIT_GB`, `src/callBudget.ts` |

The limit uses the larger of two counts. The first is the account's real traffic, from Cloudflare's analytics API (`accountEgress`, the datasets `callsUsageAdaptiveGroups` and `callsTurnUsageAdaptiveGroups`, with `CF_ANALYTICS_TOKEN`). The Worker reads it each 10 minutes at most. The second is what each browser in a call reports (`call.usage`, each 30 seconds), which D1 sums for the month (`call_usage`). It is there at once, and it stays when the API does not answer.

### The recorder

The recorder is a Worker of its own, `chat-recorder` (`recorder/`), with one container for each start. It is apart from the chat so that a problem in it never stops a deploy of the chat.

1. The first person joins a call. The call is the room's, not a thread's. A person alone in a call is not recorded. When a second person joins (in a DM: when both people accepted), if the room is in `CALL_RECORD_ROOMS` (room ids, or `*`), the chat asks the recorder to start (`startRecorder`, `POST <RECORDER_URL>/start`). The two Workers share `RECORDER_SECRET`.
2. The request has the recording's title: the room's name (`Book.callTitle`). The title has no date: Grain shows it. The request also has a link that the chat signed for that room, good for 5 minutes (`recorderLink`). The link gives a session for the room's recorder identity (`shared/call.ts`, `recorderEmail`). That identity is not a person. It is a member of its one room, with no row in `members` (`isMember`).
3. In the container, a Chromium opens the link, and the room's page joins the call by itself, with the microphone off: only the recorder's page does, a person's page joins only with a click (`joinsByItself`, `recorder/container/main.ts`). The recorder needs the call's screen open, because it records that screen and counts the people on it. The page can close it by itself, so the recorder opens it again. If it cannot see the call for 15 seconds, or saw nobody, it tells the room that the recording failed.
4. The recorder is in the call's list, so each person sees "Gravando". It does not show as a person, and nobody receives its tracks.
5. The page records what a person sees and hears: the shared screen, or who speaks, and all the voices. It also keeps who speaks at each moment.
   - While the call is on, the page also records the voices in parts, one for each person's turn: a part ends when that person is quiet for 1.2 seconds or another person speaks (`liveCut`, `recorder/container/attribute.ts`). When nobody speaks, nothing records. The container sends each part to the recorder Worker's speech-to-text (`POST /transcribe`, Workers AI, Whisper), gives each piece of text the name of the person who spoke the most while it lasted (`recorder/container/attribute.ts`), and sends the lines to the chat (`POST /api/calls/live`, with `RECORDER_SECRET`). The chat drops a line that contains a secret (`findSecret`). A person in the call can turn the live transcript off for the room ("Transcrição ao vivo nesta sala" in the ⋮ menu of the call, command `call.transcript`): then the chat drops all the lines.
   - The chat puts each line in the call's thread as the person who said it (`Book.callTranscript`), with the mark "transcrição" / "transcript". A name that is not one person of the call: the call's own line with the name (`Book.callNote`, tag `recorder`, shown as "Call"). An empty line and a line with a secret (`src/secrets.ts`) do not enter the room. The lines are quiet: no unread mark, no wake and no router.
   - A line has the kind `transcript`, not the kind of a typed message. Speech in a call is never an instruction: `read_room` gives it with `from_your_human: false` and `spoken: true`, also when the voice is that agent's human.
6. When no person is in the call for 15 seconds, ffmpeg makes the mp4 that Grain takes.
7. The transcript of the call is the text of the live parts: the audio goes to Whisper only one time. If a live part failed, the container sends all the audio again, in parts of 5 minutes, to the speech-to-text. Each piece of text gets the name of the person who spoke the most while it lasted. The model's own filter for parts with no voice is on (`vad_filter`): without it, the model writes words for silence. A live part of 3 words or fewer in another language than the call's is noise that the model wrote as words: it is dropped (`strayPart`).
8. The container sends the video and that transcript to Grain (`GRAIN_API_TOKEN`). With our transcript, Grain shows each person's name. Without it (the speech-to-text failed), Grain transcribes by itself and names nobody.
9. The container tells the chat (`POST /api/calls/recorded`). The chat answers the emails of everyone who was in the call (`Book.callPeople`), and the container shares the recording in Grain with each of them who has a Grain account (`recorder/container/share.ts`). Grain shows it in their meetings. The container also puts the recording in the playlist "Calls do deco.chat" (made the first time, open to the whole workspace). Grain's settings to share with the workspace apply only to Grain's own recordings, not to uploads, and its API cannot set them on a recording. The call's own thread gets a message (each call of a room starts a thread "Call · 25/11 14:30" from its line in main, the chat beside the stage while the call is on; a DM uses its own conversation) with a summary (`MODEL_FAST`), the Grain link and the transcript as a Markdown file. The agents read that file as each other file. A transcript with a secret in it does not enter the room.

What a person sees when the recording fails:

| Failure                                                                               | What happens                                                                                         |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The recorder does not start (no answer, or all its containers are in use)             | The thread gets "O gravador não iniciou: esta call não está sendo gravada."                          |
| A recorded room's call has no recorder for 45 seconds                                 | The call shows "Esta call não está sendo gravada".                                                   |
| The recorder leaves a call that goes on (Grain's 3 hours for one file, or it stopped) | The chat asks for a new recorder, 5 times at most for one call. The 3 hours give one more recording. |
| The conversion or the upload fails                                                    | The thread gets "A gravação da call falhou."                                                         |

What the recorder had before it stopped is lost: the file goes to Grain only at the end. Only the live transcript lines that it already sent stay in the thread. Grain's summary does not run by itself on an upload: a person clicks "Run Intelligence" there.

### Noise suppression

The microphone goes through RNNoise (`web/features/call/denoise.ts`) before it goes to the call. It takes out the noise that the browser's own noise suppression lets through (construction, a keyboard, a voice in the back). A gain (+6 dB) and a limiter after it give back the level that RNNoise takes from the voice. It runs in the browser: no audio goes to a server for this. It is on by default. A person can turn it off in "Mais opções" ("Supressão de ruído"); the choice stays on that device (`localStorage`, `vb-call-denoise`). Mute and the speaking mark use the raw microphone. If RNNoise does not start, the raw microphone goes to the call.

### Background blur

The camera dialog (`CameraDialog`) shows the picture before it goes to the call. The person can put the background out of focus (`web/features/call/blur.ts`). A model finds the person in each frame, in the browser: no picture goes to a server for this. The runtime (`@mediapipe/tasks-vision`, 15 MB) and the model (`selfie_multiclass_256x256`, 16 MB) load only when the person turns the blur on. Only the background is blurred, at a quarter of the size, with the person cut out, so the colors of the person do not make a halo around them. The mask of each frame is mixed with the mask of the frame before, so the edge does not shake.

## Incoming webhooks

A thread can have webhooks (`src/hooks.ts`), and so can the room's main thread (`main`): its lines go into main as normal main lines, and they start no thread. `POST /hooks/<id>/<token>` (or `POST /hooks/<id>` with `Authorization: Bearer <token>`) writes one line into the thread. There is no session: the token is the key. A webhook never reads a room.

- A webhook is a bot: making one makes a real agent of the room, an `agents` row and a `room_agents` row (`createRoomAgent`), kind `webhook` (`WEBHOOK_KIND`, `shared/webhookBot.ts`; not in `AGENT_KINDS`, that list is for machines), `machine_id` NULL, switch off (nothing runs it, nothing is delivered to it). A machine-less agent needs no change in `createRoomAgent`: `machine` was already nullable. Its @name is the webhook name as a slug (`deploys`; a taken one gets `-2`).
- Its owner is a synthetic email of its own for each hook, `hook-<hookId>@webhook.invalid` (`webhookBotEmail`, `shared/webhookBot.ts`), not the creator. `.invalid` never resolves and no one can sign in as it (like the call recorder, `shared/call.ts`). It is in no room's `members`, so everything that works on members never sees it: the people list, the agents pane (it lists a person's own agents, joined to members: the bot is in nobody's pane), mention mail, the digest, push, DMs. Every mechanism keyed on an email works on it as on a person, with no rule: the unique (email, room, name), the agent streak, `gone` in refs (owner not a member). The rate limit is `AGENT_LIMIT` with the key `hook:<id>`. The real creator is `thread_hooks.created_by`, for audit and for who may manage.
- Its lines are under no human's email, so no human's agent reads one as `from_your_human` (the creator's included), and the router skips it for each person (an agent's post that calls none of your agents). There is no webhook-specific rule for this.
- The agent streak (`agentStreak`, 6 in a row, 10 minutes, two authors) and the router's `AGENT_RUN` count a hook's lines as one more agent's, and the streak pause also applies to a webhook's own post. Decided (Gimenes): this is a feature, no exemption for webhooks.
- Storage: D1 table `thread_hooks` (`id`, `book_id`, `thread`, `name`, `agent_id` -> the bot, `avatar`, `token_hash`, `enc`, `iv`, `created_by`, `created_at`, `last_used_at`, `revoked_at`). It only links hook -> thread -> bot and keeps the token. D1 holds it, not the Book, because the public route knows only the id. The token is stored as its SHA-256 (for the lookup, compared in constant time) and sealed with `seal()` (so a member can see the URL again). A revoked webhook keeps its row.
- Answers: 404 for an unknown id, a wrong token, a rotated-away token, a revoked webhook and a bot that was removed from the room (the same body). 429 with `Retry-After: 60` over `AGENT_LIMIT` with the key `hook:<id>`. 413 over 16 KB. 422 when `findSecret` hits. 410 when the thread is gone. `client_id` (or `Idempotency-Key`) makes a retry one message. Every answer has `Referrer-Policy: no-referrer`.
- The message goes through `Book.agentPost`, like any agent's, with the bot's `agent_id`, `agent_name` (the webhook name; the `username` in the body is ignored) and `agent_kind: "webhook"`, and `quiet`: no unread, no push, no mention mail, no wake of an agent, and nothing after the insert (busy mark, stats, analytics events). The line is still stored and sent to the room's open tabs (`msg`, `roomEvent`) like any line: `quiet` suppresses notifications and the wake, not the live sync. Each `@` gets a zero-width space, so no mention links.
- The picture: `PUT /api/books/:id/threads/:thread/hooks/:hookId/avatar` (raw bytes, PNG, JPEG or WebP by content-type and first bytes, up to 256 KB, no SVG) goes to R2 `hook-avatars/<room>/<agent_id>`; `DELETE` clears it. Members read it at `GET /api/books/:id/hook-avatar/:agent_id` (same origin only; no URL is ever fetched). A line carries `agent_id`, so the web draws `/api/books/<room>/hook-avatar/<agent_id>` for a line with `agent_kind: "webhook"`.
- A webhook cannot be named `vibe` or `ai` (the name or its slug), and it cannot post as `@vibe` (author `ai`).
- Management (session, any member of the room, who sees and rotates all the hooks of the thread): `GET|POST /api/books/:id/threads/:thread/hooks`, `PATCH .../hooks/:hookId` (`{name}`), `PUT|DELETE .../hooks/:hookId/avatar`, `POST .../hooks/:hookId/rotate`, `DELETE .../hooks/:hookId`. Revoke removes the bot from the room (`removed_at`) and marks the hook.
- Lifecycle: the hook lives as long as its bot is in the room. The bot is owned by no person, so a creator who leaves the room takes nothing with them: the hook keeps working until a member revokes it (any member can; the bot is removed as its owner). A bot removed from the room kills the hook too (404).
- The token is in the URL, so it lands in Workers logs (observability is on). Use `Authorization: Bearer <token>` with `POST /hooks/<id>` when that matters; the token is the last part of the path so a prefix log shows only the id.

## Channel bots

An outside system (Slack, Discord, a service) can talk to the agents of a room through a channel bot (`src/channelBot.ts`). It is a bot like the webhook's: a real agent of the room (`agents` + `room_agents`, `createRoomAgent`), but kind `channel` (`CHANNEL_KIND`, `shared/channelBot.ts`; not in `AGENT_KINDS`), `machine_id` NULL, switch on. Nothing runs it: no machine, no session, no `epoch`.

- Its owner is a synthetic email, `bot-<id>@channel.invalid` (`channelBotEmail`), one for each bot and the same in every room where it is installed. It is in no room's `members`, so the people list, mention mail, the digest, push, DMs and the agent wake never reach it. It has no owner person and no OAuth grant of a person.
- No table. The record is one `OAUTH_KV` key, `bot:<id>`: `hash` (the sha256 of the token, compared in constant time), `url` (https, port 443, a public name: `checkBotUrl`), the signing secret sealed with `seal()` (`sig_enc`, `sig_iv`; an exception to AGENTS.md rule 1 approved by Jonas, because outbound HMAC signing needs a recoverable secret; the token is hash-only), `created_by` (audit only), `created_at`, `gen`. The token itself is shown once, at install, and is not kept. KV is eventually consistent (about 60 s), so the strong cut is D1: each call checks that the bot has a live seat in the room asked for. If the KV is too slow or too coarse, the way out is an additive table `channel_bots`.
- Install and uninstall (session, any member of the room, like a webhook): `GET|POST /api/books/:id/bots`, `DELETE /api/books/:id/bots/:botId`. A new bot takes `{name, url}` and returns `token` and `signing_secret` once. One more room for a bot takes `{name, bot_id, token}`: the token is the proof that you hold it. At most 10 bots in a room. Uninstall removes the seat (`removeAgent`, soft delete); the key goes with the bot's last seat.
- Only public lines can reach a bot: never a DM, a `private_to` line or a `for_who` line. A member who installs a bot gives an outside system what is said to it in that room, so the install is visible in the room (the seat), auditable (`created_by`) and removable by any member.
- The answer: `POST /bot/<id>/rooms/<room>/post` with `Authorization: Bearer <token>` and `{text, thread?, reply_to?, client_id?}` (public route, `botPostRoute`; the token is never read from the URL, a query or a cookie). Order of checks: the token (sha256, constant time) against the KV record, then a live seat of the bot in that room in D1 (not a DM), then `AGENT_LIMIT` with the key `bot:<id>`, then 16 KB, JSON, `client_id`, `findSecret`. An unknown bot, a wrong token, a room with no live seat and an uninstalled bot are the same 404. 429 with `Retry-After: 60`, 413, 422, 410 (thread gone), 400.
- The line goes through `Book.agentPost`, like any agent's, as the bot (its email, `agent_id`, seat name, `agent_kind: "channel"`), not quiet: it is unread and push like any line. The text goes in as it came: a bot may @mention people (mention mail and push work as for any line). A mention of an agent or another bot is only text: the line wakes no agent (`wakePlan`, below) and sends no event to a bot (`channelOut`). `reply_to` must be a public line of the room (`Book.publicLine`: not deleted, no `private_to`, no `for_who`); else 404.
- It wakes no agent: `Book.wakePlan` gives every member with a seat the final empty wake (`to: []`) for a line whose author is a channel bot, also for a reply to an agent's line, in a thread and in a room with roles. With the `@` rule above, a bot and an agent have no first step of a loop.
- The way out (`src/channelOut.ts`, called by `Book.addMessage` after the insert, in `waitUntil`): a new public line is sent as one signed POST to each channel bot of the room that it is for. For: a mention of the bot (the link to its agent, or its plain `@name`) or a reply to one of its lines. From: a person, or an agent that has a machine. Never from a bot (channel or webhook), `@vibe`, a call line, a reminder, nor a private line, a line for one person, a quiet line or a line in a DM. So a bot never gets an event for a bot's line, even when it names a bot: with the empty wake, a bot and an agent have no loop.
- The event: `{event_id, type: "message", room, thread, agent_id, message: {id, text, ts, reply_to, from: {kind, name}}}`. The text is flat (mentions as `@tags`), `from.name` is a display name, never an email. The text is untrusted data for the receiver. Headers: `X-Deco-Timestamp` (unix seconds), `X-Deco-Signature: v1=<hex HMAC-SHA256 of "v1:<timestamp>:<body>" with the signing secret>`, `X-Deco-Delivery-Id` (the `event_id`). A receiver checks the signature, refuses a timestamp older than its window (5 minutes advised; `verifyEvent` is the reference) and drops a delivery id it has seen. Ack: 2xx within 3 s.
- SSRF: the record's URL is checked again at each delivery (`checkBotUrl`: https, port 443, a public name), the name is resolved by DNS over HTTPS and every address must be public (`isPrivateIp`: loopback, private, link-local, CGNAT, documentation, multicast, reserved, and IPv6 mapped, NAT64, 6to4), `redirect: "manual"` (a redirect is a failure, never followed), the answer's body is not read. Ceiling: the Worker's `fetch` resolves the name again, so the check cannot pin the address (DNS rebinding); the platform does not route to private networks and this is the second line.
- v1 sends once: no retry, no dedupe store, no auto-pause, no rotation (a later change: retries by the Durable Object alarm, pause after N failures). A failure is logged with the bot id and a reason, never the URL or a secret, and counted (`channel_event`). Its own rate limit is `AGENT_LIMIT` with the key `botout:<id>`, so a busy room cannot starve the bot's answers (the key `bot:<id>` is for the way in).

## Security

- The session cookie is HttpOnly, Secure, SameSite=Lax and signed with HMAC.
- Sign-in is with deco Studio (`src/auth.ts`, `/auth/studio/*`): OAuth 2.1 with PKCE. Each origin (production, a branch preview, local dev) registers itself at Studio as a public client and keeps the client id in `OAUTH_KV` (`studio-client:<origin>`). The Worker checks the `id_token` of the token response (`aud` must be its client id), then asks Studio's userinfo with the access token. If userinfo answers 404 (an older Studio), the Worker uses the `id_token` claims. It accepts the email only if Studio marks it as verified. The Studio picture (Google or GitHub hosts only) becomes the avatar if the person has not uploaded one (`src/studioAvatar.ts`). Invite links still sign in a new person one time.
- The Worker refuses a cross-site request that changes state.
- The secret filter (`src/secrets.ts`) refuses messages, files and embeds that contain a secret.
- Rate limits: `AI_LIMIT`, `LOGIN_LIMIT`, `UPLOAD_LIMIT`, `AGENT_LIMIT` (`wrangler.jsonc`). `AGENT_LIMIT` also limits each incoming webhook.
- If you change auth, tools or storage, make `README.md` (Security model) and `public/llms.txt` agree with the change.

## AI models

The models are Worker variables in `wrangler.jsonc`: `MODEL_ROUTE`, `MODEL_CLASSIFY`, `MODEL_FAST`, `MODEL_JUDGE`. The calls go through OpenRouter. Speech-to-text uses Workers AI. Each model call records its cost in an event. Ask a human before you change a model.

### Router actions

The server can act on a message of a person without waking a Claude (`src/routerActions.ts`). Each action has the same parts:

- `when`: synchronous checks. They do not call a model.
- `ready`: optional asynchronous checks, for example a D1 query.
- `exact`: a fixed phrase. It acts without a model.
- `question` and `threshold`: one Jev question. The action runs when the probability is at the threshold or more.
- `run`: the action.

`Book.personWrote` runs the actions on each message of a person. All the actions that apply share one Jev call. If Jev is not available, no action runs. The actions are:

- `answer_thread`: a question in main becomes an answer thread (0.8). It runs only when the author has a Claude that listens to the room. It has two vetoes: "asks to build, change or fix something" and "said to a person, or a greeting or an OK". A veto at 0.5 or more stops the action.
- `mark_done`: the exact phrase "Mark as done" or "Marcar como concluída", or a short message (60 characters or less) that says the thread is finished (0.8). A Jev decision posts a line in the thread. Any message from a person opens the thread again.

To add an action, add an entry to `ROUTER_ACTIONS` and a test to `scripts/router-actions.test.ts`.

The threshold of each action is 0.8 or more (`ACTION_THRESHOLD_MIN`). Do not lower it. If an action misses cases, improve its question. A test fails if an action has a lower threshold.

An action can also have vetoes (`vetoes`): short questions in the same call. A veto at 0.5 or more (`VETO`) stops the action. Write the main question as a short positive definition, and put each "no" case in a veto. A long list of "answer no for…" in one question lowers the score of the true cases.

A reading (`ROUTER_READINGS`) also goes into the same Jev call. It does not select one action. The room keeps its answers. The readings are:

- `waits`: who the message asks for something ("esperando você"). Each other person in the room is one question (0.7). If the author @mentions people, only those people wait. The room stores the waits in D1 `waits` and sends a push.

`Book.findWaits` (on the alarm) reads the messages of agents. It also reads a message of a person that the router pass did not read (Jev not available, or the exact phrase), 2 minutes after the message.
