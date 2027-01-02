# What proves each feature

This list has each feature that a person can see in `web/`. It says what covers it on a desktop and on a phone. Before a refactor, find your folders here and look for **none**.

- A name in backticks is a scenario of the before-and-after check (`docs/evidence.md`).
- "(seen)" means that the script shows the feature but does not operate it.
- A file name is a script that CI runs on each pull request. It checks its own cases, not the whole feature.
- The last part of this file, "What the check hides or ignores", says what the check does not compare.
- **none** means that no automatic check covers it. Check it by hand and say so in the pull request.

Of 327 features, 240 have a check on a desktop, 223 on a phone, and 61 have none.

## `features/account`

| Feature                                        | Desktop                                       | Phone                  |
| ---------------------------------------------- | --------------------------------------------- | ---------------------- |
| Settings page opens with its sections          | `settings`                                    | `settings`             |
| Change your name and photo                     | `settings`                                    | `settings`             |
| How you sign in: other emails and friends list | `settings` (seen)                             | `settings` (seen)      |
| Connected AI clients list, disconnect one      | `connected agents`                            | `connected agents`     |
| Approve everything switch                      | `my account`                                  | `my account`           |
| Notification level                             | `my account`                                  | `my account`           |
| Theme choice (system, light, dark)             | `my account`                                  | `my account`           |
| Language choice                                | `my account`                                  | `my account`           |
| Device lock with Face ID / passkey             | `lock of this device`, `lock without Face ID` | `lock without Face ID` |
| Sign out                                       | `sign out`                                    | `sign out`             |

## `features/agents`

| Feature                                           | Desktop                                                | Phone                                               |
| ------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- |
| Your agents list at the foot of the room sidebar  | `agents` (seen), presence-line-browser.ts              | `agents` (seen), presence-line-browser.ts           |
| List loading skeleton keeps every row in place    | **none**                                               | room-layout-browser.ts                              |
| Agent status word and week-usage gauge in the row | `agents at the foot` (seen), `agent on and off` (seen) | `agents at the foot` (seen), room-layout-browser.ts |
| Turn an agent on or off in this room              | `agent on and off`                                     | **none**                                            |
| Remove an agent                                   | `settings` (seen)                                      | `settings` (seen), room-layout-browser.ts           |
| Edit an agent: name, picture, folder              | `edit my agent`                                        | `edit my agent`                                     |
| Add an agent from one of your computers           | `add an agent from my computers`                       | `add an agent from my computers`                    |
| Add an agent by prompt, with the tutorial film    | `add an agent from my computers`                       | `add an agent from my computers`                    |
| Agent start stages and what to do when it fails   | `resume an agent` (seen)                               | `resume an agent` (seen)                            |
| Agent queue and 'always approve' rules            | `the queue of my agents`                               | `the queue of my agents`                            |
| Setup instructions card in a room with no agent   | room-layout-browser.ts                                 | room-layout-browser.ts                              |
| Agent notices over the chat                       | `agents that wait`                                     | **none**                                            |

## `features/application`

| Feature                                                      | Desktop                                              | Phone                                                |
| ------------------------------------------------------------ | ---------------------------------------------------- | ---------------------------------------------------- |
| The app shell: rail beside the content, no page overflow     | application-profiles.ts                              | application-profiles.ts                              |
| Landing at / on a computer: your smart Inbox beside its list | `inbox`, application-browser.ts                      | **none**                                             |
| Inbox thread list (Pra você)                                 | `inbox`, design-system-inbox-browser.ts              | `inbox`, design-system-inbox-browser.ts              |
| Open a thread from the Inbox                                 | `inbox`, refs-chips-browser.ts                       | `inbox`, design-system-inbox-browser.ts              |
| A thread open beside the Inbox list                          | `inbox`, refs-chips-browser.ts                       | **none**                                             |
| Inbox loads more pages as you scroll, 'Mostrar mais'         | `inbox pages` (seen), design-system-inbox-browser.ts | `inbox pages` (seen), design-system-inbox-browser.ts |
| Inbox could not load, 'Tentar de novo'                       | design-system-inbox-browser.ts                       | design-system-inbox-browser.ts                       |
| Inbox zero ('Tudo em dia')                                   | **none**                                             | **none**                                             |
| Room invites on top of the Inbox                             | `inbox` (seen)                                       | `inbox` (seen)                                       |
| Keys 1 to 8 open the first rows                              | design-system-inbox-browser.ts                       | **none**                                             |
| Starred rooms on the rail with their threads on hover        | **none**                                             | **none**                                             |
| Phone start with nothing saved draws no computer layout      | **none**                                             | phone-slide-browser.ts                               |
| Page theme and language follow what you chose                | application-profiles.ts                              | application-profiles.ts                              |

## `features/app-navigation`

| Feature                                                                      | Desktop                                       | Phone                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------- |
| Rail with your rooms, click opens one                                        | `rail`, application-browser.ts                | **none**                                              |
| Rail's cube opens the Inbox, also by keyboard                                | application-browser.ts                        | **none**                                              |
| Search dialog opens and closes (Cmd+K)                                       | `search`, application-profiles.ts             | `search`, `phone bottom bar`, application-profiles.ts |
| Search dialog finds rooms, threads, messages, pasted links and recent places | `search`                                      | `search`                                              |
| Direct messages list                                                         | `conversations`                               | `conversations`                                       |
| DM with something new on the rail                                            | **none**                                      | **none**                                              |
| Start a DM or a group (the +)                                                | **none**                                      | `new things` (seen)                                   |
| New thread launcher: pick the room, write, send                              | `new things` (seen), voice-message-browser.ts | **none**                                              |
| Create a room: name, color, icon, private, organization                      | `new things` (seen)                           | **none**                                              |
| Edit a room: name, color, icon                                               | `change a room`                               | **none**                                              |
| Leave, archive or delete a room                                              | `change a room`                               | **none**                                              |
| Room menu                                                                    | `rail`                                        | **none**                                              |
| Folders on the rail: make, rename, color, reorder                            | **none**                                      | **none**                                              |
| Quiet rooms folded into 'Outras salas'                                       | **none**                                      | **none**                                              |
| Star a room and the Favoritos list                                           | `change a room`                               | **none**                                              |
| Accept a room invite or a message request                                    | `requests`                                    | `requests`                                            |
| Company rooms: find and join                                                 | **none**                                      | **none**                                              |
| Settings page sidebar and your face on the rail                              | `settings` (seen)                             | **none**                                              |
| Guide menu: onboarding again, news, feedback                                 | `feedback and news`                           | **none**                                              |

## `features/apps`

| Feature                                                    | Desktop                                        | Phone                       |
| ---------------------------------------------------------- | ---------------------------------------------- | --------------------------- |
| Apps panel: list of connected apps and room apps           | `side panel` (seen), studio-session-browser.ts | studio-session-browser.ts   |
| Open an app from the panel's list                          | studio-session-browser.ts                      | studio-session-browser.ts   |
| 'Allow this app' question before it runs                   | studio-session-browser.ts                      | studio-session-browser.ts   |
| Agent-opened app runs, its tool error does not replay      | direct-mcp-browser.ts                          | **none**                    |
| App loses its rights after it navigates away               | inline-app-open-browser.ts                     | **none**                    |
| App bar: reload, pin, put in the doc, new tab, full screen | `an app of the room`                           | `an app of the room`        |
| Share a room app, private or public link                   | `an app of the room`                           | `an app of the room`        |
| Connect an app by its address                              | `the connections of a room`                    | `the connections of a room` |
| Room apps uploaded as HTML (apps/name.html)                | `an app of the room`, app-navigation-probe.ts  | `an app of the room`        |

## `features/auth`

| Feature                                                       | Desktop                                   | Phone                                     |
| ------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| Sign-in page                                                  | `other pages` (seen)                      | `other pages` (seen)                      |
| Sign-in error                                                 | `sign-in errors`                          | `sign-in errors`                          |
| Consent page: an AI client asks to connect to your account    | **none**                                  | **none**                                  |
| Page of a room you are not in: ask to enter, answer an invite | `other pages` (seen), schedule-browser.ts | `other pages` (seen), schedule-browser.ts |
| Sign-out page                                                 | `other pages` (seen)                      | `other pages` (seen)                      |
| CLI sign-in done page                                         | **none**                                  | **none**                                  |
| App connection failed page                                    | **none**                                  | **none**                                  |

## `features/broadcasts`

| Feature                                                | Desktop              | Phone                |
| ------------------------------------------------------ | -------------------- | -------------------- |
| Write a broadcast: who gets it, message, due day, send | `broadcast: write`   | `broadcast: write`   |
| Receive a broadcast and mark it done                   | `broadcast: receive` | `broadcast: receive` |
| Tracking card for the sender: remind, close            | `broadcast: follow`  | `broadcast: follow`  |
| See every person's answer                              | `broadcast: follow`  | `broadcast: follow`  |

## `features/call`

| Feature                                                      | Desktop                         | Phone                           |
| ------------------------------------------------------------ | ------------------------------- | ------------------------------- |
| Start or join a call                                         | `call with three people` (seen) | `call with three people` (seen) |
| Call stage: tiles, screen share, people                      | `call with three people` (seen) | `call with three people` (seen) |
| Microphone, camera, share and leave controls                 | `call with three people` (seen) | `call with three people` (seen) |
| Choose microphone and speakers, noise removal, hear yourself | **none**                        | **none**                        |
| Camera preview with blur and mirror                          | **none**                        | **none**                        |
| Incoming call card: answer or refuse                         | `incoming call`                 | `incoming call`                 |
| Call panel that follows you to other rooms                   | **none**                        | **none**                        |
| Recording consent in a DM's call                             | **none**                        | **none**                        |
| Hold music while you are alone                               | `call alone` (seen)             | `call alone` (seen)             |

## `features/chat`

| Feature                                                      | Desktop                                                                      | Phone                                                                        |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Message list: text, author, time                             | `room`, application-browser.ts                                               | `room`, application-profiles.ts                                              |
| A message you send shows at once, then as sent               | `composer draft`, composer-paste-browser.ts                                  | `composer draft`, composer-paste-browser.ts                                  |
| Message not sent: 'Tentar de novo' or 'Apagar'               | `offline`, voice-message-browser.ts                                          | `offline`                                                                    |
| Unread line over the first new message                       | `room` (seen), thread-first-frame-browser.ts, `scroll: unread line`          | `room` (seen), thread-first-frame-browser.ts, `scroll: unread line`          |
| Button to the newest message, with its count                 | `room` (seen), `room`, thread-first-frame-browser.ts, `scroll: new messages` | `room` (seen), `room`, thread-first-frame-browser.ts, `scroll: new messages` |
| Button to the next mention of you                            | **none**                                                                     | **none**                                                                     |
| Older messages load above without moving the page            | phone-slide-browser.ts, `scroll: older messages`                             | phone-slide-browser.ts, `scroll: older messages`                             |
| Reply to a message (quote)                                   | `message actions`                                                            | `message sheet`                                                              |
| React with an emoji                                          | `message actions`, presence-line-browser.ts                                  | `message sheet`                                                              |
| Hover bar and ⋯ menu of a message                            | `message actions`                                                            | **none**                                                                     |
| Long-press sheet of a message on a phone                     | **none**                                                                     | `message sheet`                                                              |
| Copy a message's text or link                                | `message actions`                                                            | `message sheet`                                                              |
| Edit your message in place                                   | `message actions`, refs-chips-browser.ts                                     | **none**                                                                     |
| Delete your message, message history                         | `message actions`                                                            | `message sheet`                                                              |
| Start a thread from a message                                | `message actions`                                                            | **none**                                                                     |
| Long message folds and opens                                 | `cards`, `charts with their data` (seen)                                     | `cards`, `charts with their data` (seen), studio-session-browser.ts          |
| Who has seen it: faces under the last message, list on hover | presence-line-browser.ts                                                     | presence-line-browser.ts                                                     |
| Agent is working on it / stopped notice under a message      | `cards` (seen), `agent on and off` (seen), presence-line-browser.ts          | `cards` (seen), presence-line-browser.ts                                     |
| File, image, video and audio cards in a message              | `composer attachments`, voice-message-browser.ts                             | `composer attachments`, composer-slot-browser.ts                             |
| App card in a message                                        | **none**                                                                     | **none**                                                                     |
| System lines grouped in one line                             | `system lines` (seen)                                                        | `system lines` (seen)                                                        |
| Trace of a question your Claude asked                        | `agent question`                                                             | `agent question`                                                             |
| Call line in the chat, with join or answer                   | `incoming call` (seen)                                                       | `incoming call` (seen)                                                       |
| Floating day label while you scroll                          | `room`                                                                       | `room`                                                                       |
| Search in the room: words, a person, results                 | **none**                                                                     | `search in the room`, phone-room-bar-browser.ts                              |
| Row tinted when someone mentions you                         | **none**                                                                     | **none**                                                                     |
| Source of a message ('via Decochat Web')                     | composer-paste-browser.ts                                                    | composer-paste-browser.ts                                                    |

## `features/chat-interactive`

| Feature                                          | Desktop                        | Phone                     |
| ------------------------------------------------ | ------------------------------ | ------------------------- |
| Choices in a message: pick one, or 'Outro'       | `choices in a run` (seen)      | `choices in a run` (seen) |
| Card from an agent: fields, buttons, inputs      | `cards`, doc-answer-browser.ts | `cards`                   |
| Permission request in a message: approve or deny | `agent work`                   | `agent work`              |
| Poll: vote, see who voted, close it              | `poll`                         | `poll`                    |
| Charts, tables and numbers in a card             | `cards`                        | `cards`                   |
| Answer not sent, try again                       | `agent question`               | `agent question`          |

## `features/chat-viewport`

| Feature                                                         | Desktop                                                                                               | Phone                                                                           |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Reading position stays while others write                       | `room`, application-browser.ts, `scroll: new messages`, `scroll: late pictures`, `scroll: side panel` | `room`, phone-slide-browser.ts, `scroll: new messages`, `scroll: late pictures` |
| Your own send, or a scroll to the end, shows the newest message | application-browser.ts, `scroll: new messages`                                                        | `scroll: new messages`                                                          |
| A thread opens at its first unread message, in the first frame  | thread-first-frame-browser.ts                                                                         | thread-first-frame-browser.ts                                                   |
| A link to a message goes to it and lights it                    | message-link-browser.ts                                                                               | message-link-browser.ts                                                         |

## `features/composer`

| Feature                                                       | Desktop                                          | Phone                                            |
| ------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| Write and send a message                                      | `composer draft`, application-browser.ts         | `composer draft`, composer-paste-browser.ts      |
| Enter sends on a computer, makes a new line on a phone        | `composer draft`, presence-line-browser.ts       | `composer draft`                                 |
| Drafts are kept per room and thread                           | `composer draft`, application-browser.ts         | `composer draft`, application-browser.ts         |
| Attach a file with the + menu's picker                        | `composer attachments`, voice-message-browser.ts | `composer attachments`                           |
| Too many files, or a file too big                             | composer-slot-browser.ts                         | composer-slot-browser.ts                         |
| Paste an image or text                                        | composer-paste-browser.ts                        | **none**                                         |
| Drag and drop a file over the room                            | composer-paste-browser.ts                        | **none**                                         |
| @ list: agents, by name or by their person                    | `composer suggestions`, refs-chips-browser.ts    | `composer suggestions`                           |
| @ list: people, @room and inviting                            | `composer suggestions`                           | `composer suggestions`                           |
| Mention drawn as a chip inside the box                        | `composer suggestions`, refs-chips-browser.ts    | `composer suggestions`                           |
| + menu                                                        | `composer attachments`, voice-message-browser.ts | `composer attachments`, voice-message-browser.ts |
| Emoji picker and :shortcode: suggestions                      | `composer suggestions`, `emoji picker`           | `composer suggestions`, `emoji picker`           |
| Reply line over the box                                       | `message actions`                                | `message sheet`                                  |
| Quote from the doc                                            | **none**                                         | **none**                                         |
| Your Claude's question or permission: open, answer, close     | `agent question`, composer-slot-browser.ts       | `agent question`, composer-slot-browser.ts       |
| Several requests at once, review and send all                 | composer-slot-browser.ts                         | composer-slot-browser.ts                         |
| 'Always approve' as an answer                                 | `agent work`                                     | `agent work`                                     |
| What waits for you over the box: message, review, stuck agent | `composer slot` (seen), composer-slot-browser.ts | `composer slot` (seen), composer-slot-browser.ts |
| Connection lost and back                                      | `offline`, composer-slot-browser.ts              | `offline`, composer-slot-browser.ts              |
| Undo after 'Feito'                                            | composer-slot-browser.ts                         | composer-slot-browser.ts                         |
| Dictate text                                                  | voice-message-browser.ts                         | dictation-browser.ts                             |
| 'Ana is typing' line                                          | **none**                                         | **none**                                         |
| Create a poll                                                 | `poll`                                           | `poll`                                           |
| Long text goes as a .md file                                  | **none**                                         | **none**                                         |
| Drafts of deleted threads: copy or discard                    | **none**                                         | **none**                                         |

## `features/decisions`

| Feature                                       | Desktop                 | Phone                   |
| --------------------------------------------- | ----------------------- | ----------------------- |
| Decision log opens in the doc pane            | application-profiles.ts | application-profiles.ts |
| Decision rows: who, when, jump to the message | **none**                | **none**                |
| Delete a decision, with confirmation          | **none**                | **none**                |

## `features/deferred-view`

| Feature                                      | Desktop  | Phone    |
| -------------------------------------------- | -------- | -------- |
| Screen that could not load, 'Tentar de novo' | **none** | **none** |

## `features/documents`

| Feature                                       | Desktop                                 | Phone                                      |
| --------------------------------------------- | --------------------------------------- | ------------------------------------------ |
| Read the room's or thread's doc               | `tasks and doc`, doc-answer-browser.ts  | `tasks and doc`, phone-room-bar-browser.ts |
| Edit the doc, two people at once              | `tasks and doc`, application-browser.ts | `tasks and doc`                            |
| Doc opened for you by your agent              | doc-answer-browser.ts                   | **none**                                   |
| Copy the doc                                  | **none**                                | **none**                                   |
| Doc versions: see an old one, restore         | **none**                                | **none**                                   |
| Unsaved edit is kept and recovered            | `doc not saved`                         | `doc not saved`                            |
| Card inside the doc, read-only                | doc-answer-browser.ts                   | **none**                                   |
| App inside the doc: ask, cancel, reopen, size | inline-app-open-browser.ts              | **none**                                   |
| Diagrams and images in the doc                | **none**                                | **none**                                   |
| Quote the doc in your reply                   | **none**                                | **none**                                   |

## `features/download`

| Feature                                | Desktop  | Phone    |
| -------------------------------------- | -------- | -------- |
| Download page for the desktop app      | **none** | **none** |
| 'Open room links in the app?' question | **none** | **none** |

## `features/feedback`

| Feature                    | Desktop             | Phone    |
| -------------------------- | ------------------- | -------- |
| Send feedback with prints  | `feedback and news` | **none** |
| News of the newest version | `feedback and news` | **none** |

## `features/files`

| Feature                   | Desktop                         | Phone                           |
| ------------------------- | ------------------------------- | ------------------------------- |
| Files list of the room    | `files`, application-browser.ts | `files`, application-browser.ts |
| Open a file from the list | `files`, application-browser.ts | `files`, application-browser.ts |
| Upload a file in the pane | **none**                        | **none**                        |
| Folders and version count | `agent work`                    | `agent work`                    |

## `features/file-viewer`

| Feature                                      | Desktop                         | Phone                                                                                     |
| -------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------- |
| File in full screen, close, Back and Forward | `files`, application-browser.ts | `files`, `phone files history`, `phone files history: bottom bar`, application-browser.ts |
| Image viewer with zoom and next image        | `composer attachments` (seen)   | `composer attachments` (seen)                                                             |
| File beside the chat                         | **none**                        | **none**                                                                                  |
| Rendered or source view of a Markdown file   | `files` (seen)                  | `files` (seen)                                                                            |
| Pick an older version of a file              | **none**                        | **none**                                                                                  |
| Files of a thread in one row                 | `agent work`                    | `agent work`                                                                              |

## `features/forward`

| Feature                          | Desktop            | Phone              |
| -------------------------------- | ------------------ | ------------------ |
| Pick messages to forward or copy | `forward messages` | `forward messages` |
| Choose where to forward          | `forward messages` | `forward messages` |

## `features/home`

| Feature                                        | Desktop                 | Phone                                   |
| ---------------------------------------------- | ----------------------- | --------------------------------------- |
| Phone bar: Inbox, Salas, DMs, Você             | **none**                | `phone tabs`, phone-room-bar-browser.ts |
| Phone rooms list, tap opens the room's threads | **none**                | `phone tabs`, phone-room-bar-browser.ts |
| Phone DMs list                                 | **none**                | `phone tabs`                            |
| Phone Você tab: notices, agents, settings      | **none**                | `phone tabs`                            |
| Phone home's sticky bar with its list pills    | **none**                | application-profiles.ts                 |
| Phone home search, in place                    | **none**                | `phone tabs`                            |
| Floating + on the phone home                   | **none**                | `phone tabs`                            |
| Home loading skeleton                          | **none**                | **none**                                |
| Archived rooms and DMs, restore                | `other pages` (seen)    | `other pages` (seen)                    |
| First steps with no room: create or connect    | `home: no agent` (seen) | `home: no agent` (seen)                 |

## `features/hooks`

| Feature                                                | Desktop               | Phone                 |
| ------------------------------------------------------ | --------------------- | --------------------- |
| Webhooks of a thread: make, name, picture, URL, revoke | `webhooks`            | `webhooks`            |
| Bots of a room: add, picture, wake agents, remove      | `bots of a room`      | `bots of a room`      |
| A bot that you have, in one more room                  | `a bot that you have` | `a bot that you have` |
| BOT tag by a webhook's name                            | **none**              | **none**              |

## `features/link-preview`

| Feature             | Desktop  | Phone    |
| ------------------- | -------- | -------- |
| Card of a post on X | **none** | **none** |

## `features/list-pills`

| Feature                                             | Desktop                                 | Phone                                   |
| --------------------------------------------------- | --------------------------------------- | --------------------------------------- |
| Pills that filter a list                            | `inbox`, design-system-inbox-browser.ts | `inbox`, design-system-inbox-browser.ts |
| The chosen pill stays after a reload, one per room  | design-system-inbox-browser.ts          | design-system-inbox-browser.ts          |
| Search field and + on top of a list                 | `search in the list`                    | **none**                                |
| Next page of a room's list, refused and asked again | `next pages of a room list`             | `next pages of a room list`             |

## `features/navigation`

| Feature                                                | Desktop                         | Phone                           |
| ------------------------------------------------------ | ------------------------------- | ------------------------------- |
| Phone pages slide, with a picture of the next page     | **none**                        | phone-slide-browser.ts          |
| Browser Back and Forward between rooms, threads, files | `inbox`, application-browser.ts | `inbox`, application-browser.ts |
| ← → buttons in the installed app                       | **none**                        | **none**                        |

## `features/notifications`

| Feature                                               | Desktop                  | Phone                    |
| ----------------------------------------------------- | ------------------------ | ------------------------ |
| Turn on notifications and sound for this device       | `alerts of this device`  | `alerts of this device`  |
| Offer to turn on notifications                        | `offer of notifications` | `offer of notifications` |
| Tab title, icon dot and app badge with what is unread | **none**                 | **none**                 |

## `features/onboarding`

| Feature                                            | Desktop       | Phone           |
| -------------------------------------------------- | ------------- | --------------- |
| First steps: your name and @                       | `first steps` | `first steps`   |
| First steps: join your company's rooms or make one | `first steps` | `first steps`   |
| Tour of the app                                    | `rail` (seen) | `search` (seen) |

## `features/people`

| Feature                                       | Desktop           | Phone                              |
| --------------------------------------------- | ----------------- | ---------------------------------- |
| People in the room, online or not             | `people`          | `people`, presence-line-browser.ts |
| Invite people by email or link                | `people`          | `people`                           |
| Pending invites: copy, send again, cancel     | **none**          | **none**                           |
| Someone asks to enter: accept or refuse       | `people` (seen)   | `people` (seen)                    |
| Remove a person from the room                 | `remove a person` | `remove a person`                  |
| Open the room to your company or organization | **none**          | **none**                           |
| Private room: type its name to invite         | **none**          | **none**                           |

## `features/pins`

| Feature                                           | Desktop      | Phone                  |
| ------------------------------------------------- | ------------ | ---------------------- |
| Pinned items on top of the threads, fold and open | **none**     | room-layout-browser.ts |
| Pin a link                                        | `pin a link` | **none**               |
| Open, rename or unpin an item                     | `pin a link` | **none**               |
| Live page pinned in the room                      | **none**     | **none**               |

## `features/profile`

| Feature                                       | Desktop                                          | Phone                                            |
| --------------------------------------------- | ------------------------------------------------ | ------------------------------------------------ |
| Person's card from an avatar or name          | `people`, refs-chips-browser.ts                  | `people`, refs-chips-browser.ts                  |
| Agent's card: owner, status, usage            | `agents` (seen), refs-chips-browser.ts           | `agents` (seen), refs-chips-browser.ts           |
| Send a message from a person's card           | `agent cards`                                    | `agent cards`, refs-chips-browser.ts             |
| Bot's card                                    | `agent cards`                                    | `agent cards`, refs-chips-browser.ts             |
| Profile page of a person                      | `other pages` (seen)                             | `other pages` (seen)                             |
| Page of an agent                              | **none**                                         | **none**                                         |
| Your title and public page switch             | `profile settings`                               | `profile settings`                               |
| The @ you type when the account is read again | `the @ you type and a new answer of the account` | `the @ you type and a new answer of the account` |

## `features/pwa`

| Feature              | Desktop  | Phone              |
| -------------------- | -------- | ------------------ |
| App offer on Android | **none** | `offer of the app` |

## `features/reminders`

| Feature                                     | Desktop                                      | Phone                   |
| ------------------------------------------- | -------------------------------------------- | ----------------------- |
| Reminders list                              | `side panel` (seen), application-profiles.ts | application-profiles.ts |
| Create, edit, turn off or delete a reminder | `reminders`                                  | `reminders`             |

## `features/rich-text`

| Feature                                       | Desktop                                | Phone                                  |
| --------------------------------------------- | -------------------------------------- | -------------------------------------- |
| Bold, lists, links and code in a message      | `room` (seen), application-profiles.ts | `room` (seen), application-profiles.ts |
| Copy a code block                             | **none**                               | **none**                               |
| Agent mention as a chip, with its name now    | `room` (seen), refs-chips-browser.ts   | `room` (seen), refs-chips-browser.ts   |
| Person mention as a chip                      | `room` (seen)                          | `room` (seen)                          |
| Link to a room, thread or message as one line | **none**                               | **none**                               |
| Link in a message that opens an app           | studio-session-browser.ts              | studio-session-browser.ts              |
| Doc table as cards on a phone                 | **none**                               | `tasks and doc` (seen)                 |

## `features/room-cache`

| Feature                                            | Desktop                                         | Phone                                           |
| -------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Rooms saved on the device open without the network | `offline` (seen), room-cache-upgrade-browser.ts | `offline` (seen), thread-first-frame-browser.ts |

## `features/room-layout`

| Feature                                                | Desktop                                                     | Phone                                                        |
| ------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------ |
| Chat, sidebar and document side by side                | `room layout` (seen), `side panel`, application-profiles.ts | **none**                                                     |
| Change the width of the document pane                  | room-layout-browser.ts                                      | **none**                                                     |
| On a phone a pane takes the chat's place, Back returns | **none**                                                    | `phone room bar`, `phone bottom bar`, room-layout-browser.ts |
| Escape order: form, dialog, then the pane              | **none**                                                    | room-layout-browser.ts                                       |
| Chat and composer keep room on a short screen          | **none**                                                    | application-profiles.ts                                      |
| Threads bar: close, peek and pin                       | **none**                                                    | **none**                                                     |
| Threads list as a phone page                           | **none**                                                    | `phone room bar`, phone-room-bar-browser.ts                  |

## `features/rooms`

| Feature                                           | Desktop                                    | Phone                   |
| ------------------------------------------------- | ------------------------------------------ | ----------------------- |
| Room's picture with its number and news dot       | `rail` (seen)                              | **none**                |
| Suggestion to give a new room an icon             | `requests` (seen), application-profiles.ts | application-profiles.ts |
| Choose a room icon: ideas, upload, ask your agent | **none**                                   | **none**                |
| Green mark of a call on a room                    | **none**                                   | **none**                |

## `features/room-shell`

| Feature                                                 | Desktop                                | Phone                                                           |
| ------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------- |
| Top bar names the room and the thread                   | `room` (seen), application-profiles.ts | `room` (seen), application-profiles.ts                          |
| Rename a thread in the bar                              | **none**                               | `thread menu`                                                   |
| Phone bar in a room: Inbox, Threads, Chat, Doc, Mais    | phone-room-bar-browser.ts              | `phone room bar`, `phone bottom bar`, phone-room-bar-browser.ts |
| Phone 'Mais' sheet with the other panes                 | **none**                               | `phone room bar`, phone-room-bar-browser.ts                     |
| Phone ← and title                                       | **none**                               | `phone room bar`, `phone bottom bar`, phone-room-bar-browser.ts |
| Phone ⋮: copy link, status, rename, delete, call        | **none**                               | `phone room bar`, `phone bottom bar`, composer-slot-browser.ts  |
| Side panel with tabs: open, switch, close               | `side panel`, application-profiles.ts  | **none**                                                        |
| Side panel full screen and hidden-tabs menu             | **none**                               | **none**                                                        |
| Line that says a reply came while a pane hides the chat | **none**                               | **none**                                                        |
| Room loading skeleton with nothing moving               | **none**                               | **none**                                                        |
| No access, stalled or gone: says so and tries again     | application-browser.ts                 | application-browser.ts                                          |
| Archived room: read only, restore                       | `change a room`                        | **none**                                                        |
| Private room mark and call button in the bar            | **none**                               | **none**                                                        |

## `features/room-sidebar`

| Feature                                           | Desktop                                                              | Phone                                                                |
| ------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Room's thread list, click opens a thread          | `thread`, application-browser.ts                                     | `thread`, phone-room-bar-browser.ts                                  |
| One mark at a row's end: @, number, tasks or ✓    | `ends of rows` (seen), `thread menu`, design-system-inbox-browser.ts | `ends of rows` (seen), `thread menu`, design-system-inbox-browser.ts |
| Row says why it waits on you                      | design-system-inbox-browser.ts                                       | room-layout-browser.ts                                               |
| Thread row menu: link, rename, read, done, delete | `thread menu`, design-system-inbox-browser.ts                        | `thread menu`, design-system-inbox-browser.ts                        |
| Rename a thread in a dialog                       | `thread menu`                                                        | `thread menu`                                                        |
| Change a thread's status                          | `thread menu`                                                        | `thread menu`                                                        |
| Search in the sidebar                             | `search in the list`                                                 | **none**                                                             |
| Thread cards under a message                      | `room` (seen)                                                        | `room` (seen)                                                        |
| New thread button of a room                       | `new things`, voice-message-browser.ts                               | **none**                                                             |
| Copy the room's or thread's link, open webhooks   | composer-slot-browser.ts                                             | **none**                                                             |
| Team: a person's agents in one chip               | `agent work`, `the team's agents`                                    | `agent work`, `the team's agents`                                    |
| Thread suggested by the chat                      | `agent work`                                                         | `agent work`                                                         |

## `features/sandboxes`

| Feature                                  | Desktop           | Phone             |
| ---------------------------------------- | ----------------- | ----------------- |
| Cloud agents: keys, room, start and stop | `settings` (seen) | `settings` (seen) |
| Terminal of a cloud agent                | **none**          | **none**          |

## `features/schedule`

| Feature                                              | Desktop                                                         | Phone                                                           |
| ---------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Schedule a message at a ready-made time              | `scheduled message`, schedule-browser.ts                        | `scheduled message`, schedule-browser.ts                        |
| Choose the day and hour                              | `scheduled message`, `date and time field`, schedule-browser.ts | `scheduled message`, `date and time field`, schedule-browser.ts |
| Scheduled list: edit, change time, cancel, send now  | `scheduled message`, schedule-browser.ts                        | `scheduled message`, schedule-browser.ts                        |
| It goes at its time with the page closed             | schedule-browser.ts                                             | **none**                                                        |
| Scheduled message not sent because you left the room | schedule-browser.ts                                             | schedule-browser.ts                                             |

## `features/smart-inbox`

| Feature                                               | Desktop                                               | Phone                      |
| ----------------------------------------------------- | ----------------------------------------------------- | -------------------------- |
| Day summary from chat: needs you, looks done, stopped | `inbox` (seen), `triage` (seen)                       | `triage` (seen)            |
| Conclude, snooze or dismiss from the summary          | `triage` (seen)                                       | `triage` (seen)            |
| Triage, one item at a time, with keys                 | `triage` (seen)                                       | `triage` (seen)            |
| Reply inside the triage                               | **none**                                              | **none**                   |
| Undo for 5 seconds                                    | **none**                                              | **none**                   |
| Sidebar of the Inbox: pills, search, DMs              | `search in the list`, `inbox`, application-browser.ts | **none**                   |
| 'Turn on your agent' in the composer's place          | `inbox` (seen), composer-slot-browser.ts              | composer-slot-browser.ts   |
| Your agents and the week's usage                      | `the team's agents` (seen)                            | `the team's agents` (seen) |
| chat pinned on top of the list                        | `triage` (seen)                                       | `triage` (seen)            |

## `features/snackbar`

| Feature                       | Desktop                                           | Phone                                             |
| ----------------------------- | ------------------------------------------------- | ------------------------------------------------- |
| Notices of errors and results | `agent question` (seen), composer-slot-browser.ts | `agent question` (seen), composer-slot-browser.ts |

## `features/state`

| Feature                                | Desktop                                       | Phone                                         |
| -------------------------------------- | --------------------------------------------- | --------------------------------------------- |
| One count and one read mark everywhere | `room` (seen), design-system-inbox-browser.ts | `room` (seen), design-system-inbox-browser.ts |

## `features/tasks`

| Feature                                       | Desktop                                   | Phone                                     |
| --------------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| Tasks of a thread: add, check, rename, delete | `tasks and doc`, `edit the tasks`         | `tasks and doc`, `edit the tasks`         |
| Owner and due day of a task                   | `tasks and doc`                           | `tasks and doc`                           |
| Who is doing a task now                       | `a task in progress` (seen), `agent work` | `a task in progress` (seen), `agent work` |

## `features/user-center`

| Feature                                          | Desktop                                                          | Phone                                        |
| ------------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------- |
| New version row: update, or read what's new      | `a new version`, room-layout-browser.ts                          | `a new version`, room-layout-browser.ts      |
| 'What's new' dialog                              | `a new version`, room-layout-browser.ts                          | `a new version`, room-layout-browser.ts      |
| Notices box: offers and questions of your agents | `agents that wait`, `offer of the app`, `offer of notifications` | `offer of notifications`, `offer of the app` |
| Offer of the desktop app                         | `offer of the app`                                               | **none**                                     |

## `features/voice`

| Feature                                               | Desktop                                      | Phone                                        |
| ----------------------------------------------------- | -------------------------------------------- | -------------------------------------------- |
| Record a voice message, pause, listen, send           | `voice message`, voice-message-browser.ts    | `voice message`, voice-message-browser.ts    |
| Hold to record: let go sends, left cancels, up locks  | **none**                                     | voice-message-browser.ts                     |
| Listen to a voice message, speed, transcript          | `voice bar` (seen), voice-message-browser.ts | `voice bar` (seen), voice-message-browser.ts |
| No microphone, failed upload, leaving while recording | voice-message-browser.ts                     | **none**                                     |

## `features/waits`

| Feature                                        | Desktop                                       | Phone                                         |
| ---------------------------------------------- | --------------------------------------------- | --------------------------------------------- |
| Red number, @ or dot on rooms, threads and DMs | `room` (seen), design-system-inbox-browser.ts | `room` (seen), design-system-inbox-browser.ts |

## `features/welcome`

| Feature                               | Desktop                             | Phone                               |
| ------------------------------------- | ----------------------------------- | ----------------------------------- |
| Welcome conversation for a new person | `first visit`, `first visit: no AI` | `first visit`, `first visit: no AI` |
| Pick your AI and copy its prompt      | `first visit`                       | `first visit`                       |
| 'Your room is ready' dialog           | `first visit`                       | `first visit`                       |
| Welcome row in the Inbox              | **none**                            | **none**                            |

## `lib/studio`

| Feature                                                                    | Desktop                                     | Phone                                      |
| -------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| Buttons, badges, cards, fields, checkbox, switch, radio, select, tabs      | `story …` (seen), design-system-browser.ts  | `story …` (seen), design-system-browser.ts |
| Dialog: focus stays in, Escape closes, page does not scroll                | `story …` (seen), design-system-browser.ts  | `story …` (seen)                           |
| Sheet from the side                                                        | `story …` (seen)                            | `story …` (seen), design-system-browser.ts |
| Drawer from the bottom on a phone                                          | `story …` (seen)                            | `story …` (seen), refs-chips-browser.ts    |
| Dropdown menu, popover, tooltip                                            | `story …` (seen), composer-paste-browser.ts | `story …` (seen)                           |
| Alert dialog to confirm                                                    | `story …` (seen)                            | `story …` (seen), room-layout-browser.ts   |
| Icons and spinner                                                          | `story …` (seen)                            | `story …` (seen)                           |
| Parts that only the stories use (table, sidebar, pagination, accordion...) | `story …` (seen)                            | `story …` (seen)                           |

## `lib/components`

| Feature                                | Desktop                                    | Phone                                      |
| -------------------------------------- | ------------------------------------------ | ------------------------------------------ |
| Avatar of a person, an agent or a room | `gallery` (seen), refs-chips-browser.ts    | `gallery` (seen)                           |
| Stack of faces with +N                 | `gallery` (seen)                           | `gallery` (seen)                           |
| Confirm dialog                         | **none**                                   | room-layout-browser.ts                     |
| Empty, loading and error blocks        | `gallery` (seen), design-system-browser.ts | `gallery` (seen), design-system-browser.ts |
| Field with label, hint and error       | `gallery` (seen), design-system-browser.ts | `gallery` (seen), design-system-browser.ts |
| Hover card and tap tooltip             | `gallery` (seen)                           | `gallery` (seen)                           |
| Picture picker with drop               | **none**                                   | **none**                                   |
| List you sort by dragging              | **none**                                   | **none**                                   |

## `lib/ui`

| Feature | Desktop                 | Phone                   |
| ------- | ----------------------- | ----------------------- |
| Heading | application-profiles.ts | application-profiles.ts |

## `web/app-document`

| Feature                                            | Desktop                 | Phone    |
| -------------------------------------------------- | ----------------------- | -------- |
| Frame that keeps an app's page apart from the chat | app-document-browser.ts | **none** |

## `web/service-worker`

| Feature                                     | Desktop  | Phone    |
| ------------------------------------------- | -------- | -------- |
| System notification, click opens the thread | **none** | **none** |
| Dot on the installed app's icon             | **none** | **none** |

## `web/dev`

| Feature                        | Desktop                                             | Phone                                               |
| ------------------------------ | --------------------------------------------------- | --------------------------------------------------- |
| Component gallery page         | `gallery fixtures` (seen), design-system-browser.ts | `gallery fixtures` (seen), design-system-browser.ts |
| Fixtures that CI opens         | `gallery fixtures` (seen), room-layout-browser.ts   | `gallery fixtures` (seen), room-layout-browser.ts   |
| Fixtures that CI does not open | **none**                                            | **none**                                            |
| Studio stories                 | **none**                                            | **none**                                            |

## What the check hides or ignores

Each place where the check does not compare something, and what compares it instead. **Nothing** means that a change there is not seen. Add a row here when a scenario masks, holds or replaces something.

In one scenario:

| Scenario                                                                           | What is not compared                                                                                                                                                                        | Why                                                                                               | What compares it instead                                                     |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `first steps`, step "join a room of the company"                                   | The picture of the round room icons in the dialog (a mask). Their names are compared                                                                                                        | Their edges change by a few pixels when the room comes up behind                                  | The step before, "a free handle", has the same list with no mask             |
| `voice message`, step "record one second, then pause"                              | The picture of the recording bar (a mask) and the length of the recording. Its buttons and names are compared                                                                               | The wave follows the fake microphone                                                              | **Nothing** compares its look. voice-message-browser.ts checks that it works |
| `agent cards`, step "turn it off in the card"                                      | The focus after the press on the switch                                                                                                                                                     | The browser takes the focus away now and then while the switch waits for the server               | **Nothing**                                                                  |
| All that open a pane of the room on a desktop, except `side panel`                 | The focus and the tip of the "Add tab" button after the press                                                                                                                               | The tip is now and then where the button was before                                               | `side panel` compares the focus and the pointer as the person leaves them    |
| `pin a link`, step "take it out", and `agent work`, step "accept it", on a desktop | What the pointer shows at the place of the last press. The pointer goes to the corner                                                                                                       | The message that comes under it has its toolbar sooner or later                                   | `message actions` compares the toolbar of a message                          |
| `thread menu`, step "its status"                                                   | The snackbar "Thread marcada como feita". The step waits until it is gone                                                                                                                   | It leaves after 7 seconds, and the list beside loads again in that time                           | `rows that leave` shows the same snackbar                                    |
| `sign out`, `sign out everywhere`                                                  | The app's own read of `/api/me` after the sign-out. It gets no answer                                                                                                                       | Its 401 can open `/login` before `/login?out=1`                                                   | **Nothing** compares which page is first                                     |
| `sign out`, `sign-in errors`                                                       | Studio. It does not answer                                                                                                                                                                  | It is an outside service                                                                          | **Nothing** compares a sign-in that works                                    |
| `home: no agent`                                                                   | The time that the read of the account takes. The scenario holds the read                                                                                                                    | The line "Atualizando…" shows only during the read                                                | The scenario itself: one step with the line and one step without it          |
| `first visit: no AI`                                                               | The unread line of the room. The scenario marks the room as read                                                                                                                            | It shows or not, because two dialogs cover the room                                               | `room` shows the unread line                                                 |
| `broadcast: write`                                                                 | The thread in the seconds after the send. The scenario loads the page again                                                                                                                 | The page reads the list of doc versions one time, sometimes too early                             | **Nothing**                                                                  |
| `broadcast: follow`                                                                | The order of a direct message and its thread in the list. A later message makes one of them newer                                                                                           | The server reads the time two times for one message                                               | **Nothing**                                                                  |
| `doc not saved`                                                                    | The save of the doc while its socket is cut                                                                                                                                                 | The scenario needs unsaved text                                                                   | Its first steps write and save with the socket open                          |
| `agent cards`, `the team's agents`                                                 | The server's own answer about the computer, the limits and the context of an agent. The scenario puts them in the answer                                                                    | Only a runner on a real computer reports them                                                     | **Nothing** in this check compares the server's part                         |
| `the connections of a room`                                                        | The server's answers about connected apps. The scenario gives all of them                                                                                                                   | No MCP server can be reached in CI                                                                | **Nothing** in this check compares the server's part                         |
| `reminders`                                                                        | The server's reading of when a reminder runs. The scenario gives the answer after the first step                                                                                            | No model answers in CI                                                                            | **Nothing**                                                                  |
| `incoming call`, and the calls                                                     | The call service. It is a stand-in                                                                                                                                                          | It is an outside service                                                                          | **Nothing** compares a real call                                             |
| `lock of this device`                                                              | Face ID and the passkey. A stand-in says yes, says no or waits                                                                                                                              | No person is there to show a face                                                                 | **Nothing**                                                                  |
| `lock of this device` on a phone                                                   | It does not run there                                                                                                                                                                       | The "back" button behind the lock is now and then not in the accessible tree, with the same build | `lock of this device` on a desktop                                           |
| The five `alerts` scenarios, `offer of notifications`                              | The browser's permission and the alert itself. A stand-in gives each answer                                                                                                                 | The browser of the run has nobody to ask                                                          | **Nothing**                                                                  |
| `edit my agent`                                                                    | The local agent runner. The scenario gives its answers                                                                                                                                      | Only a runner on a real computer has them                                                         | **Nothing**                                                                  |
| `the queue of my agents`                                                           | How many times the page gives the warning `derived_inert`. Only the first one is kept                                                                                                       | The number is now and then different, with the same build                                         | The first warning: the report shows when it comes or goes                    |
| `add an agent from my computers`                                                   | The server's list of computers and agents. The scenario puts a computer and the new agents in it                                                                                            | Only a runner on a real computer reports them                                                     | **Nothing**                                                                  |
| `an app of the room`                                                               | The check of an HTML file. A stand-in finds nothing bad                                                                                                                                     | No model answers in a run                                                                         | **Nothing**                                                                  |
| `an app of the room`, the link to share                                            | The token of the link. It is always the same                                                                                                                                                | It is new in each run                                                                             | **Nothing**                                                                  |
| `webhooks`, `bots of a room`                                                       | The secrets, the tokens and the addresses with a secret in them. They are always the same                                                                                                   | They are new in each run                                                                          | **Nothing**                                                                  |
| `webhooks`, `bots of a room`, the steps that copy                                  | How long "Copiado" stays. The scenario keeps it for 6 seconds                                                                                                                               | It leaves after 2 seconds, about when the picture is taken                                        | **Nothing**                                                                  |
| `scroll: phone keyboard`                                                           | A real keyboard. The scenario makes the visual viewport shorter, as an iPhone does                                                                                                          | Chromium has no phone keyboard                                                                    | **Nothing** compares a real phone                                            |
| `scroll: older messages`                                                           | Each timer of 10 seconds in the page, which the scenario makes 2 minutes: the notice 'Sem conexão. Reconectando…' of a slow page, and the limits of a room command and of a room that loads | It holds the page for two steps, which can take longer on a slow machine                          | **Nothing**                                                                  |
| `scroll: unread line`, and its two other orders                                    | The app's own timing. The scenario waits for the saved copy of the room, or holds the read that fills it                                                                                    | The chat draws other rows when the room opens before that read ends                               | The three scenarios: all the news, a part or none                            |

In all scenarios:

| What is not compared                                                                                                                                                                                                  | Why                                                           | What compares it instead                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Color changes of 6 or less, of 255, in a channel                                                                                                                                                                      | Nobody sees them                                              | **Nothing**                                                                                                  |
| The part of a page that is not on the screen, as a picture                                                                                                                                                            | The picture is the screen                                     | The accessible tree has all that the page has made. Steps that scroll show some of the rest                  |
| What a step shows before the page rests: a loading state, a movement, a line that comes and goes                                                                                                                      | It depends on the time                                        | `home: no agent` for the line of the home. For the rest, **nothing**                                         |
| In the steps with `behind` (`first steps`, `home: no agent`), a change while the page is recorded. Such a step is recorded two times in a row. If they are not the same, it waits and starts again, up to three times | A read behind can start at that moment                        | The state after the change                                                                                   |
| In the same steps, code files that still load after 2.5 seconds with nothing else                                                                                                                                     | The app gets its other code behind, for many seconds          | The list of changed lines that ran, and the sizes                                                            |
| Animations and the text cursor in the picture. Most scenarios use reduced motion                                                                                                                                      | A picture in a movement is different each time                | `rows that leave` runs the animations and compares the end                                                   |
| The pill with the day, 5 seconds after a scroll. Each step waits until it is gone                                                                                                                                     | It leaves on its own time                                     | `room`, step "scroll up"                                                                                     |
| The `nonce` in the address of the frame of an app                                                                                                                                                                     | It is new in each run                                         | **Nothing**                                                                                                  |
| Elements with no role and no name, and states that are not in the list `STATES` of `scripts/evidence/driver.ts`                                                                                                       | A screen reader does not say them                             | The picture, if they have a look                                                                             |
| The value of ids, times and file names in a request or a tree. They become `{id}`, `{time}` and `{file}`. The ids of the seed keep a name                                                                             | They are new in each run                                      | **Nothing**                                                                                                  |
| How many times, when and in which order the page reads. A read that only some repeats do is not reported                                                                                                              | It depends on the time                                        | A read that a build always does and the other never does is reported                                         |
| The order of the writes and of the console messages in a step                                                                                                                                                         | They are sorted                                               | **Nothing**                                                                                                  |
| The typing signal and the commands that only read count as reads                                                                                                                                                      | They change nothing                                           | As the reads above                                                                                           |
| Requests to `/api/metrics/`, `/api/me/settings-usage` and `/assets/`                                                                                                                                                  | Their number depends on the time and on the build             | The sizes of JavaScript and CSS are compared. For the two others, **nothing**                                |
| Console messages that are not an error or a warning, the messages of the graphics driver and "Failed to load resource"                                                                                                | The first are for developers, the second depend on the runner | The failed answers of the server are compared, with their status                                             |
| A layout shift under 0.02, or one that changes between repeats of one build                                                                                                                                           | It depends on when a frame falls                              | The picture after the step                                                                                   |
| The service worker (blocked) and all requests to other addresses (blocked)                                                                                                                                            | Nothing leaves the machine                                    | **Nothing** in this check                                                                                    |
| The bottom bar of the phone is off (`PHONE_BOTTOM_BAR`)                                                                                                                                                               | It is behind a flag                                           | `phone bottom bar`, `phone bottom bar: places`, `phone bottom bar: rooms`, `phone files history: bottom bar` |
| The work that the server does later with an alarm                                                                                                                                                                     | The clock of the run is in the future                         | The `broadcast` scenarios, which have `EVIDENCE_ALARMS`                                                      |
| The models are off                                                                                                                                                                                                    | They are outside services                                     | **Nothing**                                                                                                  |
| The gallery stories in desktop dark and in phone light                                                                                                                                                                | They would repeat the same drawing                            | The stories in desktop light and in phone dark                                                               |

The report names each step that did not rest in 9 seconds. It is compared as it was then.
