# Content API (`POST /api/rpc`) and the ws-me data flow

This document describes the content API and the ws-me data flow. The data flow is a test. It is on only for the people in `src/flags.ts`.

## The data flow

1. The app opens one socket for each person: `/realtime` (`Person` DO). The old name `/ws-me` stays for old clients.
2. When a message of a room changes, the `Book` sends a content-free event to the `Person` of each member that has the flag:

   ```json
   {
     "t": "room",
     "book": "f94aedb83899",
     "ids": [4120],
     "kind": "new",
     "seq": 57
   }
   ```

   `kind` is `new`, `edit` (text, reactions, choices, card, thread) or `delete`. `seq` is the number of the event for this person.

3. The app reads the messages with `messages.getMany` and writes them to the open room and to IndexedDB. A saved room that is not open is also updated (background prefetch).
4. The open room has no `/ws/:id` socket. The app reads its snapshot with `GET /api/books/:id/room` and sends a message with `POST /api/books/:id/post`.

### Catch-up

- The `Person` keeps the newest 200 room events (`ROOM_LOG`, storage keys `e:<seq>`).
- A socket that comes back opens `/realtime?since=<seq>`. It gets the events after `seq`, in order.
- If the log does not have all of them, or `seq` is newer than the log, the socket gets `{ "t": "resync", "seq": <newest> }`. The app then reads the open room again over HTTP. A saved room resumes from its change log (`rev`) when it opens.
- `events.since` gives the same answer over HTTP.

### The flag

- The server decides: `src/flags.ts` (`DATAFLOW_WSME`). The Worker var `DATAFLOW_WSME` (emails, comma-separated) replaces the list when it is set.
- The app reads `flags.dataflow === "wsme"` from `/api/me`. It keeps the last answer in localStorage, so the first room after a reload takes the same path.
- Only in development (`bun run dev`): `?dataflow=wsme` turns it on and `?dataflow=off` turns it off for this browser.

## Protocol

JSON-RPC 2.0 (<https://www.jsonrpc.org/specification>) over `POST /api/rpc`, with the session cookie or a `person` bearer token, as every `/api/*` route.

- The params are by name (an object). Params by position get `-32602`.
- A batch (an array) has 1 to 20 calls. The calls run in parallel. The answers come in an array, one for each call that has an `id`.
- A notification (no `id`) gets no answer. A request with only notifications gets HTTP 204.
- The body is at most 64 KB (HTTP 413).
- All methods are reads. A retry is always safe.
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

A message is the same `Message` as the room socket sends (`shared/room.ts`): thread, edits, deletes (`deleted`, with no text), reactions, choices, card and files. Another person's private message is `missing` (or `-32002`).

#### `messages.list`

- The items are always in id order (oldest first).
- `direction: "before"`: the newest `limit` messages before the cursor. With no cursor, the newest messages of the thread.
- `direction: "after"`: the oldest `limit` messages after the cursor. With no cursor, the oldest messages of the thread.
- `nextCursor` continues in the same direction. If the page is empty, it is the cursor that you sent (or `null` with no cursor). Thus a client can keep the cursor of `"after"` and ask again later for new messages.
- `hasMore`: there are more messages in that direction now.
- The cursor is opaque. Send back what the server gave. A cursor of another thread, or one that the server did not make, gets `-32003`.

### Errors

| Code     | Meaning                                                      | `data`                                  |
| -------- | ------------------------------------------------------------ | --------------------------------------- |
| `-32700` | Parse error                                                  |                                         |
| `-32600` | Invalid request (also an empty batch, or more than 20 calls) | `{ max }` for a batch that is too large |
| `-32601` | Method not found                                             | `{ method }`                            |
| `-32602` | Invalid params                                               | `{ issues: [{ path, message }] }`       |
| `-32603` | Internal error (the text of the cause is not sent)           |                                         |
| `-32001` | You are not a member of the room                             | `{ room }`                              |
| `-32002` | No such message for you                                      | `{ room, id }`                          |
| `-32003` | Invalid cursor for this thread                               | `{ cursor }`                            |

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

## Not covered under the flag yet

The room socket does these things. Under the flag, they do not work yet:

- Typing, streaming of an agent's answer (`delta`) and who is in the room (`online`).
- All room commands other than a new message: edit, delete, reactions, polls, docs, tasks, threads, files, calls, `thread.open`. They answer "offline".
- A reply (`reply_to`) and `@` invites (`invite`) in a new message: `POST /post` does not take them.
- Changes that are not messages: threads (epics), tasks, files, members, the doc, the room's title. The app sees them only when it reads the room again (open, or `resync`).
- Poll votes, read receipts (`acks`) of others, and the call.
