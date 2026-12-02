# Content API (`POST /api/rpc`) and the ws-me data flow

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
   - It sends `room.here` now and every 30 seconds, and `here: false` when it leaves. While it is here, the room counts the person as online, reads what arrives in that thread for them, and sends them its live events over `/realtime`:

     ```json
     {
       "t": "live",
       "book": "f94aedb83899",
       "event": { "t": "typing", "id": 12, "mode": "writing" }
     }
     ```

     A live event is the room socket's event as it is (typing, streaming `delta`, `online`, the call, threads, files, members, doc, polls, receipts). Message events never go live: they go by id. Live events are not logged and have no seq.

   - A `state` event reads the room again (resumed, once for a burst of 500 ms).
   - Every command goes by `room.command`: the same commands as the room socket, with the same rules.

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
- The app reads `flags.dataflow === "wsme"` from `/api/me`. It keeps the last answer in localStorage, so the first room after a reload takes the same path.
- Only in development (`bun run dev`): `?dataflow=wsme` turns it on and `?dataflow=off` turns it off for this browser.

## Protocol

JSON-RPC 2.0 (<https://www.jsonrpc.org/specification>) over `POST /api/rpc`, with the session cookie or a `person` bearer token, as every `/api/*` route.

### Who may call

- The app (session cookie) and a native app (`person` token): every method.
- A CLI's agent grant (scope `rooms`, the token of `deco-chat login`; the CLI hub's replica, [replica.md](replica.md) "The CLI hub"): only the reads (`messages.get`, `messages.getMany`, `messages.list`, `events.since`, `room.get`; `CONTENT_READS` in `src/contentRpc.ts`). `room.command` and `room.here` answer `-32601` ("method not allowed for this token"), also as notifications: a hub is never presence and never writes. A sandbox's login (its grant has `room` or `sandbox`) gets HTTP 403: it reaches only its own room (`agentRpcEmail` in `src/agentGrant.ts`).
- Rate limit: 600 calls a minute per person (`RPC_LIMIT`), the app and the person's CLI hubs together. Over it: HTTP 429 with `retry-after: 10` and a JSON-RPC error `-32000`.

- The params are by name (an object). Params by position get `-32602`.
- A batch (an array) has 1 to 20 calls. The calls run in parallel. The answers come in an array, one for each call that has an `id`.
- A notification (no `id`) gets no answer. A request with only notifications gets HTTP 204. A read sent as a notification is not run. `room.command` and `room.here` are run.
- The body is at most 64 KB, counted in bytes (HTTP 413). An empty body is a parse error (HTTP 400).
- Every signed-in person has the endpoint, unless the flag is off for them (HTTP 404). Each call still checks that you are a member of the room.
- The reads (`messages.*`, `room.get`, `events.since`) are safe to retry. `room.command` is as safe as the same command on the room socket: a message send carries its `client_id`, and a retry gets the first message back.
- Each answer has `Cache-Control: private, no-store`.
- One `Book` answers each call from one consistent snapshot of the room (a Durable Object runs one call at a time). Two calls in a batch can see different snapshots.
- The schemas are in `shared/contentRpc.ts`. The Worker checks the params and the browser checks the results with the same schemas. `createContentRpcClient` is the typed client.

### Methods

| Method             | Params                                                                                     | Result                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `messages.get`     | `room`, `id`                                                                               | `{ item, acks }`                                                                                       |
| `messages.getMany` | `room`, `ids` (1 to 100)                                                                   | `{ items, acks, missing }`. `items` are in id order. `missing` are the ids that are not there for you. |
| `messages.list`    | `room`, `thread` (`"main"`), `cursor?`, `direction` (`"before"`), `limit` (1 to 100, `50`) | `{ items, acks, nextCursor, hasMore }`                                                                 |
| `events.since`     | `seq` (0 or more)                                                                          | `{ events, seq, reset }`                                                                               |
| `room.get`         | `room`, `thread` (`"main"`), `resume?` (`since`, `at`, `eh?`, `rev`)                       | The room socket's `state` event (with `resume`, only what changed)                                     |
| `room.command`     | `room`, `command` (a room command, `shared/commands.ts`)                                   | `{ events }`: what the room socket sends to your tab alone (files, doc, versions, history, a repeat)   |
| `room.here`        | `room`, `thread` (`"main"`), `here` (`true`)                                               | `{ online }`                                                                                           |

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

These routes stay for old clients, the kill switch and the call. Do not add new uses:

- `/ws/:id` (the room socket): the app when the flag is off, the call (`?call=1`, its media signalling), and the Home Inbox and task workspace look at one item (`?peek=1`).
- `/ws-me` (the old name of `/realtime`): the app when the flag is off, and tabs of an older app. It gets no room events.

Each open of one of them records a `legacy_use` event (`src/legacy.ts` `recordOldRoute`): kind `route_ws_room` or `route_ws_me`, dim `v` = the client (`web room`, `web call`, `web peek`, `web`, `cli <major.minor>`, or `cli old`), the person as a keyed hash (`visitor`, HMAC with `SESSION_SECRET`), at most once a day per person, client and route (one D1 write per new key and isolate). To see who still uses them, per week:

```sh
bun scripts/legacy-report.ts --weeks 4
```

Remove a route only after its kind has no people for some weeks and the kill switch (`DATAFLOW_WSME=off`) no longer falls back to it. `/ws/:id` also stays while the call (`web call`) and the Home's look at one item (`web peek`) use it.

## Limits

- The call keeps its own socket (`/ws/:id?call=1`) while you are in a call: the media signalling needs it. The call's events also come live.
- The live events go only to the people with the flag who have the room open (`room.here`). A tab that stops its heartbeat stops being here after 75 seconds; the room tells the others when its online list changes next.
- A member's `Person` still gets one call per 150 ms window with room events, also when their app is closed: its log is what a socket that comes back reads.
- A CLI hub with `DECO_CHAT_REPLICA=shadow` opens its machine socket with `/mcp?wire=jsonrpc&rooms=1`: the `Person` tags it `hub` and sends it the `{t:"room"}` events (never the `live` ones). It is not presence: only `app` sockets count.
