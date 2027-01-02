# The room replica: a specification for every client

A room replica is a copy of a room that a client keeps on its device. It lets a room draw at once after a restart, and it lets the client resume the room from the server instead of reading all of it again.

This document is language-neutral. The browser (TypeScript) and the CLI (TypeScript, Node) implement it today. The native clients (iOS, Android, and the Rust desktop app [decocms/chat-desktop](https://github.com/decocms/chat-desktop)) can implement the same interface. The TypeScript code is the reference:

| Part                               | Reference code                                                            |
| ---------------------------------- | ------------------------------------------------------------------------- |
| Storage interface and shared rules | [`shared/replica/storage.ts`](../shared/replica/storage.ts)               |
| Reducer (room + event → room)      | [`shared/replica/reduce.ts`](../shared/replica/reduce.ts)                 |
| Reads by id, a read as room events | [`shared/replica/sync.ts`](../shared/replica/sync.ts)                     |
| Browser adapter (IndexedDB)        | [`web/features/room-cache/store.ts`](../web/features/room-cache/store.ts) |
| CLI adapter (files)                | [`cli/replicaStore.ts`](../cli/replicaStore.ts)                           |
| The CLI hub's replicas             | [`cli/hubReplica.ts`](../cli/hubReplica.ts)                               |
| Local read_room, shadow comparison | [`cli/replicaRead.ts`](../cli/replicaRead.ts)                             |
| Privacy rule (private asks)        | [`shared/replica/privacy.ts`](../shared/replica/privacy.ts)               |
| The CLI's local message mirror     | [mirror.md](mirror.md) (SQLite, 90 days, all rooms, read by the desktop)  |

The wire protocol is in [content-rpc.md](content-rpc.md). The room's events are in [`shared/events.ts`](../shared/events.ts) and [`shared/room.ts`](../shared/room.ts).

## Invariants

1. **The server is the truth.** A replica is a cache. Each answer from the server replaces or merges into it. A client never sends a replica to the server, and it never sends a replica to another client.
2. **Writes go to the server only.** A client changes a room only with a command (`room.command`, or the room socket). It does not edit its replica to make a change. It applies the events that the server sends back. (A client can show a pending send, or a thread it is creating, before the answer, but that is view state, not the replica: `web/features/root-room/session.ts` draws a pending epic over the reduced room and never reduces, caches or saves it.)
3. **One replica is for one account.** The server filters the room for the person that reads it. Thus, a replica contains data that only that person can see. A client never shows a replica to another account, and it deletes all replicas at sign-out.
4. **Private messages stay private.** A message with `private_to` on the server (a Claude's permission ask and its answer, see `src/privateAsk.ts`) goes only to that person. It can be in that person's replica only. A client that finds one in a replica of another person (a replica saved before the server filtered them) must not show it.
5. **Best effort.** A storage error never breaks the app. A read that fails is "no replica". A write that fails is lost; the next save writes the room again.

## The storage interface

All adapters have these five operations. `account` is the email of the signed-in person. `roomId` is the room's id (today 12 hex characters, but treat it as an opaque string).

| Operation                | Arguments          | Returns                   | What it does                                                                                                                                             |
| ------------------------ | ------------------ | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load(account, roomId)`  | text, text         | a `Room`, or none (async) | Returns the saved room. Returns none when there is no row, when the row is of another account, when it is too old, or when the storage is not available. |
| `save(account, room)`    | text, `Room`       | nothing                   | Saves the room soon (batched, see below). The room id is `room.id`. If `room.me` is not `account`, it does nothing.                                      |
| `drop(roomId)`           | text               | nothing                   | Deletes the saved room and a save that waits for it.                                                                                                     |
| `keep(account, roomIds)` | text, list of text | nothing                   | Deletes every saved room that is not in `roomIds` or that is not of `account`.                                                                           |
| `clear()`                | none               | nothing                   | Deletes all saved rooms and all saves that wait (sign-out, another account).                                                                             |

Rules:

- **Errors.** No operation throws or rejects. A failure is "none" for `load` and a no-op for the others.
- **Order.** Operations apply in the order that the client calls them. A `drop` after a `save` is not undone by that save.
- **Batched saves.** `save` keeps the newest room for each id in memory. One second after the first waiting save, it writes all waiting rooms (one write for each room). A client must also write the waiting rooms before it exits (the CLI adapter has `flush()` for this). The delay is a setting (`delayMs`): 0 writes each save at once (write-through). The browser keeps one second; the CLI hub uses 0, so a reader right after an event finds it on disk. `load` returns a room that waits for its write, not the older stored row: if not, two messages in the same second each start from the older row, and the second save loses the first message.
- **Expiry.** A row whose `savedAt` is more than 7 days (604 800 000 ms) before now is expired. `load` returns none for it and deletes it.
- **Account check.** `load` uses a row only when `row.account == account` and `row.room.me == account`. A row of another account is not deleted by `load` (only by `keep` or `clear`).

### The stored row

Each saved room is one row (an IndexedDB record, or one JSON file):

```json
{
  "id": "f94aedb83899",
  "account": "ana@example.com",
  "savedAt": 1764547200000,
  "room": { "...": "the Room" }
}
```

- `id`: the room id (the key).
- `account`: the account that saved it.
- `savedAt`: when it was saved, in milliseconds since 1970 (UTC).
- `room`: the saved `Room` (see below).

### What is saved, and the size cap

The saved room is the room without what is only true now:

- `typing` is saved as `{}` (empty).
- `history` (earlier versions of messages that the owner asked for) is not saved.
- `messages` keeps only the newest 400 (by position: the list is in id order). Older pages come from `messages.list`. Over that, it keeps the messages that it has of its unread threads (`unread`): the newest 200 of each thread, and 800 in all.
- `full` loses each thread that had a message in the part that was cut. That thread is no longer whole in the saved room, so the client must read its older messages when the thread opens.

The other lists are saved as they are. Their size has a limit on the server (for example, the short list of files).

## The Room shape

The `Room` is the room socket's `state` event (`RoomSnapshotSchema` in `shared/room.ts`) plus `id` and `typing`. JSON types: text, number, true/false, list, object. "Opt." means that the field can be missing.

| Field                                                                    | Type                     | Opt. | Meaning                                                                                                  | Per person |
| ------------------------------------------------------------------------ | ------------------------ | ---- | -------------------------------------------------------------------------------------------------------- | ---------- |
| `id`                                                                     | text                     |      | The room id.                                                                                             |            |
| `me`                                                                     | text                     |      | The email of the person that this room was built for.                                                    | yes        |
| `book`                                                                   | object                   |      | The room's metadata: `title`, `owner`, `dm`, `folder`, `summary` and others.                             |            |
| `messages`                                                               | list of `Message`        |      | Messages, by id (ascending). Message ids are numbers that only go up in a room.                          | filtered   |
| `epics`                                                                  | list of `Epic`           |      | The threads, with their tasks, in the room's order.                                                      |            |
| `roomTasks`                                                              | list of `Task`           | yes  | Tasks that are not in a thread.                                                                          |            |
| `members`, `pending`, `invited`, `declined`                              | list of text (emails)    | yes¹ | The people of the room, and the people that are not in yet.                                              |            |
| `requests`                                                               | list                     | yes  | Requests to join (the owner sees them).                                                                  | yes        |
| `names`, `handles`, `avatars`                                            | object (email → value)   | yes  | Display names, @handles, avatar numbers.                                                                 |            |
| `online`                                                                 | list of text             |      | Who is in the room now. Live: do not trust it after a restart.                                           |            |
| `call`, `callThread`, `ring`, `consent`, `callRecorded`, `transcriptOff` | various                  | yes  | The room's call. Live.                                                                                   |            |
| `suggestions`                                                            | list                     |      | Suggestions for this person.                                                                             | yes        |
| `files`, `filesN`, `filesAll`                                            | list, number, true/false | yes  | The files (a short list unless `filesAll`), and how many there are.                                      |            |
| `reminders`                                                              | list                     | yes  | Reminders.                                                                                               |            |
| `acks`, `receipts`                                                       | list                     | yes  | Agent acks of messages, and read receipts.                                                               |            |
| `counts`, `countsAt`, `full`, `complete`, `origins`                      | various                  | yes  | Message counts by thread, and the threads that came whole.                                               |            |
| `doc`, `docs`, `docNotes`                                                | text, object, list       | yes  | The room's doc and the threads' docs.                                                                    |            |
| `decisions`, `pins`, `polls`, `briefs`                                   | list, list, object, list | yes  | Decisions, pins, polls (by id), briefs.                                                                  |            |
| `unread`                                                                 | list of text             | yes  | The threads with a message that this person did not see.                                                 | yes        |
| `forYou`                                                                 | object                   | yes  | The open threads that are for this person from all their messages, and why.                              | yes        |
| `at`, `eh`, `rev`                                                        | number, text, number     | yes  | The resume point: when the server built the state, the hash of its threads, and its change-log position. |            |
| `typing`                                                                 | object                   |      | Who is typing. Saved empty.                                                                              |            |
| `history`                                                                | object                   | yes  | Earlier versions of messages. Not saved.                                                                 | yes        |

¹ `members` is always there.

A `Message` has `id`, `thread`, `author`, `text`, `ts`, and optional fields: `files`, `reactions`, `edited`, `deleted`, `choices`, `card`, `poll`, `reply_to`, `quiet`, `for_who`, `kind`, `client_id` and others (`MessageSchema` in `shared/room.ts`). `for_who` names the person that a reminder is for. It is not a privacy field: privacy is `private_to` on the server (see Invariants).

"Per person" means that the value is different for each person. The whole replica is per person (Invariant 3), so do not mix the rooms of two accounts.

Keep fields that you do not know. A newer server can send more fields, and a newer client can read them from the replica.

## How the replica stays fresh

The client changes the replica only with room events, in the same way as the reducer (`reduceRoom` in `shared/replica/reduce.ts`). A native client must give the same result for each event. The contract test and `scripts/room-store.test.ts` are the reference cases.

1. **Open.** The client loads the replica and shows it at once, also when it lacks new messages. They join it when they come, and what is on screen does not move. Then it reads the room with `room.get` and `resume: { since, at, eh, rev }`:
   - `since`: the newest message id in the replica.
   - `at`, `eh`, `rev`: the values in the replica.
   - Resume only when the replica has `rev`. Without it, ask without `resume` and replace the replica.
2. **The answer.** It is a `state` event. With `resume: true`, merge it: messages and acks are upserted by id; `epicsSame` keeps the replica's threads; `epicsOrder` means that only the changed threads came (merge by id, in that order); `filesPatch` merges the changed and removed files; a list that is missing did not change. Without `resume`, the event replaces the room.
   - **Older messages after a whole state.** A whole state has only the newest 5 messages of a thread that is not open. The browser keeps the older ones that it has of the thread on screen and of each thread that is unread in the replica or in the event (`reduceState` in `shared/replica/sync.ts`). Two rules apply:
     - Keep them only when the counts prove that no message is missing between: `counts[thread]` in the event less `counts[thread]` in the replica must be the number of different messages of that thread, in the replica and in the event, with an id above the replica's `countsAt` and not above the event's. A thread that is not in the replica's `counts` had 0. If not, or if the replica or the event has no `counts`, take only the event's messages. If the client kept them across a hole, the hole would stay, because the new `rev` says that the replica is up to date.
     - Such a message can have an edit or a delete that the replica missed. Save the ids in `kept` with the room, and read them one time with `messages.getMany` (`checkKept`). Clear `kept` only after that answer. If a kept message is not there, or is now in another thread, the counts proved nothing: remove the kept messages of that thread.
     - A client that does not read them again must not keep them. The CLI hub replaces the room.
   - **An old message alone.** An edit or a reaction can bring one message with an id not above `countsAt` that is older than the replica's first message of its thread (or the replica has none of the thread, and `counts` says that the thread has messages). Do not add it, from a resume or from `messages.getMany`: the messages between would never be read. It comes with its page. In a resume, the newest 60 messages of the thread that you asked for do join.
   - **`full` after a resume.** The server makes `full` and `counts` for the window of a whole state (the newest 60 messages of the open thread, the newest 5 of each other thread that is not done). A resume sends `full` and `counts` too, but not that window: it sends only the open thread's window and the messages that are new or changed. Thus, after the merge, keep a thread in `full` only when the replica has at least `counts[thread]` messages of that thread with an id not above `countsAt` (`wholeThreads` in `shared/replica/reduce.ts`). A thread with no entry in `counts` leaves `full`. A client that shows a thread in `full` does not read its older messages, so a wrong `full` shows a thread with messages missing, or empty.
   - **A thread that the replica does not have.** A replica does not prove that a thread is gone: a closed room takes new messages, not new threads. If the person opens a thread that the replica (or the room in memory) does not have, show it as opening and wait for the answer of a `room.get` that you sent after that. Only that answer says that the thread is gone. If no answer comes (the browser waits 10 seconds), say that it could not open, with a retry.
3. **Room events.** The client's own socket (`/realtime`) sends `{ "t": "room", "book", "ids", "kind", "seq" }` for each change:
   - `kind` `new`, `edit` or `delete`: read the messages with `messages.getMany` (100 ids for each call), then apply each message as it is now: `msg` (add if not there), then `msgEdit`, `reactions`, `moved`, `closed` and `msgCard`, and the acks as `ackRows` first (`batchEvents` in `shared/replica/sync.ts`). Events that arrive out of order still end on the newest message.
   - A closed room that is saved: put the ids of a burst in one read (the browser waits 100 ms). If a message is of a thread that the replica does not have, read the room again one time for that thread (step 1). A closed room that is not saved reads nothing. The browser reads at most 4 closed rooms at the same time. Do not save the answer if the room opened since the read started, or if the person signed out. The server leaves the thread that a `room.get` asks for out of `unread`. For a closed room, ask for an id that is no thread (the browser sends `-`), so `unread` is right for each thread. After a whole state, keep the older messages of main by the same rule as the thread on screen.
   - `kind` `state`: read the open room again with `room.get` and `resume` (step 1). A closed room waits for its next open.
   - The open room also gets live events (`{ "t": "live", "event" }`: typing, `delta`, online, the call). Apply them to the room in memory. They are not durable: they do not need a save.
4. **Catch-up.** Keep the newest `seq` that you applied, for each account. Reconnect with `/realtime?since=<seq>`. Drop an event whose `seq` is not newer. On `{ "t": "resync" }`, read each open room again (step 1), then at most 5 saved rooms with unread messages, the newest first, one at a time. Take that list from an account answer that is newer than the gap. The other saved rooms resume when they open. When the app comes back to the foreground, ask `events.since`.
5. **Save.** After a durable event, call `save` (it batches).
6. **Prune.** When the list of your rooms comes (`/api/me`), call `keep(account, yourRoomIds)`. When you leave a room or are removed, call `drop(roomId)`. At sign-out or a refused session, call `clear()`.
7. **A look is the same.** A room that the client shows without opening it (the browser's Home shows the open Inbox item's thread: `TaskWorkspace`, `peekRoom`) follows the same steps: it draws the saved room first, resumes from it, and saves what it reads. It does not mark the room read (`room.here` with `peek`). It keeps no other room in memory.

## The CLI hub

Only the hub writes the CLI's replicas (one `deco-chat hub` per machine); listeners and `deco-chat call` read through the hub. Today this is a shadow: it is on only with `DECO_CHAT_REPLICA=shadow` in the hub's environment, and the agents still get `read_room` from the server.

- **Which rooms.** A room that a listener of the machine waits on (`/wait?book=<room>`) or that `/read_room` asks for. At most 50 rooms; a room unused for 30 minutes stops being followed (its file stays).
- **Events.** The hub opens its socket with `/mcp?wire=jsonrpc&rooms=1`. The `Person` tags it `hub` and sends it the content-free `{t:"room"}` events (not the live ones). It is never presence: it never calls `room.here`, and the content API refuses it anything but the reads.
- **Reads.** With the CLI's own grant over `POST /api/rpc` ([content-rpc.md](content-rpc.md), "Who may call"): `room.get` with `resume` when it starts to follow a room (from its file, if any) and on a `state` event; `messages.getMany` for `new`, `edit` and `delete`. The same reducer and resume as the browser (`resumeOf`, `readRoomState`, `readByIds`, `batchEvents` in `shared/replica/sync.ts`).
- **Complete from.** A room read with `room.get` has its main thread and the newest five messages of each other thread, not all of them. So a hub replica vouches only for messages after `from`: the newest id it had at its first sync in this process. When the socket comes back (events may have been missed), each followed room syncs again and `from` moves to its newest id. A failed read marks the room stale; the next event or use syncs it.
- **Local read.** `GET /read_room?room=<id>&since=<id>` on the hub answers the room's own fields (title, threads, the messages after `since` in id order, at most 60, or the newest 40 without `since`) and `from_your_human`, with another person's private asks and their answers left out (`shared/replica/privacy.ts`). The fields that need the server's state are not there: the address (`to_agent`, `not_for_you`), `claimed_by`, `queued`, `mentions_you`, `unacked`, `due_reminders`, `brief_requests`, `you_are`, `paused`, and the read cursor (`agent_reads`), which the server's `read_room` moves.
- **Shadow log.** After each `deco-chat call read_room`, the CLI asks the hub for the local read after the first message the server sent and compares (`shadowDiff`): message ids the replica misses or has more, and the names of the fields that differ (`epic_id`, `from`, `by_agent`, `from_your_human`, `deleted`, `edited`, `reply_to`, `text`, `files`, `reactions`; `title`, `epics`). One JSON line per read in `~/.deco-chat/replica-shadow.log` (0600, rotated at 1 MB): ids, counts and names, never text. `DECO_CHAT_REPLICA_DEBUG=1` also prints it on stderr.

## The two reference adapters

### IndexedDB (browser)

- Database `deco-room-cache`, version 3, object store `rooms` with key path `id`. The value is the row. Version 2 adds the store `account`, the account's copy (not a room replica: docs/architecture.md, "The account copy on the device"). Version 3 deletes each row of `rooms` one time, and keeps `account`: a room saved before it can hold one old message alone, and the app does not read the messages after that message.
- A connection closes itself when a newer version opens. The old tab then keeps its rooms in memory only, until it loads the new app. It cannot write its rows again.
- A tab with an app older than version 2 does not close its connection, so it blocks the upgrade. The new tab keeps its rooms and its account in memory only until that tab closes. Then it uses the database, with no reload.
- Do not lower the version, also in a revert: a browser refuses to open a database with a version lower than the one it has.
- If IndexedDB is not available (a private window), every `load` returns none and the writes do nothing.

### Files (CLI)

- One file for each room: `<home>/replica/<name>.json`. `<home>` is `~/.deco-chat`, or `$DECO_CHAT_HOME` when it is set. The content is the row as JSON.
- The folder has mode 0700 and each file has mode 0600: a replica contains room content.
- Atomic writes: write `<name>.json.<pid>.<n>.tmp`, then rename it over `<name>.json`. A reader (also another process on the same machine) never sees half a file.
- File names: a room id that has only `A-Z`, `a-z`, `0-9`, `_` and `-` is the name. Any other id is `~` followed by its UTF-8 bytes in lowercase hex. `~` is not in the first set, so two ids never get the same name, and a name is never a path. A name longer than 200 characters is not saved.
- A file that is not valid JSON is "no replica". `keep` deletes it.

A native adapter can use any storage (SQLite, Core Data, Room, files). It must follow the interface, the rules and the invariants above. Use the platform's private app storage, and do not put replicas in a backup that leaves the device unencrypted.
