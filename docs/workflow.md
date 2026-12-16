# Workflow

## Set up

1. Install Bun 1.4.4. Make sure that `bun --version` shows 1.4.4.
2. Run `bun install --frozen-lockfile`.
3. Copy `.dev.vars.example` to `.dev.vars`. Set `OPENROUTER_API_KEY` and `SESSION_SECRET`.
4. To skip the sign-in in local development, set `DEV_EMAIL`. It works only on a loopback host.

## Develop

| Command                  | Result                                                                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run dev`            | Starts the Worker at http://127.0.0.1:8797. Wrangler builds the browser app into `dist/` first.                                                |
| `bun run dev:app`        | Starts the Worker (8787) and Vite (5173) with hot reload. Open http://127.0.0.1:5173/.                                                         |
| `bun run dev:components` | Starts Vite with hot reload. Open http://127.0.0.1:5173/dev/gallery.html (components) or `/dev/design-system.html?id=<story>` (design system). |

Rules:

- Use `127.0.0.1`, not `localhost`. OAuth needs a loopback IP address.
- To change the local identity, open `/api/dev/as?email=<email>`.
- Local emails go to `.wrangler/tmp/email/`.
- Use test data only. Do not use real rooms, names or emails in tests or screenshots.
- `bun run dev` runs with `--local`: the `AI` binding (Workers AI) is always remote, and a remote binding needs a valid `wrangler login` or `CLOUDFLARE_API_TOKEN`. Without them the dev server did not start, so nobody could test a change locally. Locally, dictation (Whisper) does not work. Everything else does.

## Screens

Each change that a person can see gets screens from local development before its pull request merges (Gui, #4723).

1. Set `DEV_EMAIL` to a test email (for example `ana@example.test`) in `.dev.vars`, and `SESSION_SECRET` to any random string.
2. Run `bun run dev`. Wait until http://127.0.0.1:8797/api/me answers with the test email.
3. Run `bun run screens -- --hover`. It makes a new room "Sala de teste" with three test messages and saves the room at 1440 px (still and with the mouse over a message), the room at 390 px, the home at 390 px and its + sheet at 390 px (`--edit-room` adds the room menu and the edit dialog at 1440 px; `--agents` adds "Seus agents nesta sala" with the runner's agent and two sessions opened by hand (one switched off), each with rename and remove, from faked data, and the @ list with an agent that has no process next to a hand-opened Claude, and without the hand-opened Claude that is switched off; the run fails if one is missing; `--rename` adds an agent that is on, on a machine that is offline, with its `deco-chat watch` button, and a profile with no plan reading, which names `deco-chat statusline`; it also saves the `claude mcp add` command, the freestyle.sh token command, the `deco-chat login --paste` page without a code and the page of a mention e-mail link) in `.screens/<branch>/`.
   - If your change needs another state (a thread, a reaction, a dialog), add the steps to `scripts/screens.ts` in the same pull request.
   - `--smart-inbox` adds the smart Inbox v5 (approved mock): at 1440 px in light and dark, the rail's cube opens it with the sidebar's Conversas (threads and rooms) and DMs, a test agent's review in the chat and the doc "Hoje" with "Uso da semana" and "Precisa de você"; "Seus agents" on Agents (today's list of agents) and on "Uso e ritmo" (the agents and their usage are faked). At 390 px in light and dark, the foot bar's Inbox, Threads and Salas, and "Seus agents" on both tabs. Then a failed read, and a normal person with no agent (everyone has the smart Inbox) at 1440 px and 390 px in light and dark: their own Inbox, made on the first open, with the review's hint. It deletes the local waits of the test person first. The run fails if Equipe shows, if a tab, an agent stage (listening, working, off), a "Ligar como" or the usage card is missing, or if the phone's Inbox starts with the usage.
   - `--react` adds a reaction. `--popin` makes a room with twelve test messages, puts the mouse on the chat and records a video at 1440 px: a colleague's new message, your own message and a new reaction pop in (screens while the row opens and after), the colleague adds the same reaction (the chip bumps and its number rolls up) and you take yours back (the number rolls down), then the colleague takes theirs back (the number rolls to 0 and the chip folds away), then a reload. It also makes a room with two messages and, at 1440 px and 390 px in light and dark (a video of each light run), saves the conversation at the foot of the chat next to the composer, a new message while it comes in and after, and at 1440 px a link to a message in the middle of a long chat (it must be centered, not at the bottom). The run fails if a row of the first draw or of the reload pops in, if the chat is not at the bottom after a new row, if a count is wrong, if the short conversation is not at the foot of the chat, or if the link does not show the message. `--link` opens a copied link to an old message in a new tab. `--dm` opens "Nova mensagem" with a colleague (an account on the test email's domain). `--people` adds that colleague, with a name, to the test room and opens Equipe at 1440 px, then writes them a DM and saves the home's list: the run fails if their email is not under their name in either place. `--resume` makes six threads (one pinned) and a second room, then at 1440 px and 390 px (with a video of each) leaves a thread and comes back, opens threads and checks that the sidebar keeps its order (newest made first), follows a link to a thread and to a message, and clicks the open room. Each screen is checked: the run fails if the app shows something else. `--marks` uses the Markdown shortcuts of the composer, shows the marks in the messages, and selects text in the field to show the line of shortcuts. `--settings` opens Settings › Cloud agents at 1440 px and 390 px. It checks that the section is not drawn again when `/api/me` is read again, then takes each state of the Studio pickers (search, projects, loading, no projects, error). It stubs the page's own Studio routes with test organizations and projects, so it needs no Studio. `--center` fakes a new version, an invite, a message request and notifications that are off. It saves the phone's Chats list and room in light and dark, and the room at 1440 px. `--audio` opens the call's gallery fixture (`CallFixture`) with test microphones and outputs (the microphone's level meter shows a fixed level). It saves the "Mais opções" menu at 1440 px and 390 px, the menu after a change and a reload, the menu after "Cancelamento de eco" is turned off and the page reloads (it stays off), a person's menu with their volume at 150% (right-click on their tile), the menu without `setSinkId` (no output list), and the camera's dialog with a second test camera in the list and "Espelhar minha imagem na call" on. `--search` makes a room where two test people talk. At 1440 px it searches by words, by a person and by both, then clears the search with ×, Esc and Backspace. The run fails if the Search pane stays open, or if the pane that was open before does not come back. At 390 px it opens the search from the top bar and picks a person. `--image` sends two drawn images and opens the second in the full-screen viewer. It saves the image at fit, after a click (zoom), after ← (the previous image), and at 390 px. `--threadmenu` makes a room with threads. At 1440 px it opens a thread's menu in the inbox with a right-click, copies the thread's link, marks the thread done, and opens the menu under the Done chip ("Reabrir thread"). At 390 px it opens the menu with a long press in the drawer and marks a thread done. The run fails if the clipboard does not hold the link, if the long press opens the thread, or if the thread is not under the Done chip. `--webhooks` makes a room with a thread and answers the thread's `/hooks` routes with an in-memory fake (and a test PNG for the picture route). At 1440 px it opens the thread row's menu, then "Webhooks": the empty state, "Novo webhook" (made at once, named Webhook, its card open), a rename, a picture set from the row, a picture over 256 KB refused, and the revoke confirmation. Then it opens the main thread's menu with a right-click on the room's name on top of the sidebar, its Webhooks dialog (the text says the room's main conversation) with a new webhook, and the room's menu in the rail with "Webhooks", which opens the same dialog. The run fails if the new URL is not on screen, if the revoke leaves the webhook in the list, or if the rail's dialog does not list the main thread's webhook. `--webhook-message` makes a real webhook on a thread and posts a test line through its URL, next to a message of the test email. It saves the thread at 1440 px and 390 px in light and dark, a close-up of the message, and the room search with the hit of the webhook at 390 px. The run fails if the message has no tag, or if the tag does not read "BOT" with "Mensagem enviada por um bot" as its tooltip and its screen reader text (`--before` takes the same screens without this check). `--webhook-identity` makes a real webhook on a thread and posts a test line through its URL, next to a message of the test email. It saves the thread at 1440 px and 390 px in light and dark, the inbox row and the inbox search at 1440 px, and the room search at 390 px. The run fails if the thread shows the "working" bar for the webhook, if a view shows the handle of the bot or its `@webhook.invalid` address, or if a view does not show the name that the webhook was given (`--before` takes the same screens without these checks). `--topbar` makes a room with 14 threads and at 1440 x 700 px scrolls the sidebar, opens ⋮, opens the Doc (chip), closes it with ×, opens a thread with its Doc and goes back with ←. The run fails if the room's name scrolls away, or if a step does not show. `--choices` connects a test agent (OAuth, as the test email), posts a message with choices for the room (not with the opener of `claude-plugin/hooks/question.sh`: those questions are in the composer, see `--composer-ask`), and picks "Outro…" at 1440 px (Portuguese) and 390 px (English). The run fails if the line "Escreva sua resposta…" does not show, if the click alone answers the question, or if the typed answer does not reach `permission_wait`. At 1440 px it also types a long text in the composer, then picks BLACK15 and LOJA15: the run fails if the box does not hold the option on the first line and the typed text under it. Then it posts a question with a very long option and opens its tooltip (a hover at 1440 px, a tap at 390 px). The run fails if the thread gets a horizontal scroll, if the option loses its full text, or if the tooltip does not show the full text. `--dmunread` has a colleague write a DM to the test email and saves, at 1440 px, the rail and the DM list: the rail's red number and no dot on the left of the DM's row (`--before` takes the same screens without failing on the dot). `--searchlink` pastes a link in the search dialog (Cmd+K), at 1440 px in Portuguese: a link to a thread of a room in your list, the thread after Enter, a link without the scheme to a room that is not in your list, and a link to another site. At 390 px in English it pastes the link to the thread. The run fails if the link is not the one selected row, if the empty text or an error line shows with it, if Enter reloads the page, or if the other site's link gets a row. `--searchrecent` opens a room's main, one of its threads and a second room, then opens the search dialog (Cmd+K) with nothing typed, at 1440 px in Portuguese: the dialog, the thread after Enter, the dialog there, the dialog with text typed, and the dialog after a reload. At 390 px in English it saves the dialog. The run fails if "Recentes" is not the first group, if the place on screen is in it, if its first row is not the place you were in before, if Enter reloads the page or opens another place (three times in a row), or if typing keeps the group. `--ask` connects a test agent and answers with Aprovar each permission that an earlier run left in the user center. It posts a question with its own options in a new room: at 1440 px it saves the home with the row ("Responder", no Aprovar), clicks Responder, saves the room (the agent's message is signed with its @name, not "agent") and picks an option in the composer's request there. Then it posts a permission question: it saves the home with "Seu agent precisa de você", clicks Aprovar there and saves the home again; at 390 px it saves the Chats list with the row. The run fails if a question with its own options shows Aprovar, if the agent's message has no @name, if Responder does not open it in its room, if an answer does not reach `permission_wait`, or if the row stays. `--permission-card` connects a test agent that asks, in a room named "Example Agent", for a long Bash command and for an MCP tool. It saves the home at 1440 px and a close-up of the user center, the card with its command open, the card at 1024 px, and the Chats list at 390 px, in light and dark. Then it clicks "Ver na sala" (the room must open), opens "Aprovar os 2 pedidos" (its list must have both requests) and cancels it, clicks Negar (`permission_wait` must read deny, and the bulk button must go with one request left), and approves the last two requests with the bulk approval (`permission_wait` must read allow for each). The run fails if one of these checks fails, if the open command is not complete, or if it scrolls sideways (`--before` takes the same screens without the new controls and checks). `--receipts` makes a room where the test email writes, its test agent reads and a second test person opens the room: the message shows both faces and their popover (close-ups in Portuguese and English; the pointer goes slowly from the faces to the popover and the run fails if it closes on the way), then the person's face moves to the agent's reply when they open the room again, at 1440 px and 390 px. A second room has a message that six people and six agents of different clients saw: the stack shows three faces and +9, and the popover groups People and Agents under their labels, keeps about six rows and scrolls inside (close-ups at the top and scrolled down). The DM's popover, only people, has no labels. Two more rooms show the same popover from an agent-only stack: one agent that only received the message ("recebeu"), and agents that finished or stopped ("terminou", "parou"), at 1440 px, and a tap on the faces at 390 px. The run fails if a popover has no "Visto por" title. In their DM the person turns "Confirmação de leitura" off (Settings at 1440 px): the message shows no face, and it comes back when they turn it on. The run fails if a message does not have the faces it should. `--enter` types two lines with Enter between them in the composer at 390 px (touch only), then sends with the send button, and at 1440 px sends with Enter. The run fails if Enter sends on the phone, or does not send on the computer. `--optimistic` holds the page's `msg` and `react` commands in the room's socket (Playwright `routeWebSocket`), at 1440 px and 390 px: it saves a sent message while it is "enviando…" (the box is empty at once), the same message as "Não enviada" after the request's timeout, and after "Tentar de novo" (the room's copy in its place, once). At 1440 px it also saves a reaction that moved before the room answered. The run fails if the box does not empty, if the row is not dimmed, or if the retried message is not exactly one row. `--codecopy` sends a message with a code block. At 1440 px it checks that the copy button is hidden until a hover, saves the hover, clicks the button and checks the clipboard (the code, without the fences), then saves the check. At 390 px (touch) it checks that the button always shows. The run fails if one of these checks fails. `--tilde` connects a test agent that posts a message with `~` as "about" (`~US$9,7k ... (~US$6,7k`) and one with `~~text~~`, at 1440 px. The run fails if the first message has struck text, or if `~~text~~` is not struck. `--agentgroups` connects two test agents of the test email, and each posts two messages in a row, at 1440 px and 390 px. The run fails if each agent does not start its own group with its own name. `--footer` makes a room where a test agent finished one of the test email's messages and stopped on another, at 1440 px in English: the finished message has no "did it" line, only the agent's face ("ended" on hover), and hovering the other message's face opens the seen popover with the message's hover bar hidden. The run fails if the "did it" line is there or the hover bar shows under the popover. `--agentchip` makes a room where the test email types `@claude` in the composer and sends it, then a second test person opens the room in Portuguese and in English, at 1440 px. The chip reads "@claude" in the composer and to the author, and "claude de Ana Souza" and "Ana Souza's claude" to the other person. The run fails if a chip has other text. `--agents-wizard` fakes four computers and your agents. At 1440 px and 390 px it saves "Seus agents" closed and open, step 1 of "Adicionar agent", the name step, "Outras formas de conectar", the new agent in the list, and its error a minute later (a fake clock). The run fails if the usable computers are not first, if an agent that is not installed can be picked, or if the name is not the next free one. `--agent-seats` writes, in local D1, an agent of the test email (bugmac) with its one room row in the test room and two processes of it that listen there, and opens "Seus agents" at 1440 px and 390 px. The run fails if the agent is not exactly one row, or if the page throws a duplicate key. `--agent-stages` fakes fourteen of the test email's agents, one in each stage (shared/agentStage.ts): sending, opening on its machine, starting, listening, working, waiting for its session, reconnecting, the five errors (the runner did not answer, the Claude did not take its agent, the Claude did not start to listen, the CLI is too old, the machine is offline), each with its switch off, a switch that the server turned off with the reason (it fell), and a session opened by hand that fell (no switch, only remove). It opens "Seus agents" at 1440 px and 390 px. The run fails if a row is not in its stage, if the fallen session opened by hand has a switch, or if an error row does not show its whole status and its fix (shared/agentStageText.ts). `--agent-opening` fakes your agents while they open and saves the foot at 1440 px in Portuguese and English: one Codex agent ("Abrindo o Codex…") and a Codex with a Claude ("Abrindo seu agent…"). The run fails if the foot has other text. `--agent-remove` fakes three of the test email's agents and the remove, and at 1440 px and 390 px saves the removed agent's row as "encerrando…" (a spinner, its controls disabled), the list after its runner reported it killed (the row is gone), and the line that says the computer is offline when an agent of an offline computer is removed. The run fails if the row does not say "encerrando…", if its switch is not disabled, if the row stays after the report, or if the offline line does not show. `--agent-usage` connects a test agent of the test email that posts in a new room, and fakes a plan usage on its row of the room's agents answer (`mine[].usage`: a fake account dev@example.com on Max 5x, 42% of the 5 hours, 17% of the week). At 1440 px (Portuguese) and 390 px (English) it saves "Seus agents" open and the agent's card (a click on its avatar), with a close-up of the card. The run fails if the card's "Usage" section does not show the account line and the 5-hour and weekly meters, or if a row of "Seus agents" shows usage (`--before` takes the same screens without the checks). Then it saves, at each size in light and dark, a close-up of the card for each state of the plan's pace: what will be left, on pace, what will run out, a window that just started and an old reading. The run fails if a card shows another state, or if the card cuts its content. `--tweet` sends a message with a link to a public post on X with a video, at 1440 px. It saves the card under the message, then plays the video in the card and saves it again. The play needs Google Chrome (the browser of Playwright has no H.264): without Chrome, the run does not check the play. At 390 px it saves the card. The run fails if the card or its video does not show, if the video does not play, or if the card makes the phone scroll sideways. `--holdmusic` opens the call's gallery fixture with only the test email in the call and each state of the hold music: playing (the spinning disc with the song's cover from decocms.com, the level bars, Próxima, and the line in the call's panel), waiting, blocked by the browser (a play button) and off, at 1440 px, and playing at 390 px. The run fails if a state, the cover or the panel's line does not show, or if "Desligar a música" does not turn the card to off. `--composer-ask` connects a test agent and posts asks as the plugin's hooks do. At 1440 px (Portuguese) and 390 px (English) it saves the permission in the composer's place, "Outra coisa…" (the composer, with the request's pill and typed text; Esc at 1440 px and the pill at 390 px go back), the approved permission's compact line, a typed answer to a permission sent as a deny, a permission for a tool with no arguments (no input box) and one with an object (its fields, a long one cut and then opened), a slider of three asks (a question, a permission and a plan), its Revisar step, and the thread after "Enviar tudo". Then it makes a thread with every task done and a public question with choices: it saves the normal composer while the question waits, answers it, has the agent post its delivery, and saves the mark-done request, its pill, and the result: Enter marks the thread done at 1440 px, and "Ainda não" at 390 px keeps it away after a reload. A second test person opens, at 1440 px, a room where asks still wait and the room after "Enviar tudo". The run fails if an ask shows in the thread body, if an answer does not reach `permission_wait`, if the typed answer is not a deny, if an empty input shows a box, if the input scrolls sideways, if the approve option is not "Approve" in English, if the request stays after its answer, if a compact line is missing, if the mark-done request shows while the question waits, if "Marcar feito" does not mark the thread, if "Ainda não" comes back, or if the other person sees an ask. `--approval-run` connects a test agent that asks eight permissions of MCP tools in a row, and the test email approves each one in the composer. At 1440 px (Portuguese) and 390 px (English) it saves the run as one line ("Aprovado 8 · computer ×3 · javascript_tool ×2 · +3"). The run fails if the approvals are not one static line (no button, no approval's own line). `--auto-approve` connects a test agent that asks, as `permission.sh` does, for claude-in-chrome's navigate to a URL on studio.decocms.com. At 1440 px (Portuguese) and 390 px (English) it saves the request in the composer, with "Aprovar sempre para studio.decocms.com" ("Always approve for studio.decocms.com") as the option after Aprovar. It picks that option (`permission_wait` must read "Aprovar"), asks again with the same tool and host (the room must approve it at once, with no request in the composer), and saves Equipe › your agents with the rule and its count. The run fails if a step does not show, if the option is not the second one or does not name the host, if the second ask is not approved by the rule, or if the rule list does not count it. `--callnotes` posts the call's own lines through the recorder's routes (it needs `RECORDER_SECRET` in `.dev.vars`): a transcript line whose speaker is not one person of the call, the recording's time notice, the recording's summary with its link and a failed recording. It saves the room at 1440 px and 390 px. The run fails if a line shows the name or the cube of @vibe, or does not show as the call's ("Call" and a phone), or if the summary has no recording link. `--msgref` connects a test agent that names its earlier message as a bare `#m<id>`, next to a pull request number (`#1324`), at 1440 px (Portuguese) and 390 px (English). It saves the message, and the room after a click on the link. The run fails if `#m<id>` is not one message link with the author and the start of the text as its tooltip, if the bare number is a link, or if the click does not go to the message. `--threadlink` connects a test agent that opens a thread and names it in main as `[Vitrine de verão](#e<id>)`, the form `start_thread` hands it, at 1440 px (Portuguese, light and dark) and 390 px (English). It saves the message and the thread after a click on the link. The run fails if the link is not the thread's chip with its title, or if the click does not open the thread. `--before` takes the same screens without the checks. `--moved` connects a test agent that makes a thread, posts in main and moves that message into the thread (`move_message`), at 1440 px in Portuguese. It saves main with the quiet line ("＠… moveu uma mensagem para “Cupom de Black Friday”" and "ver mensagem"), and the thread after a click on the link. The run fails if the line or its link is missing, or if the click does not show the message. `--done-avatar` makes a room with two open threads and two done threads (one of a colleague). At 1440 px, light and dark, under Todas and Done, it saves the sidebar and a close-up of the rows. The run fails if the avatar of a done thread is not at 45% or the avatar of an open thread is not at 100%. `--digits` makes a room with twelve threads (three of a colleague, two done). At 1440 px, under each chip (Pra você, Todas, Done), it saves the inbox at rest (no hint shows) and presses the modifier with 2. Under Todas it also puts the pointer on the third row and saves the row with its hint (the modifier and the digit, for example ⌘3). It also presses the modifier with 5 from the composer, saves the row's tooltip, and searches. At 390 px it saves the drawer. The run fails if a row has the wrong hint, if a hint shows with no pointer on its row, if the pointer on a row does not show its hint or moves a row, if two chips draw the same list, if the keys do not open the row at that place, if the search results take a hint, or if the phone shows a hint. `--drafts` makes a room with four threads. At 1440 px in Portuguese it types text in the composer of two threads and of the main thread without sending it, and saves the inbox from another thread: each of the two rows has the pencil and "Rascunho: …", and the room's name has the pencil. It saves the same after a reload, in light and dark, and after one draft is sent and the other is erased. At 390 px in English it saves the drawer with "Draft: …". The run fails if the row of the open thread shows a draft, if a row does not show its draft after you leave the thread or after a reload, or if a sent or erased draft stays on its row. `--sent-via` first opens Settings › Account at 1440 px as a new test person: "Mostrar de onde envio minhas mensagens" is on by default, so their users row and the switch must be on. Then it turns the setting on for the test email. It sends a message from the web composer, posts one with `sent_via: "ios"`, and connects a test agent that posts through the CLI (`x-deco-chat-cli`) with its model. Then it turns the setting off, waits until the room's copy of the setting is old (30 seconds) and sends one more message. At 1440 px (Portuguese) and 390 px (English), light and dark, it saves the room and Settings › Account with the row on. The labels are "· via Decochat for Web", "· via Decochat for iOS" and "· via Decochat CLI · Claude Opus 5.5" next to the time; at 390 px each is its own line under the name, without the dot. At the end the setting is on again (the default). The run fails if the new person's row or switch is off, if a label is missing, has other text, is cut or is not in its place, if the message sent with the setting off has a label, or if the row is missing or off.
   - `--agents-folder` fakes the room's agents (a runner's agent and a session opened by hand on this computer, and an agent on another computer), the local runner (`127.0.0.1:47321`: `GET /where`, `GET /ping`, `POST /folder`) and the local network permission (not asked yet, "prompt"), so no runner runs. It opens "Seus agents" at the foot of the sidebar, at 1440 px (light and dark; a phone has no runner). It saves the agent's row with its pencil (nothing under the row), the dialog that the pencil opens (the name and the current empty folder, with the warning and two suggestions), the error for a folder outside home, the save while the agent runs in another folder ("Restart in this folder" in the dialog), the dialog of the session opened by hand (the folder with its hint, no restart), the dialog of the agent on another computer (picture and name, no folder), and step 2 of "Adicionar agent" with the folder. The run fails if the page load reads the runner, if a state does not show, if a folder shows outside the dialog or in the other computer's dialog, if the name or the folder is not filled, if a suggestion does not fill the field, if the warning stays after the save, if the restart does not reach the runner, if the session opened by hand offers a restart, or if the add dialog does not save the folder before it adds the agent.
   - `--side-panel` makes a room "Sala do painel" and saves the side panel at 1440 px in light and dark: the card "Abrir nesta sala" with no pane open, the Doc opened from it with the Doc and Equipe chips in the panel column's header, the "+" menu, and Equipe open. Then it closes each chip with its ×. Then the window at 1100 px (no card; the panel button opens the panel) and the phone at 390 px (no change). The run fails if the card misses a pane, the bar has a chip with no pane open, Equipe is not the second chip, the room's top bar has the chips, or the card does not come back.
   - `--team` adds a colleague to the test room and fakes two of your agents (one on, one off) and one agent of the colleague. It opens Equipe at 1440 px and 390 px, then opens "Fila, setup e agents na nuvem" under your name. The run fails if your agents or "Conectar agent" are not under your name, or if the colleague's agent is not under theirs.
   - `--delete-room` makes a room "Sala pra apagar" and, at 1440 px, saves its menu with "Apagar sala", the confirm, and the app after the delete. The run fails if the app does not leave the room or if `/api/me` still lists it.
   - `--invite` opens Equipe's "Convidar pessoas" at 1440 px: the modal with two email chips and an invalid one, the Equipe pane after "Enviar convites" with its notice, then the modal from the top bar's button with the pending invites.
   - `--favorites` stars the test room in the sidebar's top row, then stars a second room from Cmd+K, at 1440 px. It saves the room with its star (and no Favoritos), Cmd+K before and after the star, the Inbox with Favoritos, your own DM without Favoritos, and the Inbox after a row's star takes a room out. It saves the Inbox in English, and the room at 390 px. The run fails if Favoritos shows in a room or a DM, if a star does not reach Favoritos in the Inbox, if the order is not the order of the stars, if the row's star does not take the room out, or if the phone shows a star or Favoritos.
   - `--agent-picture` makes a room with a test agent of yours that has its own picture, a channel bot and a webhook, each with a line and a reply that quotes it. It saves "Seus agents" with the rename field (change and remove picture), the chat and the search at 1440 px and 390 px, light and dark. The run fails if the agent's picture is not in the chat line or in the phone's search hit.
   - `--bot-existing` makes two rooms with a bot each and opens "Adicionar bot" > "Adicionar bot existente" in the second at 1440 px and 390 px, light and dark: the list with the first room's bot and the privacy notice, "Tenho o token" with a made-up id and token, and the "Remover bot" confirm of the first room's only bot (the last-room text).
   - `--livepin` pins a live site (the dev server's `llms.txt`) in the test room, opens Fixados and the live pin at 1440 px, and saves its window. The run fails if the window is inside the sidebar or does not fit the viewport.
   - `--emoji` opens the emoji picker of the composer at 1440 px: every emoji by category, the jump to Animais e natureza, a search for "gato" and for "dog", and Recentes after a pick. At 390 px it saves the sheet and a jump to Comida e bebida. It prints the time to the full list and the frames per second while the list scrolls. The run fails if the picker has 1900 emojis or fewer, or if "gato" does not find 🐈 first.
   - `--inbox-invites` fakes a pending room invite and a message request in `/api/me` (test data). It saves the home at 1440 px in Portuguese and English ("Convites e pedidos" on top of "Pra você") and the phone's Inbox (`/?inbox`) at 390 px. The run fails if the phone's Inbox says that nothing waits under them.
   - `--inbox-waits` makes a room "Produto" with three threads of yours: a test colleague's ask in one (an `m` wait in local D1), your agent's question in another (an `a` wait), and a weekly report by the colleague's agent in the third (its last line is made an agent's in the page's Inbox read, test data). At 1440 px (Portuguese light and dark, English light) it saves the Inbox's two parts ("Esperam por você" and "Só acompanhando"); in light also `j`'s focus, Enter (the room opens at the ask's message) and Alt+↓ (the next row opens). At 390 px it saves the phone's list. The run fails if the asks are not on top in priority order, or if the report has a priority.
   - `--inbox-room` makes a room "Produto" with three threads of yours. At 1440 px (light and dark) it saves the DM list with Pamela's notice (`/`), the Inbox's list in the sidebar after a click on its row (`/?inbox`), a thread open beside it, a send and Done. At 390 px it saves the phone, which opens the room alone.
   - `--prodcard` makes a thread where a test agent records a deploy and you then ask for a change. At 1440 px it saves the deploy card ("correções em andamento") with its `x`, the `x` with its tooltip, the thread after the `x`, and the card back after the agent verifies the deploy. The run fails if the `x` does not hide it, a reload brings it back, or the verification does not.
   - `--longmd` fills the composer with a text over 4000 characters at 1440 px and 390 px, and in English at 1440 px. It saves the line "Vai como arquivo .md" under the box, then sends it and saves the message with `mensagem.md` (`message.md` in English) and no text. The run fails if the line shows for a text of 4000, if the box does not empty, or if the message has the text.
   - `--typing` makes a room with a colleague, who types in the composer of a second browser. It saves the line "Bruno Lima está digitando…" over your composer at 1440 px and 390 px, and the room after the line goes. The run fails if the colleague sees their own line, if the line stays after the colleague empties the box, or if it stays 7 s after the colleague's tab closes.
   - `--group` adds two colleagues (accounts on the test email's domain) in local D1. At 1440 px it opens "Nova mensagem" (each row has a `+`), adds one colleague with the `+` (the chip, and "Criar grupo" disabled), adds the second (the two chips and "Criar grupo com 2 pessoas"), and clicks the button. It writes in the new group and saves it: it must have a DM's UI (the DM list as its sidebar with the group's row current, the group's faces in the bar, no Doc, no Equipe, no "Convidar pessoas" and no room document column, also after a room with its column open). Then it clicks a colleague's row in "Nova mensagem": the DM must open at once, and it writes in the DM and saves it. Then it saves the home with the group in "Conversas". At 390 px it adds the two colleagues in the sheet, then saves the Chats list (the phone's "Conversas") with the group's row and its group face, the open group (a DM's bar with the group's faces) and the open DM. The run fails if the new room does not have the two colleagues as members, if the click on the row does not open the DM, if the group is not in "Conversas" with its group face, if the group is also listed with the rooms, or if the open group does not have a DM's UI (for example, if it shows `section[data-room-document]`).
   - `--doc-message` makes a room with a thread that has a long doc, two tasks and a long chat. At 390 px it opens and closes the doc with the Doc button and with Back, scrolls the doc, sends from the thread's doc and from the room's doc, and edits the doc. At 1440 px it saves the doc beside the chat, closed, and in Expand. The run fails if the chat loses its place, the composer moves or loses its draft, the composer covers the last task, or a message goes to a different thread.
4. Look at each screen. If it does not show the change working, fix the change. Do not continue.
5. Run `bun run screens -- --hover --publish`. It pushes the screens to the branch `pr-screens` (no workflow runs there; the repository is public, so test data only) and prints the Markdown. Put it in the "Screens" section of the pull request.

## Check

1. Run `bun run check`. It runs types, the i18n check, unit and DOM tests, boundary checks and the format check.
2. If `check:guidelines` fails, read its output. It shows each new violation of the rules in `stack.md`, `folder-map.md` and `writing.md`.
   - Fix the new violation. Do not add it to the baseline.
   - If you removed old violations, the check also fails. Run `bun scripts/guidelines-check.ts --update`. Commit `scripts/data/guidelines-baseline.json`.
3. If `check:legacy-names` fails, a file has the old product name. Use the deco.chat name (see "The old name").
4. If you changed the browser, run the browser tests for that area (`test:*:browser` scripts in `package.json`). They need Playwright Chromium (`bunx playwright install chromium`).
5. If you changed the agent tools, run `bun scripts/agent-check.ts` against local development.
6. If you changed the router, the "Router bench" workflow runs `bun scripts/router-bench.ts` on main and on your branch and comments the scores on the pull request. Put the scores before and after the change in the pull request. This is a hard rule (AGENTS.md, rule 14). Every case must pass, also the production cases in D1 (table `router_feedback`: wake and every router action, each its own part), and a score must not go down. A case that fails runs two more times and passes if both pass. New behavior gets new cases in `scripts/router-cases.json` or `scripts/router-action-cases.json`.

## CI

The rule: quick CI on pull requests, long CI on `main`.

| Job (`.github/workflows/ci.yml`)                                                                                                                      | Runs on                     | Blocks the merge                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------- |
| `verify`: the release gate (pull requests only, see "The version"), then types, lint, unit and DOM tests (`bun scripts/check-ci.ts`), about 2 minutes | pull requests and `main`    | Yes                                                   |
| `browser-app`, `browser-ui`: real-browser tests                                                                                                       | `main` and manual runs only | No                                                    |
| `ci`: the result of the three jobs above                                                                                                              | pull requests and `main`    | Yes (on a pull request, the browser jobs are skipped) |

- Do not make a browser test run on pull requests. Do not make it block the merge.
- Two workflows run only when you add their label to a pull request, or when you run them by hand:
  - `app-hmr` (label `run-hmr`): hot reload of `bun run dev:app`.
  - `chunk-diagnostics` (label `run-chunk-diagnostics`): which modules go into each chunk of the browser build.
- The "Workers Builds" checks on a pull request are not required. Do not wait for them.
- `router-bench` (`.github/workflows/router-bench.yml`) runs only on a pull request that touches the router (AGENTS.md, rule 14), and by hand. It needs the `OPENROUTER_API_KEY` and `CLOUDFLARE_API_TOKEN` (D1 read only) repository secrets. It comments the scores on the pull request and fails when a case fails or a score goes down. It does not print the text of a D1 case, because the logs are public. If it fails, do not merge: fix the change or ask a human.
- `release-on-main` (`.github/workflows/release-on-main.yml`) runs on each push to `main`. When the version has no tag yet, it tags it and starts `publish-cli` (see "The version"). The deco.chat app is not built here: decocms/chat-desktop releases it (see "Publish the menu bar app").
- If CI on `main` fails, `.github/workflows/main-red.yml` opens an issue with the label `main-red` and mentions the commit author. When CI on `main` passes, it closes the issue.

## Build output

`bun run build:ui` builds the CLI (`bun run build:cli`: `public/cli.mjs` and `cli/cli.mjs`), then the browser app (`web/index.html` and the service worker) into `dist/`, together with a copy of `public/`. So the deploy serves at `/cli.mjs` the CLI of the deployed commit, with the `VERSION` of `cli/deco-chat.ts`. Do not commit `public/cli.mjs` or `cli/cli.mjs` (`.gitignore`). The Worker serves `dist/`. Wrangler runs this build before `wrangler dev` and `wrangler deploy` (`build` in `wrangler.jsonc`). Do not commit `dist/`.

The component gallery (`web/dev/gallery.html`) is not in `dist/`. `bun run build:gallery` builds it into `dist-gallery/` for the browser tests (`test:room-layout:browser` and the gallery part of `test:design-system`). Run it before these tests. Do not commit `dist-gallery/`.

Some other build output is in git. If you change the source, build it and commit the output in the same commit.

| Source                    | Command                        | Output to commit                                                                                                                                                                                                     |
| ------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `web/lib/studio/icons.ts` | `bun scripts/icon-sprite.ts`   | `web/lib/studio/icons.svg` (`bun run check:icons` fails if it is different)                                                                                                                                          |
| `shared/agentRules.ts`    | `bun scripts/agent-prompts.ts` | the `<!-- agent-rules:<name> -->` regions in `claude-plugin/skills/deco-chat/SKILL.md`, `claude-plugin/commands/{listen,setup}.md`, `public/llms.txt` (`bun run check:agent-prompts` fails if a region is different) |

Do not commit `dist/`, `dist-gallery/`, `dist-mcp/` or `.api-types/`. The build makes them.

## Text and languages

- Put each new UI string through `t("texto em pt")` and add its English text. `bun scripts/i18n-check.ts` fails if a key is missing.
- Write each public page in Portuguese and English.

## Tell people

If a person can see the change, say what changed in the release message in the project room. There is no changelog page.

## Release (deploy)

Each merge into `main` is a release. Workers Builds deploys the `chat` Worker (build command `bun run build:app-document && bun run build:mcp`, deploy command `npx wrangler deploy`, which builds `dist/` first).

**Warning: Never leave `main` red. A red `main` is a failed check on the newest commit of `main`.**

1. Open a pull request. Fill in each section of `.github/pull_request_template.md`. A change that a person can see needs its screens in the pull request first (see "Screens").
2. Rebase the branch on the newest `main` (`git fetch origin && git rebase origin/main`). Push it.
3. Enable automerge: `gh pr merge <number> --auto --squash`. Do not enable it on a visible change without screens in the pull request.
4. Wait for the merge. If `verify` fails, fix the branch and push again.
5. After the merge, watch the checks of the merged commit on `main` (`gh run list --branch main --commit <sha>`, `gh run watch <id>`). This includes the browser jobs.
   - A newer push to `main` cancels the older run. If your run is cancelled, watch the run of the newest commit on `main`. It contains your change.
6. If a check on `main` fails, open a new pull request with the fix at once. Use the same procedure. Do not start other work before `main` is green. The open `main-red` issue shows the failed jobs. It closes when `main` is green.
7. Look at the Workers Builds deploy in the Deployments tab of the Worker.
8. Check the change in production.
9. Report the release in the project room.

`bun run deploy` from a computer is for hotfixes only. Ask a human first.

The Worker `chat` (chat.decocms.com, in the deco Cloudflare account) deploys with Workers Builds. `wrangler.jsonc` is its configuration.

- Each push to `main` runs `bun run build:app-document && bun run build:mcp`, then `npx wrangler deploy`.
- Each push to another branch runs the same build, then `npx wrangler preview`. That makes a Worker Preview at `https://<branch>-chat.deco-cx.workers.dev`. The Preview uses the `previews` block of `wrangler.jsonc`: its own D1 (`chat-preview`), KV and R2 (`chat-preview-files`), its own Durable Object storage and its own `SESSION_SECRET`. It never touches production data. Preview URLs are public.
- To make a Preview from a computer: `npx wrangler preview --name <name>`. To delete it: `npx wrangler preview delete --name <name>`.

## Push to the Android app (FCM)

The Android app (package `cx.deco.android`) gets its push through Firebase Cloud Messaging, HTTP v1 (`src/fcm.ts`). Without the secret `FCM_SERVICE_ACCOUNT`, the Worker sends nothing to the app. The app can still register its device.

To turn it on (ask a human first: it is a secret of the Worker):

1. Make a Firebase project. Add an Android app with the package `cx.deco.android`.
2. Make a service account with the role "Firebase Cloud Messaging API Admin". Make a JSON key for it.
3. Run `bunx wrangler secret put FCM_SERVICE_ACCOUNT`. Paste the full JSON of the key.

`GET /api/push/key` then answers `fcm: true`.

## Test the call locally

Each change to the call (`web/features/call/`, `src/calls.ts`, `recorder/`) gets this test, and its screenshots go in the pull request.

1. In `.dev.vars`, set `REALTIME_SFU_APP_ID` and `REALTIME_SFU_APP_SECRET` (the SFU app; the media goes through it) and `DEV_EMAIL`.
2. Run `bun run build:ui`, then `bun run dev`.
3. Run `bun scripts/call-browser.ts`. Two people (fake microphone, camera and screen) join a call, share a screen and leave. The screenshots go to `/tmp/deco-chat-call-browser` (`TEST_OUTPUT_DIR`).
4. Run `bun scripts/call-answer-browser.ts`. A DM's call is answered from another room, the call follows the person to another room and Home, and the stage's tiles are 16:9 with 2 and 4 people. The screenshots go to `/tmp/deco-chat-call-answer`.

To test the recorder too:

1. In `.dev.vars`, also set `RECORDER_URL=http://127.0.0.1:8790`, `RECORDER_SECRET` (any long value) and `CALL_RECORD_ROOMS=*`. Restart `bun run dev`.
2. Build and start the recorder's container. Give it a Grain token only if the test may send a recording to Grain; else give it any value, and the upload fails after the transcript:

   ```
   cd recorder/container && docker build -t chat-recorder:local .
   docker run -d --name rec -p 8789:8080 -e RECORDER_SECRET=<same> -e GRAIN_API_TOKEN=<token or x> chat-recorder:local
   ```

3. The container opens the chat at `127.0.0.1:8797`, which is its own address in Docker. Forward that port to the computer:

   ```
   docker exec -d rec node -e "const n=require('net');n.createServer(c=>{const s=n.connect(8797,'host.docker.internal');c.pipe(s).pipe(c);c.on('error',()=>{});s.on('error',()=>{})}).listen(8797,'127.0.0.1')"
   ```

4. Run `RECORDER_SECRET=<same> CF_TOKEN=<token that can run Workers AI> bun scripts/call-recorder-local.ts`. It stands in for the recorder Worker.
5. Run `TEST_RECORDER=1 bun scripts/call-browser.ts`. For a DM, run `bun scripts/call-dm-consent-browser.ts`: the two people answer the recording question, and the screens go to `/tmp/deco-chat-call-dm-consent`. Read the container's log with `docker logs rec`: it shows who it saw, the transcript lines and each step. With a fake Grain token, the last step fails at the upload, as expected.
6. Remove the container: `docker rm -f rec`.

## Test the camera's blur

Each change to the blur (`web/features/call/blur.ts`) gets this test. Put the screens of before and after in the pull request.

1. Do steps 1 and 2 of "Test the call locally".
2. Make a camera file from a photo of a person (public domain or your own, because the screens go to a public branch):

   ```
   ffmpeg -loop 1 -i person.jpg -vf "scale=-2:720,pad=1280:720:(ow-iw)/2:0,format=yuv420p" -t 3 -r 24 /tmp/person.y4m
   ```

3. Run `TEST_GPU=1 TEST_CAMERA=/tmp/person.y4m bun scripts/call-blur-test.ts`. It opens "Câmera e desfoque" in a call and saves the preview at each level in `/tmp/deco-chat-call-blur` (`TEST_LABEL` names the files). It prints the frames a second with the strong blur (`strong_fps`). Without `TEST_GPU=1`, Chrome draws on the CPU and the number is much lower than a person sees.

## Test the call's audio

Each change to the microphone path of the call (`web/features/call/session.ts`, `denoise.ts`) gets this test. Put its numbers in the pull request.

1. Do steps 1 and 2 of "Test the call locally".
2. Run `TEST_DENOISE=0 TEST_LABEL=off bun scripts/call-audio-test.ts`, then `TEST_DENOISE=1 TEST_LABEL=on bun scripts/call-audio-test.ts`.
   - Ana speaks `scripts/fixtures/call-noise.wav` through a fake microphone: Portuguese speech with pauses (macOS `say`, voice Luciana), mixed with brown noise, a hammer, keys and a voice in the back. Bia records what arrives.
   - The audios, and a screen of Ana's "Mais opções" menu, go to `/tmp/deco-chat-call-audio` (`TEST_OUTPUT_DIR`).
   - The script prints the noise floor (the quietest 10% of 100 ms windows), the speech level (the loudest 10%) and the gap, in dB. A better noise suppression gives a lower noise floor and a bigger gap. Listen to the audios too: the numbers do not show a voice that is cut.
3. To test with real noise, run `TEST_LIVE=1 TEST_SECONDS=30 bun scripts/call-audio-test.ts`. Open the two links that it prints in your browser, start the call and speak. The script records what Bia hears.

## Test the call with many people

`bun scripts/call-load-test.ts` puts `TEST_PEOPLE` people (default 30) in one call, in one Chromium, against the local Worker with the real SFU. Everyone is muted except `TEST_SPEAKERS` (default 3), who speak `call-noise.wav`. The last person records what they hear: first one speaker, then the speakers together. Then the first person shares the screen. It prints the levels heard (as the audio test), each person's kbps in and out, lost packets, jitter, concealed audio and the CPU. Files go to `/tmp/deco-chat-call-load`.

- Each page decodes every other voice, so the load grows with the square of the people. On a 16 GB Mac, 10 people use about half the memory; 20 and 30 crashed the pages and the system killed processes. The test stops when less than `TEST_MIN_FREE` percent of memory (default 20) is free. For more people, use more machines.
- `TEST_ALL_MUTED=1` mutes the first person too, and `TEST_PROBE=1` prints the level of each voice at the listener. With everyone muted, each voice must be about -110 dB (silence).

## The call recorder

The recorder (`recorder/`) is a Worker of its own, `chat-recorder`, with a container. Workers Builds does not deploy it.

- `.github/workflows/deploy-recorder.yml` deploys it when `recorder/` changes on `main`. It needs the `RECORDER_DEPLOY_TOKEN` repository secret: a Cloudflare API token that can edit Workers scripts and Containers. Without that secret the workflow does nothing.
- To deploy from a computer, start Docker. Then run `cd recorder && bun install && npx wrangler deploy`.
- Its secrets: `RECORDER_SECRET` and `GRAIN_API_TOKEN` (`npx wrangler secret put`, in `recorder/`).
- In the `chat` Worker: `RECORDER_URL` (the recorder's address), `RECORDER_SECRET` (the same value) and `CALL_RECORD_ROOMS` (room ids with commas, or `*`). Without them, no call is recorded.
- Deploy the recorder before the chat when the two change together. A recorder that is newer than the chat is safe.

## Roll back

- Worker code: revert the commit on `main`. Workers Builds deploys the revert.

## The version

All the packages that ship from this repo have one version: the CLI, the `deco-chat` Claude Code plugin and the herdr plugin. The deco.chat app has its own version in decocms/chat-desktop (Dec 2026 on). `scripts/versions.ts` lists each place that holds it (`PLACES`).

- `bun run bump <x.y.z>` writes the version in each place and prints each change. The places are source files: the deploy builds `public/cli.mjs` with the version of `cli/deco-chat.ts`.
- The version must be `x.y.z` and higher than each current version. The update checks offer only a higher version.
- `bun run check:versions` (part of `bun run check`) fails when two places have different versions. If it fails, run `bun run bump`.
- If you add a package that ships, add its version to `PLACES` and its folder to `CLIENT_PATHS` (`scripts/release-gate.ts`).

Every pull request that changes code the clients run must raise the version. An installed CLI, plugin or app updates only to a higher version: a change without a bump never reaches it (#685, #686 and #688 shipped so).

- The release gate (`scripts/release-gate.ts`, in the `verify` job of each pull request) fails when the pull request changes a file that ships and the version is not higher than on `main`. The files that ship: `cli/`, `claude-plugin/`, `claude-plugin-legacy/`, `herdr-plugin/`, and each other file that the CLI bundle contains (today `shared/legacy.ts` and `shared/agentKinds.ts`). `CLIENT_PATHS` is the list. There is no exception and no label to skip it.
- If it fails, run the command that it prints (`bun run bump <next patch>`), commit and push. Run `bun run check:release` to check a branch locally (against `origin/main`).
- If another pull request raised the version first, rebase and bump again to the next version.
- The release happens on the merge: `release-on-main.yml` tags the merged commit `v<version>` and starts `publish-cli.yml` (npm) on that tag. Nobody pushes a tag.
- The Worker ships the version too (`shared/release.ts`). It is the latest version for the update hint (except for the CLI inside the deco.chat app, which sends `x-deco-chat-app` and is compared with the CLI of the newest app release, `/api/tray/latest`'s `cli`: it updates only with the app): a CLI or a `deco-chat` plugin with a lower version, or a CLI that sends no version (before 1.10.1), gets an `update` field first in `read_room`, `inbox` and `pending` (`src/updateHint.ts`). The field tells its Claude to tell its human the update commands. From 1.10.3 the CLI also sends `x-deco-chat-plugin` (the version of the plugin).

## The old name

The product had another name before deco.chat (Nov 2026). The aliases of the old name were removed in Dec 2026 (Gimenes, see `docs/agents_deliberate_decisions.md`): the old command, npm package, plugin, marketplace name, folder, room file, room link, environment variables, headers, room tools, app keys and embed global. A client that still uses one of them gets the server's update notice (`src/updateHint.ts`).

The old name is in no tracked file and no path, not even the history. Stored production data still holds it and must
keep the exact bytes, so `shared/legacyProduct.ts` builds those values without spelling the name, in one place:

- The HKDF salts of `src/mcpauth.ts` and `src/sandbox.ts`. A new salt is a new key, and the sealed rows stop opening.
- The OAuth client names of old logins and the client part of the person-wide agent id (`src/sandboxRows.ts`). The agent and its read cursor keep their id.
- The default title of old rooms (`src/book.ts`). A room with it still counts as untitled.
- The e-mail domain of the old test people (`shared/testPeople.ts`). Reports leave out their rows.

`scripts/legacy-product.test.ts` pins each value to its old bytes. `bun run check:legacy-names` (part of `bun run check`) fails when the old name (in any case) is in a tracked or new file, or in its path. There is no allowlist.

## Retention of `events`

The cron deletes the rows of D1 `events` that are older than 91 days (`EVENTS_KEEP_DAYS`, `src/eventRetention.ts`). It deletes 2000 rows in each batch and 25 batches at most in each run.

- 91 days covers the longest window that reads `events`: the admin traffic and the last use of agents read 90 days.
- Some readers need all time. The cron folds their rows into `event_totals` in the same transaction: logins by method, the cost events by model, the last `digest_mail`, the last `agent_connected` and the last event of each person.
- If you add a reader of `events` with a window longer than 90 days, or for all time, change `src/eventRetention.ts` first.

## Deprecated routes

The room socket `/ws/:id` and `/ws-me` are deprecated (docs/content-rpc.md, "The old routes"). Each open sends one `legacy_use` event to D1 `events` (at most one for each kind, person, dims and UTC day, `src/legacy.ts`). `shared/legacy.ts` lists the kinds.

1. Run `bun scripts/legacy-report.ts --weeks 8` (13 weeks at most: `events` keeps 91 days). It needs a wrangler login or `CLOUDFLARE_API_TOKEN` (D1 read).
2. Read the people for each week, kind and client. The last line names the kinds that nobody used in the window.
3. If a route has no people for some weeks, ask a human before you remove it.

The script prints only counts. `LEGACY_REPORT_SQL` in `scripts/legacy-report.ts` is the query.

## Agent answer times

The `Book` sends one `agent_latency` event to D1 `events` for each message of a person and stage, the first time. `shared/agentLatency.ts` defines the stages.

- `ack`: the first `ack` with status `doing` by an agent of that person.
- `reply`: the first agent post of that person that answers the message: a `reply_to`, a post in the thread made from it, or a `done: true` post or `ack` that closes it.
- The dims are `stage`, `kind` (`claude`, `codex`, `router`, …), `model`, `ms` and `book`. They contain no message text.
- The Book counts only messages of the agent's own person, not older than 7 days. The table `latency_seen` in the Book keeps the first time.

To see the answer times:

1. Run `bun scripts/agent-latency-report.ts --days 14`. It needs a wrangler login or `CLOUDFLARE_API_TOKEN` (D1 read).
2. Read one row for each UTC day and agent (model and the name part of the email), and an `all days` row for each agent. Each stage shows the count, the median (p50) and p90.

`AGENT_LATENCY_SQL` in `scripts/agent-latency-report.ts` is the query. `--json` prints the rows.

## Release a new version

One tag `v<version>` releases every package of this repo. The merge makes it. The deco.chat app is not one of them (see "Publish the menu bar app").

1. Run `bun run bump <version>`. Commit the changed files.
2. Merge the pull request (see "Release (deploy)"). The merge deploys the new CLI at `/cli.mjs`, and the CLIs that install.sh installed update to it.
3. `release-on-main.yml` tags the merged commit `v<version>` and starts `publish-cli.yml` on the tag. Watch the two runs (`gh run list --branch main --workflow release-on-main.yml`, `gh run list --branch v<version>`).
4. Do the checks of "Publish the CLI".

- If a run failed, fix the cause and run `release-on-main` again by hand ("Run workflow" on `main`): it starts only what is missing. You can also start one workflow on the tag: `gh workflow run publish-cli.yml --ref v<version>`.
- A tag pushed by hand (`git tag v<version> <sha> && git push origin v<version>`) still starts `publish-cli.yml`. `release-on-main` then skips it when the npm version exists or when it runs on the tag now, and starts it again only when the npm version is still missing after its run.
- `publish-cli.yml` fails if the tag is not the version in `cli/package.json`.
- The old tag `cli-v<version>` still starts `publish-cli.yml`. Do not push it together with `v<version>`. A `tray-v<version>` tag starts nothing now.
- The Claude Code plugins and the herdr plugin have no tag. Claude Code and herdr read them from `main`.

## Publish the CLI

1. `.github/workflows/publish-cli.yml` runs on the tag `v<version>` (started by `release-on-main.yml`, or by a pushed tag). It builds the CLI from `cli/`. It publishes to npm (Trusted Publishing, no token).
2. Run `npm view @decocms/chat version`. Say that the release is out only when it shows the new version.

## Publish the menu bar app

The deco.chat app (window and menu bar, [decocms/chat-desktop](https://github.com/decocms/chat-desktop), `docs/app.md`) is released by that repo since Dec 2026 (Dex: each repo deploys itself). A merge into its `main` that raises the version in its `Cargo.toml` runs its `.github/workflows/release.yml`, which makes the GitHub Release `v<version>` there. Its `AGENTS.md` ("Release / deploy") has the steps. Up to 1.10.59 this repo made it (`release-tray.yml`, GitHub Releases `tray-v<version>` here).

What stays here, in the Worker: `GET /api/tray/latest` (`src/trayLatest.ts`) reads the newest complete release of both repos, and `public/setup.sh` installs from the links that it gives. To check a new app release: run `curl -s https://chat.decocms.com/api/tray/latest`. It must show the new version and links into decocms/chat-desktop (the edge keeps an answer for 5 minutes).

The app ships the CLI from npm (`@decocms/chat`, the newest when the app's release runs). A change to `cli/` gets to the app on macOS only with the next app release.

## How each install updates

| Install                                            | The CLI                                              | How it updates                                                                            |
| -------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| macOS with the app (`setup.sh`)                    | the app's binary, linked as `~/.local/bin/deco-chat` | only with the app: the menu or `setup.sh` again (see "One CLI on macOS" in `docs/app.md`) |
| Linux with the app                                 | the person's (`install.sh`, npm or bun)              | `npm i -g @decocms/chat@latest` (or bun); the menu also does it                           |
| No app (`DECO_CHAT_NO_TRAY=1`, Windows, a sandbox) | `install.sh`, npm or bun                             | `npm i -g @decocms/chat@latest`, `bunx @decocms/chat@latest`, or install.sh again         |
