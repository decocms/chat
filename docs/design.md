# Design rules

This document gives the layout rules of the browser app (`web/`). Read it before you add a view, a control or a list. The style rules (Tailwind classes, theme tokens, atoms, molecules and organisms) are in `AGENTS.md` (rule 11).

## The room screen

The room screen has five areas, from left to right.

| Area      | Component                                       | Contents                                                                                                                                                                                             |
| --------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rail      | `AppNavigation`                                 | The cube (Início: the home's DM list, with the Inbox's red number), the star with your starred rooms in its folder (`PinnedRooms`), your rooms, search, new room.                                    |
| Sidebar   | `Sidebar` (room-sidebar)                        | The sidebar header has Pra você, Todas, Não lidas, pins and search (`/`), search last. A done thread stays in Todas, muted. The thread list (`InboxList`) goes above the user center (`UserCenter`). |
| Top bar   | `RoomHeader` (room-shell)                       | The room name and thread breadcrumb, view controls, room actions, invite, call and panel button. See "The side panel" for pane buttons.                                                              |
| Main view | `RoomScene`                                     | The chat of a thread.                                                                                                                                                                                |
| Pane      | `SidePanelCard`, `SidePanelHeader` and the pane | No pane open: a card with every pane. A pane open: a full-height column with its own header (chips, "+", expand, ✕), then the doc, the files, the apps or Equipe.                                    |

The central top bar names the room. In a thread, it shows the room name as a link and then the thread title. The room name link has no red badge, in a room and in the Inbox (Gimenes, 2026-12-18).

On a computer, ⌘1 to ⌘8 (Ctrl+1 to Ctrl+8) open the first 8 rows of the room's inbox, as drawn under the open chip, by their place. A row shows its keys (⌘3, or Ctrl+3) only while the pointer is on it. At rest the row has no hint. On a Mac ⌃1 to ⌃8 open the rows too, because a browser tab keeps ⌘ with a digit for its own tabs. The search results and "Fixados" have no keys.

A thread with an unsent draft in its composer on this device shows the draft on its row, in place of the last message: a pencil and "Rascunho: <text>" ("Draft:"), with the pencil and the label in the warning color. The row keeps its time, its badge, its place in the list and its chip. The row of the open thread does not show it, because its composer is on screen. For the main thread, the room link in the top bar shows the pencil. Only this browser knows a draft: the server and other devices do not.

The room's inbox always shows its three chips, in this order: Pra você, Todas and Done (Pamela, 2026-12-16). A chip has no count. A room opens on the chip that you picked last, but on Todas when Pra você has nothing for you (`inboxLanding`). A later change in the room does not move you to another chip. Each chip lists unread threads first, then the latest activity within each group. When Pra você is empty, the list area shows "Nada esperando você" in its middle (muted, 13px, no icon). Under it, when the room has open threads (not done), a pill shows the faces of the last 3 people and agents who wrote in them (`AvatarStack`, 18px) and "N threads abertas". The pill is filled with the thread row's accent color, and it is a little stronger on hover. A click on it opens Todas. With no open thread, only the line shows.

A thread row has no progress bar (Pamela, 2026-12-17, as the desktop app). Its tasks show as "done/total" ("5/10") at the end of the preview line, under the time, after the row's badge (`inboxTaskCount`, `[data-inbox-tasks]`). The count is 11px and muted. When all tasks are done on a thread that is still open, it is green (`text-success`). A done thread keeps its count muted. A thread with no tasks shows no count. The row's tooltip still says "{d}/{n} tarefas".

## Obvious before clean

Gui decided this (#6295). Being obvious is more important than being clean.

1. Do not put all the actions of a screen in a ⋮ menu. A person must see the main actions without a click.
2. The main actions of a room are the Doc and Equipe (Team). They are always visible buttons with their names. On a phone they are in the top bar of a room's main thread; in a thread, Doc is in the bottom bar and Equipe one tap away under Apps ("The thread's bar on phones", Gimenes msg 3065). On a computer they are on the side panel's card (no pane open) or chips in the panel column's header: a pane from the card opens with Equipe as the second chip (see "The side panel").
3. ⋮ is only for the secondary actions. If ⋮ holds every action of the screen, the design is wrong.
4. Before you move an action into ⋮, ask: "Can a new person find it in five seconds?" If not, keep it visible.
5. A request to make a bar "clean" does not cancel this rule. Ask Gui first.

A test (`scripts/home-dom.test.ts`, "a computer shows Doc and Equipe as visible buttons, never only in ⋮ … chips in the panel column") fails when the Doc or Equipe button is not on the card, a pane from the card does not open Equipe as a chip in the panel column's header, or they are only in a menu. The phone test ("on a phone the open doc's button closes the doc") keeps them in the phone's bar.

A right-click, a long press or Shift+F10 on a thread row in the sidebar opens the row's menu (`ThreadMenu`). It has "Copiar link da thread", "Dispensar notificações" for an open thread you have not dismissed, then "Marcar como feita" (an open thread) or "Reabrir thread" (a done thread), then "Webhooks" (the thread's `HooksDialog`). The two status items send `epic.status`, as the status pill does. The Inbox uses the same menu. On a phone, hold a row in the Threads tab. The thread leaves Pra você and the Inbox for that person, stays in Todas, and gets a system line in its chat. A new mention, a message from the person, or a message from their agent brings it back. The room's notice confirms each item. ⌘⇧E (Ctrl+Shift+E on Windows and Linux) does the same for the open thread: it marks it done, or opens it again when it is done (`RoomHeader`, `toggleThreadDone`). It does nothing in the main thread. The composer keeps ⌘⇧E for its code block. The status item in this menu shows the keys, and so does the tooltip of the status pill. The room's name on top of the sidebar has no menu (Gimenes, msg 10178): its buttons are right beside it (`RoomActions`). The room's menu in the rail (`RoomMenu`) has the same three actions, in the same order and with the same icons as the buttons: star (`star-01`), link (`link-01`), webhooks (`zap`) (Gimenes, msg 10114). Its "Webhooks" is the main thread's (not in a DM). The copy items have the link icon (`link-01`). "Webhooks" has the zap icon (`zap`) in every place: the menus, the buttons, the empty dialog and the default face of a webhook. Do not give the two actions the same icon (Gimenes, thread 9111186c).

## Favoritos

A person can star a room (Pedro, thread f5ca5b72). Only that person sees the star. It is on desktop only.

1. The star is in the central top bar, the first of the room's actions (`FavoriteStar` in `RoomActions`), in every thread and in the main thread. A filled star shows a favorite. There is only one star on the screen (Gimenes, thread 9111186c, msg 10161). The room's menu in the rail also has "Favoritar sala" or "Tirar dos favoritos" (`RoomMenu`), for any room in the rail.
2. Each room result of Cmd+K (`SearchPalette`) has the star at its end. A click on it does not open the room.
3. "Favoritos" (`FavoriteRooms`) is the first section of the sidebar, in a room and on the home. It is not in the Inbox's DMs tab (`DmNav flat`), as the desktop app (Pamela, 2026-12-16). It lists the starred rooms by name, in the order that the person starred them.
4. A row of Favoritos shows its star on hover or focus. A click on the star takes the room out. A right-click opens the room's menu.
5. With no starred room, the section is not there.
6. The server keeps the star in `members.favorite_at` (`POST /api/books/:id/favorite`). `/api/me` sends it as `favorite_at`.
7. Phones do not show the star or the section.
8. The rail also pins the starred rooms, right under the cube (`PinnedRooms`, Gui, 2026-12-15). There is no limit, and the order is the order of the stars. The deco.chat app does the same (`convos.rs`).
9. If the pointer stays on a pinned tile for 150 ms, a list opens beside it. The list shows your threads of that room only (`/api/inbox/threads?via=pins`, cut by room). A click opens the thread. "Abrir sala" opens the room. The right arrow key on the tile opens the list, and Esc closes it.
10. The pinned tiles are in a folder behind a star, right after the cube (Gui, 2026-12-16). A click on the star opens or closes the folder. Open: the star and the tiles on one block, as an open rail folder. Closed: only the star, with the selected bar when the open room is in it. The folder stays as the person left it, on this device (localStorage `vb:pins-open:<email>`). It is open when the person never closed it. With no starred room, the star is not there. Opening the folder reads the hover lists ahead (`?via=folder`, counted as `pinned_folder_opened`).

## Folders on the rail

A person can put rooms of the rail in folders, as Discord's server folders (`RailFolder`, `railFolders.ts`). The folders are on the server, per person (`rail_folders`, `POST /api/rail`, `POST /api/rail/folders/:id`). Open or closed is per device. The rules below are from Pamela's approved mock "pastas" (2026-12-17).

1. A folder has one name in every place: the tooltip, its menu, "Mover para pasta" and the name field (`folderLabel`). It is the folder's name, else its first room's name (a folder from before names were asked). The app never shows "Pasta" for a folder with rooms.
2. A right-click, a long press or Shift+F10 on a folder opens its menu (`FolderMenu`): "Renomear pasta" (F2), "Cor da pasta ›" (no color and the six colors of "Editar sala…"; a click applies it, with no dialog), "Marcar pasta como lida", "Reordenar ›" (Para cima, Para baixo), "Fechar todas as pastas", then "Excluir pasta" in red. There is no folder dialog.
3. A double click on a folder or F2 opens a name field beside the folder, with the name selected. One click still opens and closes the folder. Enter or a click outside saves. Esc cancels. The name has at most 40 characters, as on the server. An empty name keeps the name.
4. "Excluir pasta" has no confirm. Its rooms go back to the rail in the folder's place and order, and the folder goes. A notice says "<Nome> excluída · N salas voltaram pro rail · Desfazer" for 5 seconds. "Desfazer" saves the rail as it was, then the folder's name and color. It uses the two routes above; there is no delete route.
5. The room menu has "Mover para pasta ›": the folders in rail order, by name and color, each with its number of rooms. The room's current folder has a check and does nothing. Under them: "Nova pasta…" and, in a folder, "Remover da pasta". "Reordenar ›" (Para cima, Para baixo) is a separate item. The item is there even when the person has no folder: its submenu then says "Você ainda não tem pastas" in a muted line, above "Nova pasta…" (mock "pastas-descoberta"). On a phone, the submenus of the room menu open under their row, because there is no room beside the menu.
6. A new folder ("Nova pasta…", or a room dropped on a room) gets the name of its first room and the first color that no folder has, at once. Then its name field opens, empty and focused ("Nome da pasta"). Enter on an empty field keeps the room's name. Esc takes the folder back: its rooms go back where they were.
7. Drag and drop stays as before: a room on a room makes a folder, on a folder joins it, and out of a folder's block leaves it. While a room is dragged, the target has its ring and a dark label beside the pointer says what a drop does: "Solte para criar uma pasta" (on a room), "Solte para mover para <Nome>" (on a folder or into one) and "Solte para tirar de <Nome>" (out of its folder). The label is a popover anchored at the pointer, so it needs no inline style. There is no "+" menu on the rail for "Nova pasta": Pamela left it out for now.

A room has no Inbox of its own. The Inbox is global, at `/?inbox`. On a computer the DM list's "Inbox" row opens it in the home's sidebar; on a phone it is the home's page (`HomeInbox`). Do not add an Inbox entry to a room.

The Inbox is the room sidebar's "Pra você" for all your rooms (Gimenes, Inbox v3, 2026-12-12):

1. It is one list (`ThreadInbox`), with no tabs and no other blocks: no requests, approvals, invites or briefing. Each row is a thread in the DM list's row (`InboxRow`: the same height, padding, 32px avatar, type, time and red number). The avatar follows the room's thread list. It shows the person who owns the thread or the mark of the agent that opened it. The room's tile stays in the corner. The first line has the title and the time. The second line is "room · Name: last message" (`place`), then the red number. The row has no status, verb or progress bar.
2. A thread is in the list when it is for you (`src/forYou.ts`): you wrote or opened it, you were mentioned, your agent wrote or reacted, or something waits on you there (a task in review, a question of your Claude). Messages of a room's main thread and of a DM are not in it: the rail's number carries them.
3. Only open threads (Gimenes: no done section). Unread threads come first, then read threads. Each group puts the latest activity first, including your own messages. The list loads 10 threads, and 10 more each time its foot comes into view (an `IntersectionObserver`). Every thread with a red number is in the first load, whatever its age.
4. The red number of a row is the room's (`needsYouHere`: the thread's `u` wait). Conversas and the rail's cube show the same number (`inboxNeedsYou`): the threads unread for you, each one a row of the list. A room's main thread and a DM are not in it: their number is on the room's tile and the DM's row.
5. A row has no action: no ✓, no dismiss. To open it is to read it, as in the room. On a desktop the thread opens beside the list: the room itself (`RoomScene`, drawn as a DM is beside the DM list: no room sidebar, the pane closed at first), at `/b/:id?t=<thread>&inbox=1`. The room's connection is a look that reads that thread only (`peek` + `reads`: you are not online there and the room's other threads stay unread, PO #5569). The open thread is the route, so Back steps through what you opened. Nothing opens by itself. On a phone a tap opens the thread in its room, and a phone ignores `inbox=1`. The room's header beside the list has the room's name, the thread's title with, right after it, an icon button to the whole conversation in the room (its label in a tooltip; it opens the room without the list), the status control (`EpicActions`), ⋮ with every pane, and ×. When you mark the open thread done there (its status control or ⌘⇧E), its row leaves the list (its height and opacity go to 0 in 200 ms, at once with `prefers-reduced-motion`) and the next thread opens in its place, or the one above when it was the last (Gimenes: "avança para a próxima thread"; opening it reads it). With no thread left, the smart Inbox's room opens (see "A home", item 5). A thread marked done by someone else leaves on the list's next read and does not move you. A link to another thread leaves the list for that thread in its room.
6. On a phone your room invites and message requests stay on top of the list (`Requests`). On a computer they are in the user center.
7. Keys: `j` and `k` move in the sidebar's list in view (Conversas or the DMs), Enter or `o` opens, Esc closes the open thread (an Esc that ends a pane's full view only ends it). The same keys (not Esc) work in the smart Inbox's room on a computer (`listKeys.ts`).
8. A phone has no chips: its foot bar's Threads is this list (see "The smart Inbox").

## A home

The desktop home has one top bar, as a room (Gimenes, mock topbar-ux "C", 2026-12-11):

1. There is no bar over the columns. The header of each column is the top bar: 52px (`h-13`), as the room's top bar (`RoomLayoutFrame`), so the sidebar and the open thread line up.
2. The sidebar is the smart Inbox's (`SmartSidebar`, see "The smart Inbox"): Conversas | DMs, of the same width as a room's sidebar (272px and its border). A thread that Conversas opened (`?inbox=1`) and `/?inbox` keep Conversas, so a reload keeps it. Each list has one scroll; the user center stays at the foot. The old two-list track (`HomeSidebar`) and the DM list's "Inbox" row are deleted (2026-12-15).
3. The DM rows and the Inbox's rows are the same component (`InboxRow`).
4. The open thread's header (the room's `RoomHeader` beside the list) has the room, the thread, the status, ⋮ and ×. The room's name is a link to the room. The thread's title is a link to the thread in the room, without the list (Gimenes #12194). There is no ↗ button. Links show only the pointer cursor: no underline and no hover background. × and Esc close it and keep the Inbox's list.
5. With nothing open (`/`, and `/?inbox` with no thread), a computer opens the smart Inbox's room in place of that page in the history, as the rail's cube does (Pamela, 2026-12-17). While it opens, the right side has a spinner. If it cannot open, the right side says so and has a retry. Pamela's notice (`HomeNotice`, "Sábado com 3 novidades") is deleted. Someone with no rooms yet keeps the Home's first steps. A phone keeps its home at `/`.
6. The global search is only the rail's magnifier and ⌘K. The smart Inbox has a separate search for its own messages in the left column.
7. The phone's home is the smart Inbox's (its foot bar).

## The smart Inbox

Everyone sees the approved mock v5 (Pamela, 2026-12-15; for everyone the same day, "Inbox novo para todos"). There is no flag: `/api/me` still sends `flags.smart_inbox: true` to each person, for the clients that read it.

1. One Inbox, one conversation: "chat" (Pamela, 2026-12-17, mock `chat-inbox-v3`). The rail's cube and the phone's first tab open the smart Inbox's room (`/b/si…`). In it are chat's official notices (copies of the chat channel's messages, with an "Aviso oficial" pill), the summary of the day and its lines ("só você vê", with a lock), and what the person's agent says there. On a computer "chat" is pinned on top of both tabs of the sidebar, Pra você and DMs (`ChatPinned`): chat's picture, a pin, the chat channel's last line (or "Seu Inbox · avisos, novidades e resumo") and a red dot while a notice is unread. The chat channel is not a DM row there. The DM list has no "Inbox" row.
2. Computer: the room is drawn in the home's frame, as a DM. The sidebar (`SmartSidebar`) has a selector at its top, **Pra você | DMs**, then `+` and search, search last. Conversas (`InboxNav`, `ThreadInbox`) mixes the threads for you with the opener's face and the room's icon in its corner ("Sala · Nome: última mensagem", the time, the red number), and DMs and groups. A thread opens beside the list (`?inbox=1`). DMs uses the same order and rows (`DmNav flat`, no header), with "Você" among them and no Favoritos. The phone's Salas uses the same order for its room and DM list. A click on DMs in a thread that Pra você opened (`?inbox=1`), or in `/?inbox`, goes to `/`, which on a computer lands in the smart Inbox's room (see "A home", item 5), with the DMs beside it. The tabs are the room sidebar's filter pills (`FilterChip`), with no summed unread number, as the desktop app (Pamela, 2026-12-16): the red numbers are on the rows and on the rail's cube.
3. Phone: one bar at the foot (`PhoneTabs`, from #1225), **Inbox · Threads · Salas**, on the home and in the smart Inbox. Inbox is the smart Inbox's room. Threads is the "Pra você" list and Salas the list of all rooms, groups and DMs (`HomePanel smartTab`).
4. The room has no Equipe and no Pessoas (one person). The top bar says "chat" and, under it, "Seu Inbox · avisos, novidades e resumo · (lock) resumo só seu" (a phone: chat's picture, "chat" and "(lock) Seu Inbox · resumo só seu"). On desktop, the sidebar's search button opens the field and shows results from the smart Inbox's own room.
   - With no agent of yours switched on there, a quiet bar takes the composer's place (`SmartComposer`): "Ligue seu agent para conversar aqui", "Os avisos e o seu resumo chegam mesmo sem agent" and "Ligar", which opens the same wizard as "Seu agent · Conectar". With an agent on, the composer says "Fale com @<agent>…". While your agents are not read yet, that place stays empty, so neither is drawn and then swapped; if they cannot be read, the composer shows.
5. Your agents are only in "Seus agents" (`SmartAgents`), a dialog. A computer opens it from the "Seu agent" box over your name (`AgentFoot onsummary`) and from "Uso da semana"; a phone from the bar's agent button. With no agent yet, the box is the same "Seu agent · não conectado · Conectar" as in any room. There is no banner over the composer (Pamela, 2026-12-17: "melhor deixar do jeito default"). Tab Agents: the app's list of your agents in a room (`AgentFoot inline`: each agent's logo, @name, state, its switch for this room, edit, remove and "Conectar agent"; the dialog's line says "Desligado nesta sala não gasta plano"), and "Ligar como @nome" for an agent of an open computer that never joined (the autonomy levels come back when they have a backend). Tab "Uso e ritmo": the week of each plan with each agent's logo, the bar with the mark of the pace (`PaceMeter`: gray track, ink fill, orange mark), what is left at this pace (small muted text; red text, no fill, only when the week runs out first), and the 5-hour windows (`SmartUsage`, `shared/usagePace.ts`). An agent with no reading says "sem dado".
6. The right side is the doc "Hoje", open: on a computer "Uso da semana" (a click opens "Uso e ritmo"), then the doc that the agent keeps. A phone's Inbox starts with the chat, not with the usage. What needs you is only in chat's summary (item 7), the one place to act: the doc pane has no "Precisa de você" list and the sidebar's foot has no agents' questions (Pamela, 2026-12-17, "Tira os repetidos").
7. chat's summary of the day (`SmartBrief`, approved mock "fluxo" 1 to 4, Pamela, 2026-12-17) is a message of chat in the room, with only chat's name and the time over it (no label: Pamela, 2026-12-17). It is calm: one greeting line with the counts, then one box for each group.
   - "Precisa de você": one row for each conversation (the room's icon, the title, the verb and "há X"; a decision older than one day is red), five rows and "+N mais". A click opens the thread at its message.
   - "Parecem concluídas" (mock `chat-inbox-v3`, item 2): the number, "Clique numa para abrir a thread" and a secondary button "Concluir todas (N)". Then one row for each thread: the room's icon, the title, and why it looks done ("entregue pelo agent", "tarefas feitas", or its last words). A click opens the thread. On hover or focus a row shows two icon buttons (always on a phone): ✓ ("Concluir") and x ("Não fechar": that thread is not offered as done again until it has a newer line). A row that you handle becomes "Concluída · Desfazer" (or "Mantida aberta · Desfazer") in its place for 5 seconds. The rows take the focus: E concludes, M keeps open, Enter opens, J and K move. A faint line of key hints is under the box (a computer).
   - "Paradas": one box for each thread, "espera Bia" and your last line, and "Lembrar Bia". "Lembrar" first shows the text that it will send ("@bia consegue dar uma olhada aqui?") with Cancelar and Enviar.
   - "Triar agora" (key T) shows one row at a time in the same message: the room, the verb, "i de n" with a bar, the title and the last line, and the keys E Concluir, S Adiar (to tomorrow at 9:00), R Responder (opens the thread), J Próxima and Esc Parar. What looks done is in the triage too, after what needs you and before what is stuck, with "parece concluída", its proof, and the keys E Concluir, M Manter aberta, Enter Abrir, J Próxima and Esc Parar. Each done row becomes a one-line receipt over the card. The end is one more muted line with a small check, not a card (Pamela, 2026-12-17): "Tudo em dia · 3 concluídas, 1 adiada · próximo resumo amanhã" ("Fim da triagem" when rows were skipped, with "N para depois"), and "voltar ao resumo".
   - "Concluir" and "Adiar" follow "Feedback": the row goes at once, "Desfazer" shows for 5 seconds, then the app sends it. If the view closes first, it sends at once.
   - The keys work only when focus is not in a text field, and only for the newest summary on screen.
8. The rows of Conversas have no priority pill ("Alta", "Média"; Pamela, 2026-12-17). The priority still orders what waits on you, and it shows only in chat's summary.

## The user center

The user center (`web/features/user-center/`, `UserCenter`) is the box at the bottom of the sidebar, in a room and on the home. It shows what is about the person, not about a room.

- Each item is one row in the box: an icon tile, a title, one line under it and, if necessary, one button on the right. The rows have the same height and the same background as "Your agent" (`AgentFoot`) and your account (`AccountRow`).
- The new version (`UpdateRow`) is the only row with the brand color.
- The order is: the new version, then the person's notices, then "Your agent", then the person.
- A notice row goes away when the person does its action.
- Your agents' questions from any room (permissions, plans, questions) are one quiet line, "N precisam de você · Abrir Inbox" (`InboxShortcut`), that opens the smart Inbox. It answers nothing: chat's summary there is the one place to act on them, and each question also stays in its room's composer (Pamela, 2026-12-17). The smart Inbox itself does not show the line. It replaced "Seu agent precisa de você" (`AskRow`, Gimenes #6617), whose inline Aprovar, Negar and Responder repeated the Inbox. It is not a card over the chat.
- Do not put a notice about a room in the user center. For example, a request to join a room stays in the room.
- On a phone your room invites and message requests are also on top of the home Inbox, in "Convites e pedidos", over the list of threads, with the same rows and actions (`Requests`): Entrar or Aceitar, and Recusar.

### The user center on phones

1. The Chats list (`HomePanel`) shows the same box under the search field (`UserCenter phone`). It has only the notices: the new version, "Instalar no celular" (`InstallCard row`), the notifications (`NotifyOffer row`), the invites and the message requests as cards with Recusar and Entrar or Aceitar, then the rooms open to your company (a company email) as cards with Entrar, new first (`Requests center cards company`; they have no Recusar, Gimenes msg 3404). Two cards at most, in that order (msg 3405): more invites and requests show in place under "Ver todos (N)"; more company rooms are behind "Salas da empresa · Ver todas (N)", which opens their sheet (`CompanyRooms row`). Then "N precisam de você · Abrir Inbox" (`InboxShortcut`).
   - The top of the phone home has only the search field, full width (Gimenes, df22340d msg 3388). There is no title (an `sr-only` h1) and no button. + is a floating round button, 56 px, at the bottom right over the foot bar and the safe area (`data-home-fab`); it opens the same sheet as before (`NewMessage sheet`). You (your face, "Você") are the foot bar's last item, under the +, and open your settings (`PhoneTabs`).
2. The box is not there when it has no row.
3. Your face in the Chats bar shows the number of rows (`Count`).
4. A room has no notice over its chat. In a room, ← shows the number, because ← goes back to the Chats list.
5. On a touch screen, the × of a row is always visible.
6. Draw the phone's box only on a phone (`MOBILE_QUERY`, `$geometry.mobile`), not with `md:hidden`.

## The sidebar's top bar

A room's sidebar and the Inbox's sidebar have the same top bar (Gimenes, 2026-12-18): the filter pills (`FilterChip`) at the left, then the buttons (`SidebarBarButton`) at the right, 12px from the edges. Every pill and button is 26px high and has a tooltip under it. The search button is always the last one at the right. A room has "Pra você" and "Todas" (no "Done"); the Inbox has "Pra você" and "DMs".

## The top bar

The top bar has one row on desktop.

Every control in the desktop top bar is our default `Button` size, 32px: `size="default"` for a button with a name and `size="icon"` for an icon button (`HEADER_BUTTON` and `HEADER_ICON_BUTTON` in `room-shell/shape.ts`). This covers the room actions, thread status, invite, Call, and the panel controls (Valls, 2026-12-17; it was 28px). Every icon button is ghost and muted (`text-muted-foreground`, foreground on hover); only a pressed toggle (◫ with the panel open) is darker. The controls sit 4px apart (`gap-1`). The phone's bar keeps its 40px controls.

Its parts are in this order (Gimenes #6099, #6113, #6122):

1. The room's name and icon (`RoomBarTitle`). In a thread, click the room name to go to the main thread.
2. In a thread, the thread title and its status. A DM keeps the person's name.
   - A member of the room clicks the pencil right after the epic's title to rename it in place (Viktor, Gimenes #12194). The pencil shows on hover of the title and on keyboard focus. Its space is always kept, so nothing moves. In the room a click on the title renames it too, with the text cursor (Gimenes #12231). Beside the Inbox's list a click on the title opens the thread in its room, and only the pencil renames. The title becomes a field with the same font and place, plain text with a caret (no ring, border or background), with all of its text selected. Enter or a click outside saves, Esc puts the old title back. An empty title or the same title is not sent. The new title shows at once and goes back if the room refuses it (`epic.rename`, `renameThread`). The main thread, the call's chat and a suggestion have no title to rename.
   - A device with no hover (`@media (hover: none)`, for example a tablet) has no pencil. Its ⋮ has "Renomear thread", which opens the same dialog as the phone's.
   - That ⋮ has "Copiar link da thread" (`link-01`) first, then "Renomear thread" (Pamela, 2026-12-17: the same items as the desktop app). The phone's ⋮ has them in the same order. It copies the thread's link (`threadLink`, `/b/<room>?t=<thread>`) and the room's notice says "Copiado". The main thread has no such item: the room's link is in the central bar.
3. The controls of the view. A call with people in it shows its green phone here (`CallControls`).
4. A vertical `Separator`.
5. In a room, the room actions. A DM has no search in its bar: its search is the last button of the sidebar's bar (Gimenes, 2026-12-18).
6. No pane buttons: the panes are on the side panel's card, and the open panes are chips in the panel column's header (see "The side panel"). With the panel open the bar ends at the column's left border. A group conversation has a DM's bar (its people's faces and its title).
7. In a room that you are in, "Convidar pessoas" (an icon button, `user-plus-01`). It opens the invite modal (`InviteDialog`) without the Equipe pane. A DM and a group conversation do not have it (Thales).
8. The call button shows the phone and "Call" (Valls). When the room records calls, a chevron marks the menu with "Iniciar chamada" ("Ligar para <name>" in a DM) and "Call sem gravar". In other rooms a click starts the call. Below 36rem of top bar width, Call and the thread status keep a visible icon and their names in tooltips. The loading bar uses the same width rule.
9. A device with no hover (a tablet): ⋮ ("Mais opções") with "Renomear thread". With hover there is no ⋮.
10. The panel icon (`layout-right`, "Painel", `data-room-panel-toggle`). With the panel shut, where the card beside the chat does not show (a room under `@6xl`, a call beside the chat), a click (or ⌥⌘B) opens the panel on its list of items (`SidePanelLauncher`, the card's items, tinted icons and counts), with no menu (Gimenes msg 3032). A pick shows that pane inside the panel. Enter on the icon puts the focus on the first item; Esc closes the panel and gives the focus back to the icon. A tablet (no hover) has ⋮ ("Mais opções", `data-desktop-more`) with only "Copiar link da thread" and "Renomear thread", never the panel's items: at most one panel button and one ⋮. With hover there is no ⋮, and the panel icon hides where the card shows. The panel open has ✕ in its own header (Gimenes, 2026-12-18). Decisões is not a pane: it is in the doc bar's ⋯, as in the desktop app (chat-desktop #156). The ⋯ is in every thread, the main thread too. "Decisões" draws the decision log (with × to delete) in the Doc pane, in place of the doc, and the doc bar shows ← and the doc's name to go back to the doc. A request for the decisions pane (`setPane("decisions")`) opens the Doc with the log shown.

### The side panel

The right panel of a room on a computer (Valls, side panel preview, mocks "1-so-chat", "3-mais-paineis", "4-doc-aberto" and "6-coluna-ref"). It is the same in the desktop app (chat-desktop). The team has not approved it yet.

1. Panel closed. A card sits inside the chat's surface, at its top right (`SidePanelCard`). Its small heading is "Abrir nesta sala" ("Open in this room"). Its 40 px rows have a colored icon and the pane name. The card lists Doc, Arquivos, Apps, Lembretes, Equipe, and the file open beside the chat. It shows the counts for Doc and Lembretes. The card opens the panel: the room's top bar has no ◫ beside it (Gimenes, 2026-12-18).
2. A click on the card opens that pane, and Equipe as the second chip (Valls). A click on Equipe opens only Equipe.
   - With the panel open and no tabs, its column shows `SidePanelLauncher`. The composer stays inside the conversation column. The launcher has the same heading and colored icons as the card. It uses two columns when its width permits them. ⌥⌘B opens the panel. Closing the last tab closes the panel instead, and the card beside the chat comes back (as on the desktop, chat-desktop#268); from the keyboard, focus goes to the card's first row, or to the bar's panel icon in a narrow room. A tile opens its pane and Equipe, like a card row. With tabs open, ⌥⌘B opens the active tab. The column's width changes at once; the column fades and moves 24 px in 200 ms (translate and opacity only). With reduced motion it does not move. Escape and the column's ✕ from the keyboard close it and move focus to the bar's panel icon (a narrow room), else to the composer. A click on ✕ moves no focus, and the top bar takes no hover until the pointer moves, so no tooltip opens under the pointer.
3. A pane open: the panel is a column of its own, from the top of the room to its foot, with a border at its left (`RoomLayoutFrame`). The room's top bar ends at that border and keeps the room actions, the invite and the call. The column has its own header, as high as the top bar (`SidePanelHeader`): at its left one chip for each open pane, then "+"; at its right expand (⤢, for the Doc and a file) and ✕ ("Fechar painel", `data-side-panel-close`). The pane's own header (the doc's title, ✎, ⋯) is under it. The Doc and the file have no other expand button, and the file has no other × (its chip has one); Apps keep their own expand, which acts on the open app. Expanded, the column takes the room and keeps its header, so ⤢, ✕ and Esc come back. Expanded, the header's left starts with where the chat was, as a breadcrumb: 💬 the thread's title (else the room's name), muted and cut with an ellipsis, then ›, then the tabs. A click on it (a button, "Voltar para o chat" tooltip) leaves full screen, back to the chat (Valls).
4. The open pane's chip is a tab with `bg-card` and an even 1 px border, no shadow; the other chips are flat, with muted text and the accent background on hover. Each chip has its icon and its name. A chip is as wide as its name, up to 10rem; many chips narrow. A name that does not fit fades out at its end (a mask, no ellipsis). The icon and name always start at the left padding; with room, the × has its own slot on the right, beside the name: hover covers no text and no chip moves (Valls, msgs 289, 398). The open chip does not shrink; the others shrink first, then go to ⌄ (msg 398). Only a squeezed chip (narrower than its name needs, `data-squeezed`, measured by a ResizeObserver from the name, not the padding) tightens its right padding and puts the × over the end of the name, which fades out fully before the × (Valls, msgs 237, 274). On a chip that is not open the × shows on hover or keyboard focus. The chips that do not fit (each needs about 5rem) go into ⌄ ("Mais abas") at the row's end, before "+": a menu with each one's icon, name, kind and ×. A pick shows it. The open chip always stays in the row (Valls, msg 224). A chip that is not open has a tooltip after 400 ms with the full name and what it is ("Documento da sala", "Arquivo ao lado do chat"); the open chip has none (Valls, msg 222). A click on a chip shows its pane. Each chip has × that closes that chip, Equipe too. The × shows on the open chip, on hover and on keyboard focus. After a ×, the chip before it shows; after the last one, the panel closes and the card comes back (Valls, Dec 18).
5. "+" ("Adicionar aba") lists the panes that are not chips. A pick adds its chip and shows it. The chips are kept for this browser tab (all rooms), not saved.
6. The column has one width for every pane: the Doc, Equipe, the apps, a file and the call (Gimenes msg 3035). Drag its left border to change it; the width is kept in this browser. Equipe never changes it (the old option A, which narrowed the column for Equipe, is gone). `?team=b` (`room-layout/teamWide.ts`) shows a grid of person cards when the column is wide; `?team=off` (the default) shows the list.
7. A room under 1152 px wide (a container query on the room, `@6xl`: about a 1220 px window) has no card, so the chat keeps its width. The top bar's panel icon opens the panel on its list of items (item 10 of the top bar).
8. A DM and a group conversation have no Doc and no Equipe. The smart Inbox has no Equipe.
9. A phone does not change ("The top bar on phones").

Equipe ("Team") is a pane beside the chat, like Discord's member list (Online, Offline, Invited, with counts). It is not in the sidebar. Each person is one row: their avatar with the presence dot and their name. The email shows only on hover or focus. On the right of the row is one chip with that person's agents (`AgentMarks`, Pamela, mock "B" v3): the mark of the lead agent (the most active: working, then listening, then off), one status dot (green when it listens, amber when it works, gray when it is off or offline), and a muted "+N" when the person has more agents. A person with no agents has no chip. A hover or focus on the chip opens "Agents de <Nome> · N" beside it (`TeamAgentsCard`). The lead agent has the content of its agent card without "Fazendo agora": @name, client · machine, status, account · plan · model, the "Uso" bars (5h and Semana) with the pace tick and the projection (`AgentUsage`, shared with `AgentCard`), "Contexto", and machine · visto. The other agents are compact: mark, @name, client · machine, status, and one line with the 5h and Semana bars. Plan usage shows only for your own agents (the rule of `AgentCard`). On a phone, a tap on the chip opens the same card as a bottom sheet. After the chip, a computer shows the remove button (`user-minus-01`, "Remover da sala") on hover or focus of the row. Its place stays reserved on every row, so the row does not move. Your own row has none. It opens the same confirm dialog as before. On a phone, each row of another person has ⋮ in its place, with "Abrir conversa com <Nome>" and "Remover da sala". There are no progress bars, no @chips and no model text in the list. You are first, with "você" after your name and your marks like everyone's. Under your row there is only a quiet "Conectar agent" row (`AgentFoot connect`), which opens the "Conectar agent" dialog. Your row opens your agents (Pamela, mock v4): a click or tap anywhere on it shows "Seus agents" ("Your agents", text-sm), a muted line "#sala · só muda aqui", one row per agent (its mark, @name, client · machine, status) with its switch for this room, and "+ Conectar agent" at the end. It is the same list and the same switches as "Seus agents" at the foot of the sidebar (`AgentFoot connect` with `mine`, which renders `AgentRows`). On desktop it is a popover beside the row; on a phone (≤900 px) it is a bottom sheet. A hover on your row shows only a short muted hint, "Seus agents ›"; a phone shows a small chevron instead. The other rows have no switch. The "Conectar agent" dialog (`AgentAddWizard`) has three ways, each with one short line and one action: "No seu computador" (the computer rows, the setup command with Copiar, and "Windows: baixar .msi"), "Na nuvem" (Configurar) and "Numa sessão aberta" (Copiar prompt). Under them, "Fila e status" (`AgentQueue`: the queue and the "Aprovar sempre" rules) is closed, and only shows when the room has a queue or a rule. On a phone the list is the same, and the dialog is a bottom sheet. There is no Agents pane (Gui, thread 8590b528). The panel button in the top bar closes the pane. ⌥⌘B (Ctrl+Alt+B) opens and closes the pane. The browser remembers which of the two you left open (and whether you closed the pane), so every room opens the same way. A DM always starts on its doc. Its "Convidar pessoas" button opens the invite modal (`InviteDialog`, Pamela, thread 9fea5a73): emails as chips (a pasted list too), suggestions from the people you share rooms with, the room's link with "Aberta pra @domínio", and the invites that wait with copiar, reenviar and cancelar. "Enviar convites" sends one `POST /api/books/:id/members` for each email. A failed email stays as a chip with its error.

The central bar has the star, "Copiar link da sala" and "Webhooks" (`RoomActions`). These act on the room in its main thread and in a thread. The room menu in the rail also has these actions. Use "Editar sala…" in that menu to change the room's icon, color or name.

The separator divides two scopes. On its left, the controls change the view in the middle. The invite, call and panel buttons are on its right.

### The room's search

Open the desktop sidebar search with the magnifier or `/`. The field starts closed. The field replaces the filters while it is open. Matches replace the thread list. Click a matching message to jump to it. The smart Inbox uses this search for messages in its own room. A DM or a group conversation uses it too: the last button of the sidebar's bar (`SmartSidebar`), "Buscar na conversa (/)", searches the open conversation (Gimenes, 2026-12-18). The sidebar's bar always has this search, last, in every view on a computer: a room and its threads ("Buscar na sala (/)"), a DM or a group ("Buscar na conversa (/)"), and the Inbox, `/?inbox` and a thread the Inbox opened ("Buscar no Inbox (/)", the smart Inbox's room). `bun run screens --sidebar-search` checks each view.

`RoomSearchField` finds messages by words, a person, or both. A room's sidebar search also finds thread titles.

1. The person icon at the end of the field ("Filtrar por pessoa") lists the room's members. The picked person is a chip before the words.
2. A person with no words lists all of that person's own messages in the room, newest first. The messages of their agent are not included.
3. The sidebar results and Search pane list loaded matches and the server's pages of the room's history (`GET /api/books/:id/search`). "Mostrar mais" gets the next page.
4. The sidebar search has one ×, which closes it; it has no × to clear the words (Gimenes, 2026-12-18). Esc closes the sidebar search and returns focus to the magnifier. In the Search pane, Esc clears the words and the person. Backspace in an empty field removes the person.
5. When the search is empty, the pane that was open before comes back. If no pane was open, the pane closes. An empty Search pane never stays open.
6. Phones: the search icon in the top bar opens the Search pane in the sheet. The field is at the top of the pane.

### The top bar on phones

The phone layout is B: one line, like WhatsApp (Gimenes #6016, #6030, #6032, #6052):

1. ← goes back to the home. It shows the number of user center rows (see "The user center on phones"). Then the room's icon (a DM: the person's face) and the title. The title is not a button: it has no ▾ and a tap on it opens nothing (Gimenes, deco.chat df22340d msg 3135). A room's threads are the foot bar's Threads, in its main chat and its threads (see "The thread's bar on phones"; Gimenes msgs 3325, 3328; Gui msg 3327: no Threads button in the top bar). ← in a thread goes back to the room's main chat.
2. Under the title, a subtitle:
   - A room's main thread: "3 online · 2 agentes" when other people are online, "2 agentes trabalhando" when only agents listen, else the first names of the members.
   - A thread: the room's name and the epic's progress.
   - A DM: "online" when the person is online.
3. At the end of the bar: the Doc and Equipe icons (Gui #6295), the search icon (it opens the Search pane), then ⋮. The ⋮ menu has "Copiar link da thread" in an epic, then "Renomear thread" in an epic that you can rename (it opens a dialog with the title; the phone's title is not a field), then "Iniciar chamada" ("Ligar para <name>" in a DM) while the room has no call, then the other panes of the room: Arquivos, Apps and Lembretes (`phoneMenuPanes`, Gimenes #6117). Decisões is in the doc bar's ⋯, as on desktop. A DM has no Doc and no Equipe. A group conversation has a DM's bar (its people's faces, its title, and the members' names under it), with no Doc and no Equipe (no room document column, as in a DM). A button or an item opens that pane in the doc sheet. The button or item of the open pane has the accent background. A press on it closes the pane and goes back to the chat, in the same thread and at the same place (Gui #11950). Back does the same.
4. When a pane is open in the doc sheet, the bar shows the name of the pane, with the room's name under it. ← closes the sheet and goes back to the chat. There is no strip of pane tabs under the bar: use the Doc and Equipe buttons or ⋮ to go to a different pane.

### The thread's bar on phones

In a room's thread (from a room or from the smart Inbox) and in a room's main chat (Gimenes, df22340d msg 3328), the foot bar is the thread's bar, not the tabs (A, Gimenes, deco.chat df22340d msg 2985). In the main chat Link copies the room's link and Chat is the open item. The smart Inbox's main, a DM and a group keep the bar of items 3 and 4 above:

1. The top bar has ←, the title, Busca and ⋮ (Gimenes, df22340d msg 3279): the room's name (the smart Inbox: "chat") and the epic's progress on one small line, the thread's title in bold under it, with no ▾. The title opens nothing (msg 3135). Busca (`search-md`) opens the Search pane. ⋮ (`dots-vertical`) has, in this order (Gimenes, df22340d msg 3325): the room's panes, the desktop card's items (`sidePanelItems`) but Doc, as Apps, Arquivos, Equipe (not in the smart Inbox), Lembretes and the side file, with the card's tinted icons and counts; then, after a line, "Renomear thread" and "Matar thread" when you may and "Call sem gravar" when the room records calls. A pick opens that pane in the sheet. Items 3 and 4 above are for the smart Inbox's main, a DM and a group.
2. The bottom bar is the same bar as the tabs (`PhoneBar` and `PhoneBarItem`: the same height, padding, icons and the rail's 24×3 bar under the open item), in one order in every thread, a room's and the smart Inbox's: Doc · Threads · **Chat** · Link · Chamada (msgs 3042, 3065, 3279, 3325). Always five, Chat exactly in the middle, and every item is a direct action: no item opens a menu (msg 3272).
   - Threads (`layers-two-01`, the home's Threads tab icon) opens the room's threads in the drawer from the top, the current thread marked, and is the open item while the drawer shows (msg 3325; the drawer of #1469). The smart Inbox has no room drawer: its thread list is the Inbox, so Threads goes to the Inbox's list (the home).
   - Link (`link-01`) copies the thread's link ("Copiar link da thread", the room's in its main thread, `copyThreadLink`) and says "Copiado". It is never the open item.
   - Chamada (`phone`) starts the call, the same action as "Iniciar chamada". It is disabled, not hidden, while the room cannot start one (calls off, or a call already on: the call's own controls join it).
3. Chat (`message-dots-square`, Gimenes msg 3063) is in the middle and is always the main item: it is open (filled, with the bar) while the conversation shows, and a tap on it goes back to the conversation. A tap on Doc opens the doc in the doc sheet and makes it the open item; a tap on it again goes back to the chat. Apps is in ⋮ (msg 3325).
4. The composer sits right on the bar (the room layout's tab-bar row keeps the bar's place). While the keyboard is open, the bar and its row hide: the keyboard is the visual viewport ending over 150 px above the layout viewport while a text field has the focus (`watchKeyboard`, `data-keyboard` on `<html>`), not the focus alone. The bar comes back as soon as the keyboard goes, however it goes (blur, Done, a swipe, back), and a tap on the composer does not move it (Gimenes, df22340d msg 3238).
5. Every item of a menu on a phone (`DropdownMenuItem` under `md`: the top bar's ⋮ and the other phone menus) is at least 44 px tall, a finger's target (Apple HIG; Gimenes, df22340d msg 3266). Use the `--spacing-touch` token (`max-md:min-h-touch`). A computer keeps the compact items.

### The message box and the doc

The agents write the docs and the tasks. A person asks for a change in a message (Gui #11950). The task list has no field to add a task.

1. A room has one composer. It is under the chat. When the doc hides the chat, the composer is at the foot of the doc: on a phone, and in Expand on a computer. It does not scroll with the doc.
2. The composer writes to the thread of the chat on the screen. When the doc hides the chat, it writes to the thread of the doc. The room's doc is the main thread's (`composerThread` in `room-scope/controller.ts`). The draft of a thread is the same in the two places.
3. After a send, the person stays in the doc. A line over the composer (`FocusPeek`) shows the sent message for 4 seconds, then the agent at work or the last reply. A message that did not go stays there as "Não enviada". A click on the line opens the chat of that thread.
4. An old version of the doc keeps the composer: the message goes to the same thread.
5. On a phone, the composer is hidden while the person edits the doc, because the keyboard leaves space for one field only.

### All drawers on phones

All drawers on a phone are one component with one flow in the code (Gimenes #6174, #6175, #6221). Only `side` changes the look. New message, Salas da empresa, the room switcher and the actions of a message are all `Drawer` + `DrawerContent` (the room's threads drawer opens from the Threads button, not from the title):

1. One engine: `createDrawerMotion` in `web/lib/studio/drawer.ts`. One progress value (0 closed, 1 open) moves the panel's keyframe (`animate-drawer-<side>`) and the scrim's (`animate-drawer-scrim`). Open in 360 ms, close in 260 ms, with the `ease-drawer` curve. A slide lasts in proportion to the distance that is left. With reduced motion, there is no slide.
2. One gesture: a finger on the panel, the grab bar or the scrim drags the drawer towards its edge, on every side. Past a quarter of its size, it closes. Else it goes back. A drag in content that you scrolled scrolls the content. A finger can catch a drawer while it slides.
3. A tap on the grab bar or on the scrim closes the drawer. Escape closes it.
4. The owner decides. The drawer asks to close (`onOpenChange(false)`), and the owner closes it.
5. One panel shape for each side (`drawerPanel`), and one grab bar (`DrawerHandle`). `fill` makes the drawer as tall as it can be.
6. The phone doc pane is not a drawer: it takes the place of the chat, under the top bar, with no scrim.
7. For a new drawer, use `Drawer` and `DrawerContent` with `side` (top, bottom, left or right). Do not use `Sheet` for a drawer on a phone.

### Controls of the view

A control of the view acts on all of the view, not on one item in it. Examples: the scope of a list, an action on all items, the actions of the open epic.

1. If the main view needs controls of the view, put them in the top bar.
2. Put them after the name of the view and before the search and ⋮.
3. Put a vertical `Separator` between them and the search.
4. Do not give the view a second header with its name. The top bar already names the view.
5. Use a maximum of three controls. If you need more, use a menu.
6. Use the top bar's size: `Button` `size="default"` (`h-8`), or `IconButton` `size="icon"`.
7. For a choice between two or three scopes, use a segmented group (`role="group"`, one `aria-pressed` button for each scope).

To add controls for a view:

1. Write one component for the controls, in the folder of the view. Example: `CallControls` (from `RoomScene`).
2. In `RoomScene`, give that component to `RoomHeader` as the `viewControls` snippet.
3. Give `viewControls` only while the view is open.
4. On phones, draw the same component at the top of the view, with `md:hidden`.

The top bar on phones has no space for the controls of a view. That is why the view draws them on phones. Use one component for the two places, so that they stay the same.

| View                                                       | Controls of the view                                                   | Component                                                                                                     |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Epic thread                                                | The status pill ("A fazer" … "Arquivado"), with a menu of the statuses | `EpicActions`, in `RoomBarTitle`. Phones have no status control (Gimenes #4065).                              |
| Each thread of a room, while people are in the room's call | The green phone with how many are in it                                | `CallControls`, from `RoomScene`. With no call, "Call" is a button in the bar on desktop, and in ⋮ on phones. |

### The call

While a person is in the room's call, the call takes the view (`CallStage`, the `stage` of `RoomLayout`):

1. Desktop: the stage is at the left and the chat is a column at the right. The sidebar goes to its rail and the pane closes. When the person leaves the call, the sidebar and the pane come back as they were.
2. The stage shows the shared screen, or a grid of the people (camera or face). A click on a person puts that person on the stage, with the others in a row of small tiles.
3. The controls are under the stage, with their text: microphone, camera, screen, full screen, chat, leave. They are not in the top bar, because they are more than three.
4. A green ring marks who speaks. An icon marks a microphone that is off and a screen that is shared.
5. Full screen is the room's layout without the sidebar and the top bar, so that the chat can open beside the stage.
6. Phones: the stage is above the chat.
7. A person who is not in a call that is on gets one line above the chat: who is there, and "Entrar na call (n)".
8. The "Mais opções" menu of the controls has the microphone and the audio output of this device ("Microfone", "Saída de áudio"), as radio items. It shows the output list only if the browser can change the output (`setSinkId`). Safari and Firefox do not show it.

### What does not go in the top bar

1. An action on one item stays on the item. Example: the menu of a thread's row in a room's sidebar.
2. A filter for a part of the list stays at the top of the view. Example: a room's inbox chips (Pra você, Todas, Done).
3. An action on the selected items stays in a bar above the list. That bar shows only when you select an item.
   - In the chat, the bar of the selected messages ("Encaminhar", `ForwardBar`) takes the composer's place. A bar above the chat covers or moves the messages, because the chat keeps its scroll at the bottom. Its "Copiar" ends selection mode and the room notice says "Copiado".
4. A request of your own Claude does not go in the top bar. It takes the composer's place (`ComposerAsk`).
   - A request is a question of your own Claude that waits on you in this thread: a permission or a plan (⏸), or a question (❓). `composerAsks` in `composer/asks.ts` finds them.
   - The request shows the question and numbered options. A click, 1–9, or Enter on the focused option (↑/↓ move) picks one.
   - In a multi-select request, a click, 1–9 and Enter toggle an option. A button ("Enviar", or "Próxima" in a slider) sends the picked options.
   - The last option, "Outra coisa…", looks like the other options (as "Type something" in Claude Code). It has no separate "Conversar" button. It gives the turn to the composer: the draft replies to the request, so what you type and send answers it. On a permission or a plan, free text goes as a deny ("Negar: <text>"). A text that is exactly one of the request's options, or that already starts with "Negar", goes as it is.
   - While the composer has the turn, a pill above it names the request ("voltar pro pedido"). Esc in the composer, the pill, or × on the reply goes back to the request. After the answer goes, the request comes back with the next request, if one waits.
   - The x at the top right of the request, or Esc in the options, closes it without an answer (Valls, Dec 2026: Esc is leave). The room marks every request on screen closed as "dismissed" (`ask.dismiss`), so it does not come back on reload or on another device, and the thread shows "Fechado sem resposta". On a wait (`b`, `m`, `t`), the x or Esc folds the bar back to its pill. While the answers go out, the x and Esc do nothing.
   - A request older than `ASK_LIFE_MS` (15 minutes, `shared/room.ts`) leaves the composer by itself and shows as "foi pro terminal": its hook ended at 630 seconds, so nobody reads an answer after that.
   - Two or more requests are a slider: a tab for each request, ←/→ to move, "Revisar", then "Enviar tudo".
   - The thread body does not show a request that waits. An answered request is one compact line (`AskLine`: "Aprovado · Bash · 15:36").
   - The request and its answer are private to you (`src/privateAsk.ts`). Thus the line has no "só você vê" badge.
   - When no request of your Claude waits, the other waits on you in the thread (`b`, `m`, `t`) use the same bar, with the actions of `web/features/waits/doneAction.ts`: `m` and `b` "Responder" or "Feito" (with "Desfazer" for 5 seconds), `t` "Aprovar" or "Devolver". The highest one shows first (`b`, `m`, `t`). The bar starts collapsed as the pill over the composer, because reading a message also clears its `m`. Only the person that the wait is for sees it: the waits come from their `/api/me`.
   - A delivered thread that is still open does not ask in the composer to be marked done. Its status in the thread's bar marks it done.
5. The close button of a view stays in the view.

## Long chat messages

CSS caps a folded message at 26.25 rem (420 px at the default root font size) from its first paint. The cap includes text, images, app attachments and cards. A short body keeps its natural size. When a body exceeds the cap, its bottom fades into a line with a centered chevron.

Click the body or the plain parts of the header to toggle it, or use the chevron. Controls that cross the clip cannot receive focus until they become visible. A jump to a message opens its body before scrolling. The height animates in both directions where the browser supports intrinsic size transitions. It changes at once with reduced motion or without that support.

## Avatars

Every avatar is one component, `Avatar` (`web/lib/components/Avatar.svelte`), with a `subject`: a person, an agent, a bot (a webhook or a channel bot), a room or a group (Gimenes, Dec 2026: "unify under a single component for avatars").

1. One rule picks what it shows: `avatarOf` (`web/lib/components/avatar.ts`). First the subject's own picture, then the fallback of its kind:
   - A person: the uploaded picture (`/api/avatar/<email>?v=`), else the face their email draws. A person known only by name (a public profile): the picture, else the initials. Nobody: the person icon.
   - An agent: its own picture, else its kind's tile (Claude's orange ✻, Codex's ◎, Gemini's ✦…).
   - A bot: its own picture, else the zap tile.
   - A room: its icon, else the marble its title draws.
   - A group: the first two people on a diagonal.
2. A call site gives the subject and a `size`. It does not choose a picture, a glyph or a fallback, and it does not draw an `<img>` for an avatar. The URLs are built in `shared/avatar.ts` only.
3. A badge (an agent's person in the corner) is a second `Avatar` in the caller's `relative` box. A presence dot is `PresenceDot`. A room's signals are `RoomAvatar`, which draws its cover with `Avatar`.
4. Only `Avatar.svelte` draws the design system's tile (`web/lib/studio/AvatarTile.svelte`). `bun run check:guidelines` fails on another import of it.

## Lists

A list of items to act on follows these rules. The Inbox is not one of them: it is a list of threads, as a room's sidebar (see the Inbox rules above).

1. Show each item in two lines: who and where on the first line, a preview on the second line.
2. Remove the Markdown marks from a preview (`inboxPreview`). Show the full text when the person opens the item.
3. Show the actions of a row when the pointer is on the row, or when the row has focus or is the current row.
4. On touch screens, show the actions all the time (`[@media(hover:none)]`).
5. A click on the row opens the item. The row actions do the other tasks.
6. Give the list keys: `j` and `k` move, `o` opens, `r` replies, `e` resolves, `x` selects. Show the keys in one line under the list.
7. Do not handle keys when the focus is in a text field.
8. A notification is an unread conversation (Gimenes, 04/12). One function gives every red number (`shared/needsYou.ts`): the Inbox count on the rail and in the DM list, the number of a room tile or a folder, and the number of a thread in the sidebar. It counts the conversations that are unread for you (`u`), 1 for each conversation. A mention (`m`), a task in review (`t`), a question of your Claude (`a`, `b`) and a thread of yours (`e`) are not in the number. A room is the sum of its conversations, and the Inbox is the sum of the rooms. `/api/me` sends these numbers (`counts`) for all your waits, without the limit of the `waits` list. The badge (`StateBadge`) has three states: the red number (always red, `bg-destructive`), bold (a conversation with new messages that is not for you: the row's text, not a badge), or nothing. It has no glyph, ring or pulse; its tooltip says why the number is there. One rule says which message makes a conversation bold, on the server and in the replica (`shared/threadForYou.ts unreadLine`). A conversation is "unread for you" (`shared/threadForYou.ts unreadWaitTargets`) when a new message comes in a thread where you wrote, somebody mentioned you, or your agent wrote or reacted; in the main thread, when a message mentions you, or a person writes to you in a DM (the other person's agent in a DM does not count, unless it mentions you); anywhere, when your agent writes. A task in review or a question of your Claude that arrives counts once too. It gives you one `u<conversation>` wait, 1 for each conversation and not 1 for each message. The room keeps the truth (`thread_reads.ping_id`, in the Book) and writes the `u` row in D1 only when it changes. Reading the conversation, writing in it, marking the room read or marking the thread done clears it. A thread that is not for you shows only a small grey dot for its new messages, never a number, so a room's number is always the sum of its threads. A thread's row uses the same slot for your notification level (Gimenes, 2026-12-18, `StateBadgeInput.level`): an `@` (the `at-sign` icon, in the same red badge) when someone mentioned you there and you did not read it yet (an `m` wait), else the red number. At "Só menções" (the default) the row shows only the `@`, never the number. The room's main row, a room's tile, a folder and the tray keep the number.

## Feedback

1. While a list loads for the first time, show `Skeleton` rows with the shape of the real rows. Do not show only the word "Carregando…".
   - A loading view takes its shapes from the same place as the real view: `composer/shape.ts` for the composer, `room-shell/shape.ts` for messages and epic rows. A loading room opens its pane as the room will (`documentClosedBefore` in `room-layout/model.ts`). If you change a shape, change it there.
   - The top bar's loading state (`RoomSkeleton`) draws the same slots as the loaded bar (`RoomHeader`), in the same order, widths and gaps, decided from what the route already says: a room's main thread, a room's thread, a thread beside the Inbox's list (`?inbox=1`), a DM (Gimenes, deco.chat e29d6c87 msg 3287). It never draws a placeholder that the room then removes, and the room adds no button to it. A button that needs the room's data keeps its slot: the thread's status is a pill of one width whatever its status (128 px, 32 px with only its icon in a narrow bar). If you add, remove or move a control of the bar, change both. `bun run screens -- --topbar-cls` checks each view at 1440 px and 1100 px, light and dark: the bar's CLS stays under 0.001 and no control's x or width changes from the first paint to the loaded room.
   - On a phone the loading room has the loaded room's bars too (Gimenes, deco.chat df22340d msg 3296): the top bar (←, the room's 36 px icon, the title and its subtitle line, then search and ⋮; Doc and Equipe only without the foot bar; in a thread the room's name on a small line over the thread's title), the foot bar of a room's main and threads (Doc · Threads · Chat · Link · Chamada, `PhoneBar`) with the room's place for it under the composer (`PHONE_THREAD_BAR_SPACE`), and the composer's box as tall as the composer (`COMPOSER_LINE`). `bun run screens -- --phone-cls` checks a room's main thread, a room's thread, a DM and the Inbox (`/?inbox`) at 390 px, light and dark: the top bar's controls, the composer's box and the foot bar do not move from the loading state to the loaded room, and the page's CLS stays under 0.001. It also opens the Doc, Apps and search panes of a loaded thread while their data waits (CLS under 0.05).
   - Content that lands later does not move what is already drawn (msg 3296): a short chat's timeline is as tall as the chat and puts its rows at its foot, so older messages land above without moving it; the Inbox's bar row is kept while your account loads; a list's loading row (older messages, the next page of threads) is a new row for each page, so it never slides down. On a phone the DM list is not under the Threads list (the DMs are in Salas).
2. While an action runs, show a `Spinner` in its button and disable the button.
3. When an item leaves a list, animate it out (`slide`, about 200 ms). Do not let it disappear in one frame.
4. If the person set `prefers-reduced-motion`, set the duration of each animation to 0.
5. For an action on many items, or an action that removes items, give "Desfazer" (Undo) for 5 seconds. Do not ask for a confirmation first.
6. To make Undo possible, send the action to the server after the 5 seconds. If the view closes before that, send the action at once.
7. If the action fails, put the items back and show the error in the view.
