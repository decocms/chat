# The local message mirror

The local message mirror is one SQLite file for each account. It holds the rooms of the signed-in person for the last 90 days. An agent, a script or the desktop app reads it, and a repeated read costs no server reads. The CLI hub keeps it fresh. It reads only what changed.

It is a room replica (see [replica.md](replica.md)) with more messages and SQL. All the invariants of the replica apply.

| Part                                      | Reference code                                              |
| ----------------------------------------- | ----------------------------------------------------------- |
| The file, the schema, writes, SQL, search | [`cli/mirrorDb.ts`](../cli/mirrorDb.ts)                     |
| The sync (fill, resume, events, rounds)   | [`cli/mirror.ts`](../cli/mirror.ts)                         |
| Tests                                     | [`cli/mirror.test.ts`](../cli/mirror.test.ts)               |
| The measure                               | [`scripts/mirror-measure.ts`](../scripts/mirror-measure.ts) |

## Use it

| Command                                              | What it does                                                                                                                                                          |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deco-chat mirror on`                                | Turns the mirror on for this machine (the file `~/.deco-chat/mirror-on`) and starts the hub again with it. `DECO_CHAT_MIRROR=1` does the same.                        |
| `deco-chat mirror sync [--history]`                  | Adds the rooms of your Inbox (the 50 with the newest activity) and runs a round now. The hub goes on with the rest by itself. `--history`: all messages, not 90 days. |
| `deco-chat mirror status`                            | The file, its size, how many rooms and messages, and whether the hub keeps it live.                                                                                   |
| `deco-chat mirror off`                               | Turns it off and deletes the file.                                                                                                                                    |
| `deco-chat sql "SELECT …"`                           | One read-only query. It prints one JSON line for each row.                                                                                                            |
| `deco-chat call search '{"query":"…"}' --local`      | The search of the server, answered from the mirror. Put `--local` at the end, or set `DECO_CHAT_MIRROR_READS=local`.                                                  |
| `deco-chat call read_room '{"room_id":"…"}' --local` | A local read of the room (see "read_room" below). If the room is not fresh in the mirror, the CLI asks the server.                                                    |

The mirror is off by default. Gui decides when it is on for all people.

## Invariants

1. **The server is the truth.** The mirror only reads, over the content API with the CLI's grant (`POST /api/rpc`, [content-rpc.md](content-rpc.md)). It never writes to the server. A write goes to the server with a tool or a command.
2. **One writer.** Only the hub writes the file. `deco-chat sql`, the local reads and the desktop app open it read-only.
3. **One account for each file.** The file name has the account. The file has the account in `meta`. If the account in `meta` is not the signed-in account, the hub deletes the file and makes it again. `deco-chat logout`, a login as another account and `deco-chat mirror off` delete every mirror file.
4. **Private messages stay private.** The server never sends a message with `private_to` another person. It answers that id as `missing`, and the mirror deletes that id. The mirror also never stores another person's Claude's ask, or a reply to one (`privateAskForOther`, [`shared/replica/privacy.ts`](../shared/replica/privacy.ts)).
5. **Lost access.** When the server answers "not a member" (`-32001`) for a room, the mirror deletes the room and all its rows.
6. **The cutoff.** The mirror keeps messages of the last 90 days only. Each sync deletes the messages that are older. `--history` keeps all (the key `days` = `all` in `meta`).

## How the sync finds what changed

All the reads are the reads of the room replica: `room.get` with `resume`, and `messages.getMany`. The reducer is `reduceRoom` ([`shared/replica/reduce.ts`](../shared/replica/reduce.ts)).

1. **Room events (live).** The hub opens its socket with `rooms=1`. The server sends `{t:"room", book, ids, kind, seq}` for each change in each room of the person. For `new`, `edit` and `delete`, the hub reads those ids with `messages.getMany` and writes the messages as the server has them now. An id in `missing` is deleted. For `state`, it reads `room.get` with `resume`. The file has the change in less than one second (measured: 0.3 s from the command to a row that `deco-chat sql` can read, including the start of Node).
2. **Catch-up.** The hub keeps the newest `seq` in `meta`. When the socket opens again, it asks `events.since(seq)`. The Person keeps the last 200 room events. If the log has them all, the hub applies them as room events. If not (`reset`), every room must prove again that it is whole (`live` = 0).
3. **Resume.** For a room with a cursor, `room.get` with `resume` (`since`, `at`, `eh`, `rev`) answers the messages that are new or changed since `rev` (edits, deletes and reactions too) and the lists that changed.
4. **A whole state.** The server answers a whole state when the resume is older than 6 hours or when more than 200 rows changed (`RESUME_MAX_AGE_MS`, `RESUME_MAX_ROWS` in `src/book.ts`). If the room is `live` (the hub heard every event since the last sync), the lists of the state are enough. If not, the hub reads the room again (a refill), because no answer contains an edit that happened in the gap.
5. **Fill.** `room.get` for the room's own fields, then `messages.getMany` by id ranges, from the newest id down to the cutoff: 2000 ids for each HTTP request (20 calls of 100). One request reads the membership once in D1, for all the threads of the room. Each range is written at once, with the next id to read in `rooms.fill_next`. Thus a fill that stops (the round's budget, a 429, the hub stops) continues from there in the next round, and a room larger than one round fills over several rounds. A refill corrects the rows range by range: an id in `missing` is deleted. During a fill, room events of that room still write their messages.

### Rounds and limits

- A round syncs each room that needs it: a new room, a room with a fill in progress, a room that is not `live`, and the rooms that `mirror sync` names. The hub runs a round 2 seconds after a new room or a gap, and every 5 minutes. A round with nothing to do makes no request.
- **The first fill goes on by itself.** While a round leaves rooms (its budget, or a 429), the next round starts 20 seconds after it ends (`MIRROR_PACE_MS`): at most 40 requests every 20 seconds, about 120 a minute. The rooms to fill that have no row yet are in `meta.pending`, so a new hub goes on with them. A room that failed for another reason waits for the 5-minute round.
- At most 4 rooms at the same time (`MIRROR_PARALLEL`). At most 40 HTTP requests in a round (`MIRROR_ROUND_BUDGET`). The other rooms wait for the next round. A live event is always read: it is one small request.
- On HTTP 429, the round stops, and no request goes out until `retry-after` (10 to 300 seconds). A failed read sets `live` = 0 for that room, and the next round syncs it.
- A thread's doc comes only with a `room.get` of that thread. The mirror keeps the doc that it has until a newer one comes. The room's doc comes with each state.
- The room list comes from the `inbox` tool: the 50 rooms with the newest activity, not archived. Other rooms come in when a room event names them.

## The file

`<home>/mirror-<account>.sqlite`. `<home>` is `~/.deco-chat`, or `$DECO_CHAT_HOME`. In `<account>`, each character that is not `a-z`, `0-9`, `.`, `_`, `@`, `+` or `-` is `_`, and the letters are lowercase. The file, `-wal` and `-shm` have mode 0600.

- **WAL** (`journal_mode = WAL`). A reader never blocks the hub, and it sees one consistent snapshot for each transaction. A reader must be able to read `-shm` (same folder). After each round the hub checkpoints the WAL, and `journal_size_limit` (8 MB) makes it small again.
- Each write is one transaction (`BEGIN IMMEDIATE`). A reader never sees half a sync.
- **Driver.** Node's built-in `node:sqlite` (Node 22.5 or later, with FTS5). Under Bun, `bun:sqlite`. No native dependency. On an older Node there is no mirror: `mirror status` shows `file: null`, and `sql` says so. `node:sqlite` prints an ExperimentalWarning on Node 22; the CLI keeps it off stderr.

### Schema (version 2)

Keep it stable: a Rust reader (the desktop app, `rusqlite`) reads these tables. A change that removes or renames a column needs a new `schema_version` and a change in this document. A new column is compatible. When the hub opens a file of another `schema_version`, it deletes the file and fills a new one (the mirror is a cache). A reader must check `schema_version` and read nothing from a version that it does not know.

Version 2 (from CLI 1.10.234) stores each value once: `messages.json` has only the fields that have no column, `messages.search` is NULL when it is the same as `text`, and `rooms.state` has no threads, tasks, docs or origins. On real data (48 427 messages) this is 1.6 kB for each message, not 2.9 kB, and the WAL no longer grows without limit.

**`meta`** (`key` TEXT PRIMARY KEY, `value` TEXT)

| key              | value                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `account`        | The email of the account. A reader checks it against the signed-in account.                                |
| `schema_version` | `2`.                                                                                                       |
| `fts`            | `1` when the FTS5 tables exist.                                                                            |
| `seq`            | The newest room event `seq` that the hub applied.                                                          |
| `hub_live_at`    | Milliseconds (UTC) of the hub's last beat while its socket hears every event (each minute). `0`: not live. |
| `pending`        | JSON list of room ids to fill that have no row yet.                                                        |
| `days`           | `all` after `mirror sync --history`. Missing: 90.                                                          |

**`rooms`**: one row for each room.

| column            | type                   | meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | TEXT PK                | The room id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `title`           | TEXT                   | The title (a DM: the other person).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `dm`              | INTEGER                | 1 for a DM.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `archived`        | INTEGER                | 1 when archived.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `doc`             | TEXT                   | The room's doc (markdown).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `state`           | TEXT                   | JSON: the `Room` ([replica.md](replica.md), "The Room shape") without `messages`, `typing`, `online`, `acks`, `receipts`, `history`, `kept`, `full`, and without what has its own table or column: `epics` and `roomTasks` (the tables `threads` and `tasks`), `docs` (`threads.doc`), `doc` (`rooms.doc`). No `origins`: a room view reads them from the server. It has `book`, `members`, `names`, `handles`, `avatars`, `files`, `pins`, `decisions`, `polls`, `reminders`, `counts` and the others. Keep the fields that you do not know. |
| `rev`, `at`, `eh` | INTEGER, INTEGER, TEXT | The resume point of the last state.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `newest_id`       | INTEGER                | The newest message id in the mirror.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `from_ts`         | INTEGER                | The mirror has every message of the room with `ts >= from_ts` (ms, UTC). 0: all history.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `filled_at`       | INTEGER                | When the last fill ended. NULL: not filled (do not trust the messages of this room).                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `fill_next`       | INTEGER                | A fill in progress: the next message id to read, going down. NULL: no fill in progress.                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `synced_at`       | INTEGER                | When the last read of this room ended.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `live`            | INTEGER                | 1: since the last sync, the hub heard every event of this room. Trust it only while `meta.hub_live_at` is less than 2 minutes old.                                                                                                                                                                                                                                                                                                                                                                                                            |

**`threads`**: the threads (epics) of each room, in the room's order. PRIMARY KEY (`room_id`, `id`).

| column                                                           | meaning                                                              |
| ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| `room_id`, `id`, `title`                                         | The thread.                                                          |
| `status`, `owner`, `done`, `parent`, `pinned`, `created`, `last` | As in `Epic` (`shared/room.ts`). `done`, `pinned`: 0 or 1.           |
| `position`                                                       | The order in the room's list (0 first).                              |
| `doc`                                                            | The thread's doc (markdown), or NULL when the mirror did not get it. |
| `json`                                                           | The `Epic` as JSON, without `tasks` and without null fields.         |

**`tasks`**: PRIMARY KEY (`room_id`, `thread_id`, `id`). `thread_id` is `main` for a task of the room (`roomTasks`). Columns: `title`, `status`, `done` (0 or 1), `owner`, `due`, `position`, `json` (the whole `Task`).

**`messages`**: PRIMARY KEY (`room_id`, `id`). Indexes: (`room_id`, `thread`, `id`) and (`ts`).

| column                    | meaning                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `room_id`, `id`, `thread` | The message, and its thread (`main` or an epic id).                                                                                                                                                                                                                                                                                                                                                        |
| `author`                  | The author's email (`ai` for @vibe).                                                                                                                                                                                                                                                                                                                                                                       |
| `kind`                    | `agent` for an agent's message, or NULL.                                                                                                                                                                                                                                                                                                                                                                   |
| `agent_id`                | The agent (`a_…`) that posted it, or NULL.                                                                                                                                                                                                                                                                                                                                                                 |
| `ts`                      | When it was sent (ms, UTC).                                                                                                                                                                                                                                                                                                                                                                                |
| `text`                    | The stored markdown, as the server sends it (mention links included). "" when deleted.                                                                                                                                                                                                                                                                                                                     |
| `search`                  | `text` read flat (`searchableText`): links as their labels, no URLs. NULL when it is the same as `text` (no link). FTS indexes `coalesce(search, text)`.                                                                                                                                                                                                                                                   |
| `edited`, `deleted`       | When it was edited or deleted (ms), or NULL. A deleted message keeps its row, with no text.                                                                                                                                                                                                                                                                                                                |
| `reply_to`                | The id of the message it answers, or NULL.                                                                                                                                                                                                                                                                                                                                                                 |
| `reactions`               | JSON: emoji → list of who (emails; `<email>#agent` = that person's Claude), or NULL.                                                                                                                                                                                                                                                                                                                       |
| `files`                   | JSON: the attachments (`AttachmentSchema`), or NULL.                                                                                                                                                                                                                                                                                                                                                       |
| `json`                    | JSON: only the fields of the `Message` that have no column (card, poll, choices, via, agent_name, agent_kind, refs, sent_via…), without null fields and without `client_id`. The message = this object plus the columns (`rowMessage` in `cli/mirrorDb.ts`): `id`, `thread`, `author`, `ts`, `text`, and `kind`, `agent_id`, `edited`, `deleted`, `reply_to`, `reactions`, `files` when they are not NULL. |

**FTS5** (when `meta.fts` is `1`), tokenizer `unicode61 remove_diacritics 2`:

- `messages_fts(search)`, external content of the view `messages_search` (`mrow` = `messages.rowid`, `search` = `coalesce(search, text)`). Example: `SELECT m.* FROM messages_fts JOIN messages m ON m.rowid = messages_fts.rowid WHERE messages_fts MATCH '"reuniao"*'`.
- `threads_fts(title, doc)`, external content of `threads`.

Triggers keep both up to date. A reader does not write to them.

## read_room and search

- **search** `--local` answers with the same fields as the server's search, and `source: "mirror"`. Every word must match (a prefix match, accents ignored). It sees only what the mirror has: the last 90 days and the mirrored rooms.
- **read_room** `--local` answers only when the room is fresh: it is `live` and the hub is live, or it synced less than 10 minutes ago. It has the fields of the hub's local read (`localRead` in [`cli/replicaRead.ts`](../cli/replicaRead.ts)): title, threads, messages, `from_your_human`, with another person's private asks left out. It does not have the fields that need the server's state (the address, claims, queued agents, acks, reminders, briefs), and it does not move the read cursor. Thus the agents' `read_room` stays the server's. Without `--local` nothing changes.
- **Shadow.** When the mirror file exists, after each server `read_room` the CLI makes the same read from the mirror and compares it (`shadowDiff`). One JSON line for each read goes to `~/.deco-chat/mirror-shadow.log` (0600, rotated at 1 MB): ids, counts and field names, never text.

## Measure

`bun scripts/mirror-measure.ts [origin] [--rooms N] [--messages M]` runs against local development only (it refuses any origin that is not loopback). It makes a new test person with N rooms of M messages in three threads. Then it runs "read every room" two times with the server reads of today (`room.get` and `messages.list` pages of 100 for each thread), and with the mirror: a fill, a round with no hub (a `room.get` resume for each room), and the hub's path (the room events from `events.since`, then `messages.getMany`). Between the runs it adds a message, edits one and deletes one in 3 rooms. At the end it compares every message of the mirror with the server. The D1 reads are an estimate: 1 for each request (membership), and 7 more for each `room.get` (`Book.roomSnapshot`).

Result on 2027-01-02, local development, 20 rooms × 500 messages (10 043 messages):

| Run                                      | HTTP requests | JSON-RPC calls | Rows   | D1 reads (est.) | Time   |
| ---------------------------------------- | ------------- | -------------- | ------ | --------------- | ------ |
| Today, first analysis                    | 140           | 140            | 10 040 | 280             | 1.2 s  |
| Today, second analysis                   | 140           | 140            | 10 043 | 280             | 1.0 s  |
| Mirror, first fill                       | 40            | 140            | 10 043 | 180             | 0.65 s |
| Mirror, second analysis, no hub (resume) | 20            | 20             | 6      | 160             | 0.34 s |
| Mirror, second analysis, with the hub    | 7             | 7              | 6      | 7               | 0.03 s |
| The analysis itself (SQL on the file)    | 0             | 0              | 0      | 0               | 2 ms   |

The mirror was equal to the server (10 049 messages, text, edits and deletes). The file was 11.2 MB with schema 1. Schema 2 on real data: see "Schema".
