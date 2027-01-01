# Content API (`POST /api/rpc`) and the ws-me data flow

## Thread notifications

`room.command` accepts `{ t: "thread.dismiss", id, client_id, seen_id? }` from a room member. The action applies to the caller's account and one open thread. It records a quiet system line and clears the caller's unread notification. Clients reuse the same `client_id` when they retry the action and send the last message ID shown when opening the menu as `seen_id`. This includes a question shown from their agent. Use zero when the row has no message. The server also counts posts the caller has already read in that thread. If a post that would restore following is newer than both positions, the command returns `thread changed`. Open the thread and try again. Once dismissed, a direct mention or a message from the person or their agent restores following. Reading a thread keeps the existing preference.

`room.command` also accepts `{ t: "thread.undismiss", id, via: "undo" | "list" }`: it ends the caller's private dismissal of that thread (the smart Inbox's "Dispensar"), as if it never happened (`undo`) or marked "voltou: você trouxe de volta" (`list`). A public dismissal or a thread that is not dismissed answers `NOT_FOUND`. The caller gets the `threadFollow` event.

`room.get` includes `dismissedThreads` for the caller. The `threadFollow` room event carries `{ dismissed: string[], unread?: string }` for the same person. The optional unread value is the restored thread when its new message is unread. The logged state notice uses `what: "threadFollow"`. The Inbox reads the preference through its existing endpoints. Account waits can include `thread_dismissed: 1` so they stay available as tasks or questions and stay out of the Inbox while dismissed. Older clients can still connect and use the existing commands. Until a client consumes the new snapshot field and event, it can mark a dismissed thread unread when new activity arrives. A client that ignores the account wait field can also show a task or question from that thread in its Inbox.

This document describes the content API and the ws-me data flow (the realtime data flow). It is on for everyone (Gimenes, 2026-12-01). The Worker var `DATAFLOW_WSME` turns it off for all, or limits it to a list (see "The flag").

## The data flow

1. The app opens one socket for each person: `/realtime` (`Person` DO). The old name `/ws-me` stays for old clients.
2. When a message of a room changes, the `Book` sends a content-free event to the `Person` of each member that has the flag. The events go through the room's outbox (see "Cost"):

   ```json
   {
     "t": "room",
     "book": "f94aedb83899",
     "ids": [4120],
     "kind": "new",
     "seq": 57
   }
   ```

   `kind` is `new`, `edit` (text, reactions, choices, card, thread) or `delete`. A lasting change that is not a message (threads, tasks, files, members, the doc, the title, polls, pins, reminders) is `kind: "state"` with `what` (the room event's kind) and no ids. `seq` is the number of the event for this person.

3. The app reads the messages with `messages.getMany`. It applies the message as it is now (added if it is not there, then every field), so events that arrive out of order still end on the newest message. It writes them to the open room and to IndexedDB. A saved room that is not open is also updated (background prefetch), but never over a room that opened meanwhile.
4. The open room has no `/ws/:id` socket:
   - It reads the room with `room.get` (resumed from the room it has). Every other event for that room waits until this read is applied, and the reads run one after the other, so an older read never overwrites a newer one.
   - A `room.get` that answers FORBIDDEN or NOT_FOUND ends the room when `/api/me` does not list it: "Você não tem acesso a esta sala.", or "Você foi removido desta sala." when the room was on screen or saved. When `/api/me` lists the room, the app reads `/api/me` again and asks the room again. Every other failure (no network, a timeout, an HTTP status such as 401, 403, 404, 429 or 5xx) is only asked again: those say nothing about the room.
   - It sends `room.here` now and every 30 seconds, and `here: false` when it leaves. While it is here, the room counts the person as online, reads what arrives in that thread for them, and sends them its live events over `/realtime`:

     ```json
     {
       "t": "live",
       "book": "f94aedb83899",
       "event": { "t": "typing", "id": 12, "mode": "writing" }
     }
     ```

     A live event is the room socket's event as it is (typing, streaming `delta`, `online`, the typing indicator, the call, threads, files, members, doc, polls, receipts). Message events never go live: they go by id. Live events are not logged and have no seq.

   - The typing indicator: while a person types, the app sends the command `typing.start` (`thread`) by `room.command`, at most once each 3 seconds (`TYPING_REFRESH_MS`). It sends `typing.end` when the box is empty, on a send, on a blur and when you go to another thread of the room. After a switch to another room or a closed tab, the 5 second expiry ends it. The app sends no typing command while the box answers a private request of your Claude. The `Book` stores nothing. It sends `{ t: "typingStart" | "typingEnd", by, thread }` to the room's other sockets (iOS and Android open a room socket). On the data flow (the web app and the desktop), it sends it only to the viewers whose `room.here` thread is that thread and that are not a look (`peek`), because each viewer costs one `Person` call. A viewer who goes to another thread gets no `typingEnd` for the old thread: the 5 second expiry removes it. If a person has the room open on two threads in two tabs, `room.here` keeps one thread for that person, so the other tab can miss the line. The sender's own socket and the sender's own app on the data flow do not get it; the sender's other room sockets get it and drop it. A thread that the room does not have is ignored. A client forgets a `typingStart` after 5 seconds (`TYPING_TTL_MS`), so a lost `typingEnd` does not stay. A new message of that person in that thread also ends it (a message of their agent, or a message that the room already had, sent again for an edit or a reaction, does not). A `typingEnd` for another thread than the person's last `typingStart` does not end it (another tab). After a `typingEnd` or a new message of a person, the client drops a `typingStart` of that person in that thread for 1.5 seconds (`TYPING_QUIET_MS`): over the data flow each command is its own request, so a start sent before the send can arrive after it. The app waits 1.5 seconds after its `typing.end` before its next `typing.start`.

   - A `state` event reads the room again (resumed, once for a burst of 500 ms).
   - Every command goes by `room.command`: the same commands as the room socket, with the same rules.

### Read receipts and message sources

Room members see read receipts in rooms and DMs. The `receipts` event and its cadence stay the same. New messages with a known source carry `sent_via`; older messages keep their stored fields. For released clients, `/api/me` reports both former switches as true, and the old POST routes `/api/me/read-receipts` and `/api/me/message-via` return `{ "on": true }` without changing any data.

### Catch-up

- The `Person` keeps the newest 200 room events (`ROOM_LOG`, storage keys `e:<seq>`).
- A socket opened without `since` gets `{ "t": "seq", "seq": <newest> }` first.
- The app keeps the newest seq that it applied, for each account, in localStorage. A socket that comes back (or a reload) opens `/realtime?since=<seq>`. It gets the events after `seq`, in order, before any other event (the log read, the accept and the sends are one step in the `Person`).
- The app drops an event whose seq is not newer than its own (a repeat).
- If the log does not have all of them, or `seq` is newer than the log, the socket gets `{ "t": "resync", "seq": <newest> }`. The app then reads the open room again. A saved room resumes from its change log (`rev`) when it opens.
- When the tab comes back to the screen, the app also asks `events.since` over HTTP (a socket that slept can miss events).

### The flag

- The server decides: `src/flags.ts`. The Worker var `DATAFLOW_WSME`:
  - not set or empty: on for everyone (the default);
  - `off`: off for everyone (the kill switch). The app goes back to `/ws/:id` and `/ws-me`, and `/api/rpc` answers 404;
  - emails, comma-separated: on only for these people.
- The app reads `flags.dataflow === "wsme"` from `/api/me`. It keeps the last answer in localStorage, so the first room after a reload takes the same path. When nothing is kept (a first visit, a private window, cleared storage), the app uses the data flow (the server's default).
- The open room picks its path when its connection starts. After a reload, the start waits up to 300 ms for `/api/me`. If the first answer of `/api/me` is not the path that the room uses, the room moves to the other path at once (`createSwitchingRoomConnection`). It keeps the room that it has and resumes from it.
- Only in development (`bun run dev`): `?dataflow=wsme` turns it on and `?dataflow=off` turns it off for this browser.

## Protocol

JSON-RPC 2.0 (<https://www.jsonrpc.org/specification>) over `POST /api/rpc`, with the session cookie or a `person` bearer token, as every `/api/*` route.

### Who may call

- The app (session cookie) and a native app (`person` token): every method.
- A CLI's agent grant (scope `rooms`, the token of `deco-chat login`; the CLI hub's replica, [replica.md](replica.md) "The CLI hub"): only the reads (`messages.get`, `messages.getMany`, `messages.list`, `events.since`, `room.get`, `room.agents`; `CONTENT_READS` in `src/contentRpc.ts`). `room.command` and `room.here` answer `-32601` ("method not allowed for this token"), also as notifications: a hub is never presence and never writes. A sandbox's login (its grant has `room` or `sandbox`) gets HTTP 403: it reaches only its own room (`agentRpcEmail` in `src/agentGrant.ts`).
- Rate limit: 600 calls a minute per person (`RPC_LIMIT`), the app and the person's CLI hubs together. Over it: HTTP 429 with `retry-after: 10` and a JSON-RPC error `-32000`.

- The params are by name (an object). Params by position get `-32602`.
- A batch (an array) has 1 to 20 calls. The calls run in parallel. The answers come in an array, one for each call that has an `id`.
- A notification (no `id`) gets no answer. A request with only notifications gets HTTP 204. A read sent as a notification is not run. `room.command` and `room.here` are run.
- The body is at most 64 KB, counted in bytes (HTTP 413). An empty body is a parse error (HTTP 400).
- Every signed-in person has the endpoint, unless the flag is off for them (HTTP 404). Each call still checks that you are a member of the room.
- The reads (`messages.*`, `room.get`, `room.agents`, `events.since`) are safe to retry. `room.command` is as safe as the same command on the room socket: a message send carries its `client_id`, and a retry gets the first message back.
- Each answer has `Cache-Control: private, no-store`.
- One `Book` answers each call from one consistent snapshot of the room (a Durable Object runs one call at a time). Two calls in a batch can see different snapshots.
- The schemas are in `shared/contentRpc.ts`. The Worker checks the params and the browser checks the results with the same schemas. `createContentRpcClient` is the typed client.

### Methods

| Method             | Params                                                                                           | Result                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `messages.get`     | `room`, `id`                                                                                     | `{ item, acks }`                                                                                                                 |
| `messages.getMany` | `room`, `ids` (1 to 100)                                                                         | `{ items, acks, missing }`. `items` are in id order. `missing` are the ids that are not there for you.                           |
| `messages.list`    | `room`, `thread` (`"main"`), `cursor?`, `direction` (`"before"`), `limit` (1 to 100, `50`)       | `{ items, acks, nextCursor, hasMore }`                                                                                           |
| `events.since`     | `seq` (0 or more)                                                                                | `{ events, seq, reset }`                                                                                                         |
| `room.get`         | `room`, `thread` (`"main"`), `resume?` (`since`, `at`, `eh?`, `rev`)                             | The room socket's `state` event (with `resume`, only what changed)                                                               |
| `room.command`     | `room`, `command` (a room command, `shared/commands.ts`)                                         | `{ events }`: what the room socket sends to your tab alone (files, doc, versions, history, a repeat)                             |
| `scheduled.unsent` | `room`                                                                                           | `{ items }`: the caller's own scheduled messages that were not sent. It does not need membership, and it has nothing of the room |
| `room.here`        | `room`, `thread` (`"main"`), `here` (`true`), `peek?`, `reads?`, `visible?` (`true`), `covered?` | `{ online }`                                                                                                                     |
| `call.get`         | `room`                                                                                           | The room socket's `call` event (who is in the call, the ring, the call's thread)                                                 |

- `room.get` makes your DM when you open it for the first time, and lets you into a room open to your company (`openRoom` in `src/rooms.ts`, as `/ws/:id` does). Only for the app: a CLI hub's grant does not make DMs or join rooms.
- `room.here` with `peek: true` is a look at the room from the Home (the Inbox's open item). You get the live events of the room. You are not online, and the room does not read for you. A look never replaces the room that is open in a tab of the same person.
- `room.here` with `visible: false` (Gimenes, deco.chat df22340d msg 3748): the tab is hidden or its window has no focus. You stay online (presence does not change), but the room reads nothing for you: not what arrives (no read point in `human_reads`, no thread read, so the `u` wait comes), and not on the heartbeat. Send `room.here` again with `visible` true (or without it) at once when the room shows again: that counts as an open, and the room is read then. A client that sends no `visible` reads as before. An old `Book` ignores the argument for the one deploy of skew.
- `room.here` with `visible: false` and `covered: true`: a phone shows the room's threads list, and the list is over the main chat. You see the room, but not that thread. Nothing is read, as with `visible: false` alone. A room socket says the same with `/ws/:id?covered=1` and with `covered: true` on `thread.open`; a `thread.open` without it reads. A client that sends no `covered` reads as before. The room did open, so `members.opened_at` is written once. The main chat is read when it shows (Chat).
- `room.here` with `peek: true` and `reads: true` is the Inbox's open thread. The room reads that thread for you, as a tab that shows it: what is there now and what arrives while it is open. No `u` wait and no push come for that thread. You are still not online, and the other threads of the room stay unread. With the data flow off, it is `/ws/:id?peek=1&reads=1`.

A message is the same `Message` as the room socket sends (`shared/room.ts`): thread, edits, deletes (`deleted`, with no text), reactions, choices, card and files. Another person's private message is `missing` (or `-32002`).

#### `messages.list`

- The items are always in id order (oldest first).
- `direction: "before"`: the newest `limit` messages before the cursor. With no cursor, the newest messages of the thread.
- `direction: "after"`: the oldest `limit` messages after the cursor. With no cursor, the oldest messages of the thread.
- `nextCursor` continues in the same direction. If the page is empty, it is the cursor that you sent. With no cursor, an empty `"after"` page gives the tail cursor (the start of the thread), and an empty `"before"` page gives `null`. Thus a client can keep the cursor of `"after"` and ask again later for new messages.
- `hasMore`: there are more messages in that direction now.
- The cursor is opaque. Send back what the server gave. A cursor of another thread, or one that the server did not make, gets `-32003`.

### Errors

| Code     | Meaning                                                               | `data`                                  |
| -------- | --------------------------------------------------------------------- | --------------------------------------- |
| `-32700` | Parse error                                                           |                                         |
| `-32600` | Invalid request (also an empty batch, or more than 20 calls)          | `{ max }` for a batch that is too large |
| `-32601` | Method not found                                                      | `{ method }`                            |
| `-32602` | Invalid params                                                        | `{ issues: [{ path, message }] }`       |
| `-32603` | Internal error (the text of the cause is not sent)                    |                                         |
| `-32000` | The room refused the command (the same reasons as on the room socket) | `{ room, command }`                     |
| `-32001` | You are not a member of the room                                      | `{ room }`                              |
| `-32002` | No such message for you                                               | `{ room, id }`                          |
| `-32003` | Invalid cursor for this thread                                        | `{ cursor }`                            |

### Examples

A batch: the new messages of an event, and the page before the oldest one on screen.

```json
[
  {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "messages.getMany",
    "params": { "room": "f94aedb83899", "ids": [4120, 4121] }
  },
  {
    "jsonrpc": "2.0",
    "id": 2,
    "method": "messages.list",
    "params": {
      "room": "f94aedb83899",
      "thread": "main",
      "limit": 50,
      "cursor": "eyJ2IjoxLCJ0IjoibWFpbiIsImlkIjo0MDAwfQ"
    }
  }
]
```

```json
[
  {
    "jsonrpc": "2.0",
    "id": 1,
    "result": {
      "items": [
        {
          "id": 4120,
          "thread": "main",
          "author": "a@deco.cx",
          "ts": 1764590000000,
          "text": "oi"
        }
      ],
      "acks": [],
      "missing": [4121]
    }
  },
  {
    "jsonrpc": "2.0",
    "id": 2,
    "result": {
      "items": [],
      "acks": [],
      "nextCursor": "eyJ2IjoxLCJ0IjoibWFpbiIsImlkIjozOTUxfQ",
      "hasMore": true
    }
  }
]
```

A room that is not yours:

```json
{
  "jsonrpc": "2.0",
  "id": 3,
  "error": {
    "code": -32001,
    "message": "not a member of this room",
    "data": { "room": "000000000000" }
  }
}
```

Catch-up over HTTP:

```json
{ "jsonrpc": "2.0", "id": 4, "method": "events.since", "params": { "seq": 50 } }
```

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "result": {
    "events": [
      {
        "t": "room",
        "book": "f94aedb83899",
        "ids": [4120],
        "kind": "new",
        "seq": 57
      }
    ],
    "seq": 57,
    "reset": false
  }
}
```

## Cost

The `Book` does not call a `Person` for each event. It has an outbox: for each person, the events of the next 150 ms (`DATAFLOW_FLUSH_MS`), sent in one call (a JSON array, `pokeBatch` in `src/person.ts`). In the outbox:

- Message events of one kind for one room become one event with all the ids (one log entry).
- The same lasting change (`state`, same `what`) is sent once, after the live events queued before it.
- A live event that carries the whole value (`online`, `receipts`, `call`, `members`, `files`, `pins`, `reminders`, `decisions`, `suggestions`, `requests`, `conns`, `docNotes`, and `typing` and `delta` for one message) replaces the older one. Ten streaming chunks of one message are one event.
- `typingStart` and `typingEnd` are not merged: each one is about one person, and the newest of one kind would drop another person's.
- Live events are never logged.

The open room skips its read again for a `state` event when a live event of the same kind is still pending, not yet matched with its state event (the Book queues the live event first): it has the change already. A resync forgets them.

`room.here` writes `members.opened_at` and pokes `{t:"me"}` only when the room opens, not on each heartbeat.

One burst in a room of 20 members where 5 have it open (a message, two acks, ten streaming chunks, the agent's reply, a new title; `scripts/message-edit.test.ts`):

|                           | Before the outbox | With the outbox |
| ------------------------- | ----------------- | --------------- |
| `Person` calls            | 125               | 20              |
| Events written to logs    | 60                | 40              |
| Live events to the 5 tabs | 65                | 20              |

## The old routes (deprecated)

These routes stay for old clients and the kill switch. Do not add new uses. The current app opens them only when the data flow is off (`DATAFLOW_WSME=off`, or a person who is not on the list):

- `/ws/:id` (the room socket):
  - The open room: only when the data flow is off. With the data flow, the open room uses `room.get`, `room.here` and `room.command`.
  - The call (`?call=1`): only when the data flow is off. With the data flow, the app's call (`web/features/call/hub.ts`, `createHttpCallChannel`) gets the `call` event live over `/realtime`, sends the `call.*` commands with `room.command`, and reads `call.get` every 30 seconds and after a gap. The media go to the SFU over `/api/books/:id/call/*`, as before.
  - The Home's look at one item (`?peek=1`): only when the data flow is off. The task workspace uses `room.get` and `room.here` with `peek`. The Inbox's actions and the user center's answers send one `room.command` (`sendRoomCommandOnceHttp`). They go back to a short `?peek=1` socket only when `/api/rpc` answers 404.
- `/ws-me` (the old name of `/realtime`): only when the data flow is off. Tabs of an older app also open it. It gets no room events.

Each open of one of them records a `legacy_use` event (`src/legacy.ts` `recordOldRoute`): kind `route_ws_room` or `route_ws_me`, dim `v` = the variant (`room`, `call` or `peek` on `/ws/:id`, none on `/ws-me`) or, for client `cli`, `cli <major.minor>` (from `x-deco-chat-cli`) or `cli old` (no version header), dim `client` = who opened it, the person as a keyed hash (`visitor`, HMAC with `SESSION_SECRET`), at most once a day per person, route, `v` and `client` (one D1 write per new key and isolate).

`client` comes from the request (`legacyClient` in `src/legacy.ts`). The raw User-Agent is never stored:

| `client`  | How the Worker knows it                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `web`     | a browser's User-Agent (`Mozilla/5.0 ...`), also a phone's browser and the installed app (PWA)                                  |
| `ios`     | URLSession's default User-Agent (`<app>/<build> CFNetwork/... Darwin/...`): the iOS app (decocms/chat-ios) sets none of its own |
| `android` | OkHttp's default User-Agent (`okhttp/<version>`): the Android app (decocms/chat-android) sets none of its own                   |
| `desktop` | no User-Agent: the desktop app's sockets (decocms/chat-desktop, tungstenite) send none                                          |
| `cli`     | a CLI header (`x-deco-chat-cli`, `x-deco-chat-machine`, or the old header names), or a Bun, Node or Deno User-Agent             |
| `other`   | anything else                                                                                                                   |

A client can name itself with the header `x-deco-chat-client` (one of the values above). It wins over the User-Agent. Rows from before this dim have no `client`, and their `v` is `web room`, `web call`, `web peek` or `web` for every client. To see who still uses them, per week:

```sh
bun scripts/legacy-report.ts --weeks 4
```

Remove a route only after its kind has no people for some weeks and the kill switch (`DATAFLOW_WSME=off`) no longer falls back to it. Until all tabs of older apps are reloaded, client `web` still comes from them. The phone apps (`ios`, `android`) and the desktop app (`desktop`) still open `/ws/:id` and `/ws-me` until they move to `/realtime` and `/api/rpc`.

## Limits

- The `call` event goes live to the people with the flag who have the room open (`room.here`), to the people in the call, and to who was in it before the change (so a person taken out of the call knows it). The people in the call get it wherever they are in the app.
- When the page closes during a call, the app sends `call.leave` (a notification with `keepalive`). If that is lost, the room takes the person out of the call when the beats stop (`CALL_STALE_MS`, 150 seconds). The call's socket did this at once when it closed.
- The other live events go only to the people with the flag who have the room open (`room.here`, also with `peek`). A tab that stops its heartbeat stops being here after 75 seconds; the room tells the others when its online list changes next.
- A member's `Person` still gets one call per 150 ms window with room events, also when their app is closed: its log is what a socket that comes back reads.
- A CLI hub with `DECO_CHAT_REPLICA=shadow` opens its machine socket with `/mcp?wire=jsonrpc&rooms=1`: the `Person` tags it `hub` and sends it the `{t:"room"}` events (never the `live` ones). It is not presence: only `app` sockets count.
