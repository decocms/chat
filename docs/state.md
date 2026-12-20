# One state module for the frontend (design)

Status: proposal (Gimenes, deco.chat df22340d msg 3944). Nothing in this document is built yet. The audit part ("What the app has today") describes `main` at `8706a9a`.

Gimenes asked for one data structure for the list and the room: a copy of the server's state on the device, and one module for the optimistic changes, so that the state and the optimistic state agree in every view. His rule: "Nada deveria usar componentes diferentes nem lógica diferente. Kiss" (msg 3748).

## Summary

- Today the app has one **room** replica (`shared/replica/`, saved in IndexedDB) and one optimistic **primitive** (`web/features/optimistic/index.ts`). It has no **account** replica and no single module for the optimistic state.
- The lists, the badges and the order come from `/api/me` and `/api/inbox/threads`. They are kept in memory only, in four stores. About 110 call sites derive the same facts with different code. The audit found 9 places where two views can disagree.
- The proposal: one module, `web/features/state/`, with a pure core in `shared/state/`. It keeps the server's copies (account and open room), saves the account copy in IndexedDB, and draws one overlay of intents over them. Every view reads facts from it. No server change is necessary.
- The migration is 8 small pull requests. Each one moves a set of views to the module and deletes the old path.

## What the app has today

### Does IndexedDB keep a copy of the server's state?

Only of the rooms that you opened on this device. It does not keep the account state.

| Storage                                        | What it keeps                                                                                                                                                                         | When the app reads it                                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| IndexedDB `deco-room-cache`, store `rooms`     | One row for each room that you opened here: the Book's `state` (`Room`) with the newest 400 messages, threads, `unread`, `forYou`, receipts. 7-day expiry. ([replica.md](replica.md)) | When that room opens (`root-room/session.ts` `open`, at most 300 ms). A `/realtime` message notice for a saved room that is not open updates the row. |
| localStorage `vb:outbox:[account,room,thread]` | Messages that you sent and the server did not confirm (`composer/outbox.ts`).                                                                                                         | When the composer of that thread starts.                                                                                                              |
| localStorage `vb:draft:[account,room,thread]`  | Unsent composer text (`composer/draftStore.ts`).                                                                                                                                      | When the composer starts, and for the draft lines of the lists.                                                                                       |
| localStorage `deco-realtime-seq:<account>`     | The newest `/realtime` event applied (`ws-me-dataflow/dataflow.ts:173`).                                                                                                              | When `/realtime` opens (`?since=`).                                                                                                                   |
| localStorage, other keys                       | View preferences only (theme, open folders, chips, the data flow flag, a dismissed deploy card).                                                                                      | At start.                                                                                                                                             |
| Memory only                                    | `/api/me` (rooms, DMs, `read_id`, `last_*_id`, waits, `counts`), the Inbox's threads (`/api/inbox/threads`), presence, the order of every list.                                       | A reload draws the lists and the badges only after `/api/me` answers. The server keeps its own copy of `/api/me` in the `Person` DO, not the browser. |

Thus the thread list, the Home, the rail, the phone's tabs and the badges do not come from a replica on the device. They come from `/api/me` and `/api/inbox/threads` in memory, and each view derives its own facts from them.

### The sources of state

| Source                   | Where                                                       | Who writes it                                                                               | Who reads it                                                      | How it follows the server                                                                       |
| ------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `/api/me` copy           | `home/personal.ts` `state.me`                               | `readMe` (on start, on a `me` poke + 600 ms, on `ensure`, after an action)                  | almost every view (rail, Home, DM list, Inbox, tabs, room header) | Replaced at each read. Waits and counts go through `optimisticWaits` first.                     |
| Read points of rooms     | `personal.ts` `state.seen`                                  | `application/services.ts:350-352` (each `state`/`msg` of the open room), `rooms/session.ts` | 19 call sites (`unread`, `roomHasUnread`, `unreadDms`)            | Never confirmed. It only grows. A refused "Marcar como lido" rolls it back (`unsee`).           |
| Recent activity          | `personal.ts` `state.activity` and `withActivity`           | `alerted`, `sent`                                                                           | Inbox order, DM order (`updated_at`)                              | A 30 s timer (`ACTIVITY_MS`).                                                                   |
| Thread dismissals        | `personal.ts` `threadDismissals`                            | `application/inbox.ts:385-430`                                                              | `threadInbox.ts`, `room-sidebar/inbox.ts`, `RoomScene`            | Dropped when the row's `follow_revision` is newer.                                              |
| Inbox threads (global)   | `application/inbox.ts` (instance in `AppShell.svelte:144`)  | `/api/inbox/threads`, again 2 s after the waits change                                      | `InboxNav`, `HomeInbox`, `HomePanel`, `HomeDesk`                  | Read again. A local `done` set (`inbox.ts:73`) is never confirmed.                              |
| Inbox threads (one room) | a second instance in `room-shell/RoomScene.svelte:228`      | the same endpoint with `room=`                                                              | the room sidebar's "Pra você"                                     | The same, but a separate copy.                                                                  |
| Pinned threads           | `application/pinnedThreads.ts`                              | the same endpoint with `via=pins`, 30 s cache                                               | `PinnedRooms`                                                     | No activity, no dismissals, no `done`.                                                          |
| The open room            | `root-room/session.ts` (`Room`, `shared/replica/reduce.ts`) | `room.get`, `/realtime` notices and live events                                             | the chat, the room sidebar (`Room.unread`, `forYou`)              | The room replica ([replica.md](replica.md)). `readThread` removes the thread on screen at once. |
| Presence                 | `personal.ts` `state.online`, `Room.online`                 | `/realtime` `presence`, the room's `online`                                                 | DM rows, the room                                                 | Live only.                                                                                      |
| Outbox and drafts        | `composer/drafts.ts`, `outbox.ts`, `draftStore.ts`          | the composer                                                                                | the chat, the draft lines, the thread order (`drafts.sending`)    | An echo with the same `client_id`, else "Não enviada".                                          |

The server keeps one truth for each person and conversation: `thread_reads` (`last_id`, `ping_id`) and `human_reads` in the `Book`. It writes a projection to D1 (`waits` with `u<thread>`, `for_you`), and `/api/me` counts that projection. The open room gets the Book's own copy (`Room.unread`). Thus the app gets the same fact on two channels, at two different times.

### The optimistic layers

The audit found 27 layers that change the screen before the server answers. 10 use the shared primitive (`createOverlay`, `createAction`, `transaction`). The outbox uses part of it. 16 have their own rules.

| Fact                      | Layers that change it                                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Waits and red numbers     | `optimisticWaits.hide` and `hideUnread` (5 writers), `arrive` (alerts), the Inbox's `done` set, `threadDismissals`, the composer's `doneHere` (5 s undo) |
| A room is read            | `personal.seen`, `hideUnread`, the rooms session's `read` (three layers for one "Marcar como lido")                                                      |
| A thread is done          | `RoomMutations` (`epic.status`), `ThreadCards` `doneDraws`, the Inbox's `done` set (`threadDone` API), `doneAction`                                      |
| Order and recency         | `personal` `activity` (`sent`, `alerted`) and `drafts.sending`                                                                                           |
| Room title, star, rail    | `roomMeta`, `starred`, the rail's `localShape`, each also tracked by the rooms session's `createAction`                                                  |
| A thread exists           | `pendingEpics` (create), `RoomMutations` (kill), `threadUndo` (no overlay)                                                                               |
| Reactions, polls, answers | `optimisticReactions`, `chat-interactive`, the poll action (all on the primitive, all on the room replica)                                               |

`optimisticWaits` has no `confirmed` predicate. It ends only with a `/api/me` read that began after the answer, or after `CONFIRM_MS` (10 s).

### Where two views derive one fact differently

About 41 files read this state. 17 of them read more than one family of sources. The call sites: the needs-you helpers (`countsOf`, `needsYouHere`, `inboxNeedsYou`, `totalNeedsYou`, `roomNeedsYou`, `threadNeedsYou`, `tabNeedsYou`) 40; the Home helpers (`unread`, `unreadCount`, `roomHasUnread`, `unreadDms`, `chatList`, `chatListOf`, `roomStatus`, `orderedRooms`) 23; the thread rows and the order (`threadInboxRows`, `followedThreadRows`, `conversationOrder`) 9; `state.seen` 19; `activity`, dismissals, `Room.unread`, `Room.forYou`, raw `read_id` about 19. That is about 110 call sites.

| #   | Fact                      | View A                                                                                                          | View B                                                                                                | How they disagree                                                                                         |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 1   | The Inbox's number        | the cube and the phone's Threads tab (`inboxNeedsYou`, `waits/model.ts:52`)                                     | the Inbox's rows (`threadInboxRows`, `application/threadInbox.ts`)                                    | The number counts dismissed, done, smart-Inbox and not-loaded threads. The list does not show them.       |
| 2   | The total                 | the app badge, the title, the favicon (`totalNeedsYou`)                                                         | the phone's Inbox tab (`tabNeedsYou().inbox`, skips the smart Inbox's main)                           | The smart Inbox's main is in one and not in the other.                                                    |
| 3   | A thread is bold          | the room sidebar (`Room.unread`, `room-sidebar/inbox.ts:171`)                                                   | the Inbox (`strong` = `threadNeedsYou > 0`, `threadInbox.ts:218`)                                     | A thread unread but not for you is bold in one, plain in the other. The two sources come on two channels. |
| 4   | The order of threads      | the room sidebar (`at` from messages and `epic.last`)                                                           | the Inbox (`item.ts` + `activity`), `HomeDesk` (the order of `threadInboxRows`, without unread first) | Three orders. "Done opens the next one" can open a row that is not the next one on screen.                |
| 5   | The pinned rooms' threads | `PinnedRooms` (its own store, no activity, no dismissals, no `done`)                                            | the Inbox (`followedThreadRows`)                                                                      | A thread dismissed, done or bumped a moment ago shows in one list only.                                   |
| 6   | Read point                | the rail and the DMs (`max(read_id, seen)`, `home/model.ts:333`)                                                | the unread line (`read_id` only, `chat-viewport/controller.ts:440`), the sidebar (`receipts.read`)    | The rail's dot, the line's count and the row can each say something different.                            |
| 7   | Read while hidden         | the app (`readThread` at `root-room/session.ts:254`, `readNow` at `:399`, `personal.seen` at `services.ts:350`) | the server (`room.here` with `visible: false` reads nothing, #1502)                                   | A hidden tab draws the thread read. The server, the other devices and the next `/api/me` say unread.      |
| 8   | A DM is unread            | `DmNav` and `ConversationRow` (`dmInbox`: any wait makes it bold)                                               | `ChatList`, `unreadDms` (`updated_at` order, other count rule, own-DM rule)                           | Bold without the unread order. The rail's number is not the row's number.                                 |
| 9   | A room "has something"    | `RoomMenu`, `FolderMenu` (`unread()` or any wait)                                                               | the badges (`needsYouHere`, `u` only)                                                                 | "Marcar como lido" stays on when the badge is 0.                                                          |

#1504 was a tenth case of the same kind: `selectThread` hid the read thread's number, and `open` did not. The fix added a call. It did not remove the cause, which is that each path must remember to change each copy.

## The design

### Rules

1. **One module.** `web/features/state/` is the only place that keeps rooms, threads, read points, waits, counts, order and presence. A view reads it and sends intents to it. A view never reads `/api/me`, `/api/inbox/threads` or a room snapshot directly.
2. **The server is the truth.** The module keeps the server's copies as they came. It never edits them. The optimistic changes are an overlay over them.
3. **One fact, one function.** Each fact (the red number of a thread, bold, the order, the read point) has one pure function in `shared/state/`. Every view calls that function.
4. **One read rule.** The app marks a conversation read in one place, and only when the server reads it: the room session, when the page is seen (#1502).
5. **No server change.** The module uses the routes and events that exist.

### What becomes the core

The proposal moves code. It does not write a new engine.

| Part                       | Today                                                                         | In the module                                               |
| -------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Account copy and its reads | `home/personal.ts` (`readMe`, the fences, `ensure`, `observe`)                | `web/features/state/account.ts`, the same code              |
| Room copy                  | `root-room/session.ts` + `shared/replica/reduce.ts`                           | stays. The module reads the open room from it.              |
| Optimistic engine          | `optimistic/index.ts` (`createOverlay`, `attempt`, `classify`, `transaction`) | stays. The module's one overlay uses it.                    |
| Facts                      | `shared/needsYou.ts`, `waits/model.ts`, `home/model.ts`, `threadInbox.ts`     | `shared/state/facts.ts` and `shared/state/select.ts` (pure) |
| Persistence                | `room-cache/store.ts` (rooms)                                                 | the same database, plus one account row                     |

### The state

```ts
// shared/state/types.ts (pure, no Svelte)
type Server = {
  account: string;
  me: MeResult | null; // /api/me as read, with its read time
  threads: Map<string, InboxThread>; // `${room}/${thread}`, every page merged by key
  room: Room | null; // the open room (root-room session), or a look (peek)
  online: Record<string, boolean>;
};
type Conversation = {
  room: string;
  thread: string; // "main" for a room's main and a DM
  red: number; // unread for you (u), 0 or 1
  mention: boolean; // an unread m wait (the @ badge)
  bold: boolean; // new messages, for you or not
  readId: number; // your read point
  lastId: number;
  at: number; // the newest activity (ms), for the order
  asks: MeWait[]; // what waits on you there (t, a, b, e, m, c)
  done: boolean;
  dismissed: boolean;
};
type Facts = {
  rooms: Map<string, RoomFacts>; // title, folder, star, dm, group, tint, …, from /api/me
  conversations: Map<string, Conversation>; // `${room}/${thread}`
};
```

`facts(server)` builds `Facts` from the copies with one precedence rule:

- The open room is newer for its own room. For its threads, `bold`, `lastId`, `at`, `done` and the title come from `Room` (`unread`, the messages, `epics`).
- `red`, `mention` and `asks` come from `/api/me` (`counts` and `waits`) for every room. The Book does not send `ping_id` in `Room`, and the proposal does not add it.
- Every other room and thread comes from `/api/me` and the merged Inbox threads.

`drawn = intents.reduce((facts, intent) => intent.apply(facts), facts(server))`. The selectors run on `drawn` only.

### Reads (selectors)

Each selector is a pure function in `shared/state/select.ts`. The module exposes it as a derived Svelte store with the same name. The selectors replace the helpers in the table above.

| Selector                  | Replaces                                                                                                      | Used by                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `badge(scope)`            | `countsOf`, `needsYouHere`, `inboxNeedsYou`, `totalNeedsYou`, `roomNeedsYou`, `threadNeedsYou`, `tabNeedsYou` | every red number: tabs, rail, tiles, folders, rows, title, favicon, app badge |
| `threadRows(scope)`       | `threadInboxRows`, `followedThreadRows`, `room-sidebar/inbox.ts` rows, `pinnedThreads`                        | the Inbox, the phone's Threads, `HomeDesk`, the room sidebar, `PinnedRooms`   |
| `roomRows(scope)`         | `unread`, `unreadCount`, `roomHasUnread`, `unreadDms`, `chatList`, `chatListOf`, `roomStatus`, `orderedRooms` | the rail, the Home, the DM list, Salas, the switcher, the menus               |
| `readPoint(room, thread)` | `read_id`, `seen`, `receipts.read`                                                                            | the unread line, the rows                                                     |
| `online(email)`           | `state.online`, `Room.online`                                                                                 | DM rows, the room                                                             |

A scope is one of: all, one room, one folder, the DMs, the rooms, a tab of the phone. There is one order for every list: `conversationOrder` (unread first, then `at`). `HomeDesk`'s "next" row is the next row of `threadRows` (divergence 4).

The smart Inbox's main is in no scope (as `tabNeedsYou` does today). Thus the total is the sum of the tabs (divergence 2). The Inbox's number is the number of `red` rows in `threadRows("inbox")` (divergence 1).

### Writes (intents)

A view changes the state only with an intent:

```ts
type Intent = {
  key: string; // one intent for one fact: a newer one with the same key replaces it
  apply(facts: Facts): Facts; // what the screen shows at once
  confirmed(server: Server): boolean; // the server's copy shows it
  send?(): Promise<unknown>; // none for a server push (an alert)
};
state.act(intent); // overlay.add + attempt(send) + settle(classify(answer))
```

The module gives one function for each action, so that a view does not write `apply` itself:

| Intent                                        | `apply`                                       | `confirmed`                                                   | Replaces                                                                                    |
| --------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `read(room, thread, upto)`                    | `red` 0, `bold` false, `readId` = `upto`      | `counts` has no `u` for it, and `read_id` ≥ `upto` for a main | `readNow`, `hideUnread`, `personal.seen`, `unsee`, the reducer's `readThread` for the facts |
| `readRoom(room)`                              | `read` for each thread, and hides `u` and `m` | the same, for the room                                        | the rooms session's `read` (three layers)                                                   |
| `arrived(room, thread)` (an alert)            | `red` 1, `at` = now                           | `/api/me` read after the next `me` poke                       | `arrive`, `armArrived`, `settleArrived`, `bump`                                             |
| `sent(room, thread)`                          | `at` = now                                    | the room or `/api/me` has a newer `at`                        | `personal.sent`, `drafts.sending` for the order                                             |
| `resolve(match)`                              | removes the matched `asks`                    | `/api/me` has none of them                                    | `optimisticWaits.hide` (5 writers), `doneHere`                                              |
| `dismiss(room, thread)`, `done(room, thread)` | `dismissed` or `done` true                    | `follow_revision` newer, or the thread done in the copy       | `threadDismissals`, the Inbox's `done` set, `doneDraws`                                     |
| `star`, `rename`, `folder`, `rail`            | the room's field                              | `/api/me` has the value                                       | `starred`, `roomMeta`, `localShape`, the `matches` of the rooms session                     |

The room's content (reactions, pending threads, `RoomMutations`, polls, the outbox) already uses the primitive on the room replica. It stays in the room session. Only its effects on account facts (a reply resolves an ask, a send moves the thread up) become intents.

### Confirm, roll back, time out

The rules of `optimistic/index.ts` stay, for every intent:

1. `act` draws `apply` at once.
2. `refused` (HTTP 400, 401, 403, 429, a refused command, offline): the intent goes at once. The view shows the error.
3. `ok` or `lost`: the intent stays until `confirmed(server)` is true for a server copy read after the answer.
4. If nothing confirms it in `CONFIRM_MS` (10 s), the intent goes and the module reads `/api/me` again. The screen then shows the server's copy, whatever it is.
5. An intent with the same `key` replaces the older one (a second click).
6. A new account clears every intent.

Each intent now has a `confirmed` predicate. Today `optimisticWaits` has none, and `seen` and the Inbox's `done` set never end.

### How the server's events come in

| Input                                          | The module does                                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/me` answer                               | Replaces `server.me`, saves it, runs `confirmed` on every intent. The fences of `personal.ts` stay (epoch, ticket, identity).               |
| `/realtime` `me` poke                          | Reads `/api/me` after 600 ms (as today).                                                                                                    |
| `/realtime` `alert`                            | `act(arrived(room, thread))`, the chime.                                                                                                    |
| `/realtime` `presence`                         | Patches `server.online`.                                                                                                                    |
| `/realtime` `room` notice, `live` event        | Goes to the room session and the saved rooms, as today ([content-rpc.md](content-rpc.md)). A change of the open room changes `server.room`. |
| `/api/inbox/threads` page                      | Upserts each thread by key into `server.threads`. A first page of a scope also removes the threads of that scope that it does not have.     |
| The open room's state (`root-room/session.ts`) | `server.room` = the room snapshot. The module does not copy it.                                                                             |

There is one Inbox thread map. The room sidebar reads a page with `room=` into the same map, so the room and the Inbox show the same row. `pinnedThreads.ts` reads `via=pins` into the same map.

### One read rule, and a hidden tab reads nothing

The room session is the only writer of `read`. It calls `read(room, thread, upto)` when all these conditions are true:

- The room is open in this tab, or it is the Inbox's look with `reads` (`rootLook`).
- The page is seen (`application/seen.ts` `pageSeen`: the tab shows and its window has focus).
- The thread is on screen: `open`, `selectThread`, a message that arrives in it, or the page that becomes seen again.

The same condition sends `room.here` with `visible`. Thus the app reads exactly when the server reads (#1502). The reducer's `readThread` gets the same condition: a hidden tab keeps the thread bold. `personal.seen` on every message of the open room (`services.ts:350`) goes. A message in another thread of the open room does not read the room.

Opens from an e-mail, a push or the smart Brief go through the room session too. They need no rule of their own.

### Saved on the device

The account copy goes in the same IndexedDB database as the rooms:

- `deco-room-cache` version 2 adds the store `account`, key `account`. Its row: `{ account, savedAt, me, threads }`, the server's copies only. Intents are never saved.
- The module saves after each `/api/me` answer and each threads page, batched as the rooms are (one second).
- At start, before `/api/me` answers, the module loads the row for the account that it knows (the same `whenAccount` as the rooms) and draws the lists and the badges from it. The first `/api/me` answer replaces it.
- The rules of [replica.md](replica.md) apply: one row for one account, 7-day expiry, `clear()` at sign-out or on another account, best effort. The row has room titles and wait texts, so it has the same privacy as a room row.
- Without IndexedDB, the account copy is in memory only, as today.

The outbox and the drafts stay in localStorage in this plan. They can move later, but no view reads them as facts.

### The native apps

The native apps (chat-ios, chat-android, chat-desktop) can do the same later:

- Keep the account copy (`/api/me`, the Inbox's threads) next to their room replicas, with the rules of [replica.md](replica.md).
- Port `shared/state/facts.ts` and `select.ts`: they are pure and in TypeScript, as `shared/replica/reduce.ts` is the reference for rooms. A contract test with fixtures (input copies, output facts) is the reference for every client.
- Use the same intent rules (refused, ok, lost, `CONFIRM_MS`) and the same read rule (`room.here` with `visible`).

## The migration

Each pull request is small, keeps `bun run check` green, adds tests, and deletes the path it replaces. The views move in groups. During the migration, a view that did not move yet still works, because the module exposes the old shapes (`state.me`, `seen`) until the last user goes.

| #   | Pull request                         | Files                                                                                                                                                                                                                          | Deletes                                                                                                                  | Tests                                                                                                                                                                                                    | Risk                                                                                                                      |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | The module, with no change on screen | new `shared/state/{types,facts,select}.ts`, `web/features/state/{index,account,intents}.ts`; `home/personal.ts` becomes `state/account.ts` (a re-export stays); `application/services.ts`                                      | nothing yet                                                                                                              | `scripts/state-facts.test.ts`: fixtures of `/api/me` + threads + a room give the expected facts; today's helpers give the same numbers                                                                   | Low. Only a move. The fixtures fix today's behavior before it changes.                                                    |
| 2   | One read rule                        | `root-room/session.ts` (`read` intent, the seen condition on `readThread`), `application/services.ts` (no `personal.seen`), `rooms/session.ts` (`readRoom`), `waits/optimistic.ts`                                             | `readNow`, `hideUnread`, `seen`, `unsee`                                                                                 | screens `--threads-back-order`, `--new-messages`, new `--hidden-read` (a hidden tab keeps the bold and the number; seen again reads it)                                                                  | Medium. Every red number goes through it. A wrong `confirmed` brings a number back after 10 s.                            |
| 3   | One count                            | `waits/model.ts`, `shared/needsYou.ts`, `notifications/appBadge.ts`, `HomePanel`, `HomeInbox`, `RoomHeader`, `AppNavigation`, `DmNav`, `RailFolder`, `room-scope/controller.ts`, `InboxNav`, `PhoneTabs` (about 40 call sites) | `countsOf`, `needsYouHere`, `inboxNeedsYou`, `totalNeedsYou`, `roomNeedsYou`, `threadNeedsYou` outside `shared/state/`   | `scripts/needs-you.test.ts` moves to `badge`; screens `--phone-tabs`, `--inbox-tabs`, `--mention-badge`                                                                                                  | Low. Divergences 1 and 2 change numbers on screen: say so in the release message.                                         |
| 4   | One room row                         | `home/model.ts`, `RoomTile`, `RailRoom`, `RailDm`, `RoomLink`, `RoomMenu`, `FolderMenu`, `railFolders.ts`, `ChatList`, `ConversationRow`, `DmNav`, `RoomList`, `FavoriteRooms`, `rooms/session.ts` (about 23 call sites)       | `unread`, `unreadCount`, `roomHasUnread`, `unreadDms`, `chatList`, `chatListOf`, `roomStatus`, `recentRooms` (no caller) | bun test for `roomRows`; screens `--dmunread`, `--dm`, `--favorites`, `--folders`                                                                                                                        | Medium. The DM rules differ today (divergence 8). One rule must be chosen: ask Gimenes before the merge.                  |
| 5   | One thread map and one thread row    | `application/inbox.ts`, `application/threadInbox.ts`, `application/pinnedThreads.ts`, `room-sidebar/inbox.ts`, `RoomScene.svelte`, `InboxNav`, `HomeInbox`, `HomePanel`, `HomeDesk`, `PinnedRooms`, `InboxList`                | the second `createApplicationInbox` in `RoomScene`, the `pinnedThreads` cache, `threadInboxRows`, `followedThreadRows`   | bun test for `threadRows` and the merge by key; screens `--threads`, `--inbox-room`, `--pinned`, `--for-you-empty`, `--threads-back-order`                                                               | High. The room sidebar's rows use `Room.unread` and `forYou` today. Divergence 3 changes which rows are bold in one view. |
| 6   | The other intents                    | `home/personal.ts` (activity, dismissals, `roomMeta`), `rooms/session.ts` (`starred`), `AppNavigation.svelte` (`localShape`), `application/inbox.ts` (`done`), `composer/Composer.svelte` (`doneHere`), `ThreadCards.svelte`   | `activity`, `withActivity`, `threadDismissals`, the `done` set, `starred`, `localShape`, `arrived`                       | bun test: each intent's refused, ok and lost cases on a fake clock; screens `--threadmenu`, `--favorites`, `--folders`, `--archive`                                                                      | Medium. Many small layers. Each one needs its `confirmed` predicate.                                                      |
| 7   | One read point                       | `chat-viewport/controller.ts`, `room-scope/controller.ts` (`readPoint`), `room-sidebar/inbox.ts` (`receipts.read`)                                                                                                             | the direct reads of `read_id`                                                                                            | screens `--new-messages`, `--receipts`                                                                                                                                                                   | Medium. The unread line is visible in every room.                                                                         |
| 8   | The account copy on the device       | `room-cache/store.ts` (version 2, store `account`), `shared/replica/storage.ts`, `web/features/state/account.ts`, `docs/replica.md`, `docs/architecture.md`                                                                    | nothing                                                                                                                  | `scripts/replica.test.ts`-style contract on `scripts/fake-indexeddb.ts`; new screens `--cold-start` (`/api/me` 3 s late after a reload: the list, the tabs and their order show at once and do not move) | Medium. A database upgrade with another tab open (`onblocked`): that tab keeps version 1 and memory only.                 |

After pull request 8, `docs/architecture.md` ("Rooms saved in the browser", the alert paragraph) and [design.md](design.md) (the phone's tabs, the badge rule) must point to this module. A check, as `bun scripts/mention-regex-check.ts` does, can fail on a new import of `/api/me` fields or of `Room.unread` outside `web/features/state/`.

### Risks for all the pull requests

- **Cost of a derive.** `facts()` runs on each server change and each intent. `/api/me` has a few hundred rooms. Keep each selector memoized on the identity of its inputs, and keep the scoped selectors small.
- **Two tabs.** Each tab has its own intents. The saved account row is the server's copy only, so the last writer is never wrong for long.
- **A precedence error.** If the open room's copy and `/api/me` disagree after the server answers, the screen shows the open room's copy for that room. Pull request 1's fixtures must have this case.

## Rejected options

- **A new client database with a sync engine (all of `/api/me` as rows and events).** It needs server changes (events for every account change) and a rewrite of every view at once. It is not KISS.
- **Keep the copies and add the missing calls (the #1504 fix).** Each new path must remember each copy. This is how the 9 divergences came.
- **Add `ping_id` to the room's state, so that the open room gives `red` too.** It is a server change, and the open room's precedence for `bold` and `at` is enough for #1504 and the like. Do it later if a case needs it.
