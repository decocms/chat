# Agent deliberate decisions

This file is a log of the decisions that agents made without a human instruction. A human reviewer reads it later and approves or rejects each entry.

## What to record

Record a decision when all of these conditions are true:

- You selected one option from two or more options.
- No human told you which option to select.
- A reviewer can possibly want a different result.

Examples:

- You added, removed or changed a dependency.
- You deleted code, files or data.
- You selected one design from two or more designs.
- You interpreted a request that has two or more meanings.
- You did not do a check or a step of a procedure.

Do not record these items:

- Formatting, and changes that a tool makes automatically.
- A fix that a failed check tells you to make.
- A decision that a human gave you in an instruction.

## Procedure

1. Make the decision.
2. Add one entry at the end of this file. Do not change the other entries.
3. Use the template below.
4. Put the entry in the same commit as the change.
5. If you cannot undo the decision, stop and ask a human first.

Only a human changes the `Status` line.

## Template

```markdown
### <YYYY-MM-DD> · <branch> · <title, 8 words or less>

- Agent: <model>
- Context: <the problem, 1 or 2 sentences>
- Decision: <what you selected>
- Other options: <what you did not select, and why>
- Risk: low | medium | high
- Undo: <how to undo it>
- Status: open
```

The ID is the date and the branch, not a number. Thus, two agents on different branches do not make the same ID.

## Entries

### 2026-12-17 · feat/settings-usage-1871 · Measure deliberate use in Settings

- Agent: Codex
- Context: Account, Agents and Cloud agents fetch their data automatically. Requests to those loaders cannot show whether someone used the settings.
- Decision: Record a visible Settings visit, section titles that stay at least 75% visible for one second, and deliberate navigation or control use. Record each signal once per mounted view and keep only the section and signal as event dimensions.
- Other options: Page loads miss in-app navigation, and action counts alone miss the read-only sign-in history.
- Risk: low
- Undo: Remove the Settings usage event route and its browser callers.
- Status: open

### 2026-11-24 · refactor/thread-done · A thread is done, never archived

- Agent: claude-opus-5-5
- Context: Gimenes asked to purge "archived" for threads from the code base (#4466) and selected "everything, also the column (migration)" (#4505). He did not say how to migrate each room, what to do with agents that still send `archived`, or if the room archive changes (he did not select that option).
- Decision:
  - In each room, the Book renames `epics.archived` to `epics.done` (`ALTER TABLE … RENAME COLUMN`) when it starts, before the loop that adds missing columns. Otherwise that loop adds an empty `done` and every done thread opens again. The values stay: 1 = done, -1 = a person opened it again, 0 = open.
  - The wire field `Epic.archived` becomes `done`. The socket command `epic.archive` becomes `epic.done`, the Done tab state is `done`, and `archiveEpic` becomes `setDone`.
  - MCP: `update_thread` documents only `status`. It still accepts `archived` and `mark_done` without documentation, because agents with an older plugin send them. `read_room` and `search` send `done`.
  - The thread texts that were not used ("Desarquivar thread", "Arquivar thread", "Arquivado") are removed. The old `dismissed` status shows as Feito.
  - Unchanged: the room archive ("Arquivar sala", `members.archived_at`, `/archived`), the old entries in this file, and the words in the mark_done question ("pode arquivar", "arquiva essa"), because people still type them.
- Other options: Keep the column and rename only the code (the column was part of the request). Drop the column and read only `status` (-1 has no place in `status`). Refuse `archived` from old agents (their `update_thread` calls fail).
- Risk: medium. After the deploy, a plain revert reopens every done thread, because the old code adds an empty `archived` column.
- Undo: Revert the commit and also add a reverse rename (`RENAME COLUMN done TO archived`) before the add-columns loop.
- Status: open

### 2026-11-24 · feat/router-action-cases · One feedback table for all of the router, with suggested cases

- Agent: claude-opus-5-5
- Context: Gimenes asked for reports and a self-improving loop for every part of the router, not only wake (#4481). He selected "1 + 2 + 3" and asked to move the old table into the new one (#4483), with the name `router_feedback` (#4485). He did not say which undo signals to use, how long "soon" is, or how the old table goes away.
- Decision:
  - One D1 table `router_feedback`, key (room, message, action, who). `action` is "wake" or the name of a router action or reading. The list comes from `ROUTER_ACTIONS` and `ROUTER_READINGS` (`FEEDBACK_ACTIONS`), so a new action gets reports and its own bench part ("<action> (D1)") with no other change.
  - The old rows of `router_cases` are copied with `INSERT OR IGNORE` in the schema. The old table stays and nothing writes to it. The bench reads it only if `router_feedback` does not exist yet (before the deploy).
  - Three undo signals write a `suggested` row: a thread opened again within 30 minutes after a Jev close, a reply thread the router made and a person deleted within 30 minutes, and a wait the router read that its person cleared with the Inbox's ✓. "Resolve all" does not count, because it is cleanup. A suggested row does not run in the bench. The person's agent asks them (`router_feedback_suggested`) and records the answer as a `case`. A suggestion never replaces a case.
- Other options: One table for each action. Run suggested rows in the bench (a reopen is not always a router mistake). Drop `router_cases` (a destructive D1 change).
- Risk: low. A wrong suggestion only makes an agent ask one question.
- Undo: Revert the commit. The table and its rows stay, unused.
- Status: open

### 2026-11-24 · feat/router-bench-all · Every router bench case must pass, with the D1 cases

- Agent: claude-opus-5-5
- Context: Gimenes raised the bar (#4444, #4462): every case must pass, the repository cases and the production cases in D1, and the CI must read D1. He creates the Cloudflare token. He did not say how to handle Jev's noise or what CI can print.
- Decision:
  - A case that fails runs two more times. It passes only if both of those pass (2 of 3). A false yes is counted when the case still fails.
  - The compare fails when a part of the pull request is under 100% or has a false yes, as well as when a score goes down. A part that main does not have must also pass all its cases.
  - The D1 cases are their own part ("acordar (D1)"). The bench prints only their number and note, never their text, because the repository and its CI logs are public.
  - The bench reads the database `chat` with `bunx wrangler` (it read `deco-chat` with `npx`, which does not exist, so `--d1` never worked). CI needs only `CLOUDFLARE_API_TOKEN`; the account ID is in `wrangler.jsonc`.
- Other options: Run each case 3 times always (3 times the cost). Fail on the first miss (Jev's noise fails good pull requests). Keep the D1 cases in the same part as the repository cases.
- Risk: medium. A pull request that does not touch the router's behavior can fail on a case that Jev misses 2 of 3 times. Then fix the question or the case, or ask a human.
- Undo: Revert the commit, and delete the `CLOUDFLARE_API_TOKEN` secret.
- Status: open

### 2026-11-24 · fix/email-theme · The e-mails use the app's light theme

- Agent: claude-opus-5-5
- Context: Gimenes said that the digest e-mail has the wrong background color and fonts (#4457). All e-mails use one layout (`emailHtml` in `src/auth.ts`), which still had the old blue theme and a Caprasimo title. He did not give the new colors.
- Decision: The layout and the inline colors of the digest, mention and invite e-mails take the app's light tokens from `web/styles/tailwind.css`: the page is `--vb-muted`, the card is white with `--vb-border`, the text is `--vb-foreground`, the secondary text is `--vb-muted-foreground`, links are `--vb-link`, and buttons are `--vb-primary` (near black) with white text, as in the app. The font is Inter (from Google Fonts) with system fallbacks, and the title is Inter 600. The e-mail stays light only (`color-scheme: light`).
- Other options: Lime brand buttons (`--vb-brand`). A dark version for mail apps in dark mode.
- Risk: low. Only the look of the e-mails changes. A mail app that blocks web fonts shows the system font.
- Undo: Revert the commit.
- Status: open

### 2026-11-24 · feat/phone-message-actions · Hold a message on the phone to open its actions

- Agent: claude-opus-5-5
- Context: Gimenes asked for the message actions on the phone (#4402). He approved a long press that opens a sheet (#4437, #4440), and said to keep only the right swipe, for reply. He did not give the time, the order or the reactions in the sheet.
- Decision:
  - Holding a message for 500 ms without moving more than 8 px opens a sheet from the bottom. Android's own long press (a contextmenu event) opens the same sheet, only once.
  - The sheet has, from the top: six quick reactions and "more reactions", then Reply, Create thread, Copy text, Copy link, Edit, History, and Delete (in red, last). Each row closes the sheet, then acts. A row shows only when the hover toolbar shows the same button.
  - The sheet is in `MessageActions`, next to the toolbar, so it uses the same copy, edit, delete and history code.
  - The left swipe (copy and link) and the long right swipe (thread) are gone. A right swipe of any length replies.
  - On a touch screen, a message is not selectable (`select-none`, no iOS callout), because a long press opens the sheet. "Copy text" in the sheet copies it.
- Other options: A bar of buttons that a tap shows. Keep the long right swipe for a thread.
- Risk: low. People cannot select a part of a message on a phone. They copy all of it from the sheet.
- Undo: Revert the commit.
- Status: open

### 2026-11-24 · feat/router-actions-waits · The router questions at the 0.8 floor

- Agent: claude-opus-5-5
- Context: Gimenes fixed every action threshold at 0.8 (#4435) and asked for adversarial review agents to find a better use of Jev. He did not choose the variant.
- Decision:
  - Three review agents (wording, call structure, new cases) gave 32 new bench cases and four variants. The bench ran each variant with the real Jev.
  - `answer_thread`: one short positive question plus two vetoes (V3). It got 22/22, also the "llm or regex?" case.
  - `mark_done`: the new wording without vetoes (V1). It got 35/35. The vetoes stopped true cases ("pode fechar" at 0.95).
  - The waits question gets one sentence: a request to the author's Claude to ask a person ("pergunta pro Bruno…") does not wait on that person.
  - The veto threshold is 0.5 (`VETO`).
  - The waits threshold stays 0.7, as before in production. The 0.8 floor is for actions only.
- Other options: Two calls (actions without the room context, V2: 34, 21). Vetoes on both actions (V3: mark_done 30). The old questions at 0.8 (V0: 33, 18, two false yes).
- Risk: low. In two runs of V4, one true case missed once ("arquiva essa" at 0.78). No false yes in either run.
- Undo: Revert the questions in `src/routerActions.ts`.
- Status: open

### 2026-11-24 · feat/router-actions-waits · Router actions, stage 2: waits joins the router's Jev call

- Agent: claude-opus-5-5
- Context: Gimenes approved the 3 stages (#4379) and asked to start the follow-ups (#4425, #4426). Stage 2 moves "who waits on whom" (`findWaits`) into the one Jev call of the router actions. He did not say how.
- Decision:
  - A new kind of registry entry, a reading (`ROUTER_READINGS`): questions that join the same call, whose answers the room keeps. `waits` is the first one.
  - For a message of a person, only the question "does this ask something of Ana?" moves. The question "does this answer an earlier ask?" is not needed there: `answeredHere` already deletes the author's earlier waits in that thread.
  - Waits now appear at once, not about 30 seconds later.
  - `findWaits` keeps the messages of agents (the router actions do not see them) and the messages of people that the router pass did not read, 2 minutes after the message.
  - The bench runs each case as production does: all actions and readings in one call, in a room with three other people.
- Other options: Keep `findWaits` on the alarm and only share the prompt. Move the messages of agents into the router pass too.
- Risk: medium. With more questions and more context in one call, Jev can score `mark_done` or `answer_thread` differently. The bench shows it.
- Undo: Remove `waits` from `ROUTER_READINGS` and the skip in `findWaits`.
- Status: open

### 2026-11-24 · feat/router-actions · How the router bench check compares

- Agent: claude-opus-5-5
- Context: Gimenes approved a GitHub Actions check for the router bench (#4412, #4414). He did not say what "worse" means or which version of the cases the base runs.
- Decision:
  - The check runs the branch's bench script and cases on main too, so both sides answer the same questions. A part that main does not have (for example the router actions before they merge) is "new": it is shown, not compared.
  - It fails when a part's score goes down, when an action has more false "yes" answers, or when a part is gone.
  - It is not a required check. Gimenes can make it required in the branch protection.
- Other options: Compare with stored scores in the repository (they go stale). Allow a small drop (Jev can move by a case between runs).
- Risk: low. Jev can answer a case near the threshold differently between runs, and then the check fails without a real change. Run it again, or move the case's threshold.
- Undo: Delete `.github/workflows/router-bench.yml`.
- Status: open

### 2026-11-24 · feat/router-actions · Router actions, stage 1: the registry, answer_thread and mark_done

- Agent: claude-opus-5-5
- Context: Gimenes asked for router actions (#4369): actions that the server does without the person's agent, in one shape, so that future actions follow a template. He approved 3 stages (#4379). He did not give the thresholds, the message length, or how a person sees a wrong guess.
- Decision:
  - `src/routerActions.ts` holds the registry. Each action has `when` (synchronous), `ready` (asynchronous, optional), `exact`, `question`, `threshold` and `run`. All the actions that apply to a message share one Jev call.
  - `answer_thread` is the old `answerIntent`, with the same question and the same threshold (0.7).
  - `mark_done` keeps the exact phrase, without a model. Jev is asked only for a message of 60 characters or less in an open thread, with a threshold of 0.8. A short message is usually a closing word, so the cost and the false hits stay low.
  - When Jev closes a thread, the server posts "✓ Marquei esta thread como feita. Escreva qualquer coisa aqui para reabrir." Any message from a person already opens a done thread again, so no new undo control is necessary.
  - Without `MODEL_JUDGE` (tests) or with it set to `off`, only the exact phrases act.
- Other options: Ask Jev about every message in a thread. Add an undo button that calls a server command.
- Risk: medium. A wrong guess closes a thread. The line in the thread says so, and one message opens the thread again.
- Undo: Remove the `mark_done` question (keep `exact`), or revert the commit.
- Status: open

### 2026-11-24 · feat/ack-doing-status · Which threads an agent's ack moves to Fazendo

- Agent: claude-opus-5-5
- Context: Gimenes (#4368) asked to remove the ✻ in the thread list and to move the thread to "doing" when an agent works on it. He did not say which statuses change.
- Decision:
  - Only an ack with `doing` on a message in a thread moves it, and only from A fazer. Review and done stay: a person set them. An archived thread stays archived.
  - An ack on a message in main changes no thread.
  - The ack does not move the thread back when the agent finishes. The thread stays Fazendo until a person or the tasks change it.
  - The ✻ goes from the thread row only. The ✻ under a message in the chat ("X está trabalhando nisso") stays.
- Other options: Move review back to doing too. Show Fazendo only while the ack is open (a computed status, not a stored one).
- Risk: low. A thread can show Fazendo after the agent stopped, until somebody changes it.
- Undo: Revert the commit.
- Status: open

### 2026-11-24 · feat/notify-offer · One notifications offer for each device

- Agent: claude-opus-5-5
- Context: Gimenes asked for notifications on by default (#4354) and picked both ways to get there (#4363): a banner and the first send. A browser shows its permission prompt only from a click or a key, so the app cannot turn them on alone.
- Decision:
  - A device that never chose (permission "default", switch off, push supported, not iOS web) gets one offer. `vb.notifyAsked` in localStorage records that the offer happened. After that, only `/settings` turns notifications on.
  - The banner is a row at the top of the room's attention area and a card at the top of Home. "Ativar" asks the browser. The × only records the offer.
  - The composer's send asks the browser on the first send of a device, in the same gesture, before the message goes.
  - Turning the switch off in `/settings` also records the offer.
  - If localStorage throws, the offer does not show.
- Other options: Ask on page load (browsers block or quiet a prompt without a gesture). Show the banner again after a × on another day.
- Risk: low. A person who refuses the browser prompt is not asked again on that device.
- Undo: Revert the commit.
- Status: open

### 2026-12-16 · feat/chat-identity · deco.chat's own voice is "chat" for everyone

- Agent: claude-opus-5-5
- Context: The user asked to rename @vibe to "chat", the official name with the app's icon. A first pilot showed it to one account only.
- Decision: Every account sees the author "ai" as plain "chat" with `/icon-192.png`. A stored "@vibe" renders "chat". The author id, the stored text and `shared/agentRules.ts` stay as they are, so agents still read and write @vibe. The CLI reads "chat" and "@vibe" as the author "ai" (version 1.10.154). The card is in a separate PR.
- Other options: a per-account gate (dropped by the user); rename the stored author (a data migration, with no gain).
- Risk: low
- Undo: Revert the PR.
- Status: open

### 2026-11-24 · feat/phone-a2 · Phone strip: where Apps, Agents and the sheet row go

- Agent: claude-opus-5-5
- Context: Gimenes approved A2 for phones (#4331): a strip with Doc, Arquivos, Decisões and Notas (= Lembretes) under the top bar, people as avatars at the bar's end, and "Apps fora". He did not say where Apps and Agents go, or what to do with the doc sheet's tab row.
- Decision: Apps and Agents stay in the drawer's tab row, so the phone does not lose them. While the doc sheet is open, the strip hides and the sheet's tab row (which is also the handle that closes the sheet) takes its place, so there is one row of tabs at a time. Your account stays at the drawer's top; a DM keeps it in the bar.
- Other options: Remove Apps from the phone. Keep both rows while the sheet is open. Put Apps in the strip.
- Risk: low
- Undo: Revert the commit; `phonePanes` again feeds the drawer row.
- Status: open

### 2026-11-24 · feat/thread-one-click · Desfazer only for threads from main

- Agent: claude-opus-5-5
- Context: Gimenes approved one click for "Criar thread", with a 5 second "Desfazer" (#4310). A thread from a message in another thread also gets a line in `main` that the server writes. The app has no command that deletes that line.
- Decision: The thread shows "Desfazer" only when its source message is in `main`, and only while the thread is empty. The notice is in the footer of the source card at the top of the new thread, not a floating toast, because the click opens the thread and the message view unmounts. A small store (`web/features/chat/threadUndo.ts`) carries the new thread ID from the message view to the thread view.
- Other options: Undo everywhere, and leave the orphan line in `main`. Add a server command that deletes the epic and its origin line: that changes the server for a rare case.
- Risk: low
- Undo: Remove the `startedThread` check in `Chat.svelte`, or set `startedThread` for all sources in `Message.svelte`.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Keep the plugin Markdown files

- Agent: claude-opus-5-5
- Context: The human told me to remove all Markdown files except `README.md`.
- Decision: I kept `claude-plugin/commands/*.md`, `claude-plugin/skills/deco-chat/SKILL.md` and `herdr-plugin/README.md`.
- Other options: Remove them. That breaks the Claude Code plugin, because these files are its commands and skill. The herdr marketplace shows the herdr README.
- Risk: low
- Undo: Delete the three files. Then remove the commands and the skill from the plugin.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Delete the non-Markdown migration evidence

- Agent: claude-opus-5-5
- Context: `docs/` contained about 480 JSON, PNG, log and gzip files. They were evidence for the deleted Svelte migration reports.
- Decision: I deleted them with the reports. I moved the 6 data files that scripts read to `scripts/data/` and changed the script paths.
- Other options: Keep `docs/svelte-migration/` for the scripts. That keeps a large folder that no document explains.
- Risk: low
- Undo: `git checkout <commit before this branch> -- docs/`
- Status: open

### 2026-11-18 · docs/agents-consolidation · Move font and fixture provenance into docs

- Agent: claude-opus-5-5
- Context: `public/fonts/studio/README.md` and `scripts/fixtures/entities/README.md` recorded where third-party files came from and their licenses.
- Decision: I deleted the two files and put their facts in [stack.md](stack.md).
- Other options: Keep the two files. The human asked for one README only.
- Risk: low
- Undo: Restore the two files from git.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Point the Cursor rule at AGENTS.md

- Agent: claude-opus-5-5
- Context: `.cursor/rules/use-bun-instead-of-node-vite-npm-pnpm.mdc` was a symbolic link to `CLAUDE.md`. That file does not exist.
- Decision: I changed the link to `AGENTS.md`.
- Other options: Delete the link. Then Cursor gets no project rules.
- Risk: low
- Undo: Delete the link.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Remove the feature reference

- Agent: claude-opus-5-5
- Context: The old `AGENTS.md` (115 KB) described each feature with its function names. The human told me to keep only global rules and to remove the feature documents.
- Decision: I kept the design of the system in [architecture.md](architecture.md). I removed the descriptions of single features. The code is now the reference for features.
- Other options: Move the feature text to `docs/features/`. The human rejected feature documents.
- Risk: medium. Some facts that are not clear from the code are now only in git history.
- Undo: `git show <commit before this branch>:AGENTS.md`
- Status: open

### 2026-11-18 · docs/agents-consolidation · Use 900px as the mobile/desktop breakpoint

- Agent: claude-opus-5-5
- Context: The human asked for two breakpoints, mobile and desktop, but gave no width. The Svelte app uses `min-[901px]` 151 times, `max-[720px]` 46 times, `sm:` 49 times and `max-[900px]` 11 times.
- Decision: Mobile is 900px or less. Desktop is 901px or more. The other breakpoints are old code.
- Other options: 720px (the phone home of the vanilla app), or the Tailwind `md` breakpoint (768px). Both are used less.
- Risk: medium. Screens from 721px to 900px change from desktop to mobile when old code moves.
- Undo: Change the two values in `docs/stack.md`.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Squash merge for automerge

- Agent: claude-opus-5-5
- Context: The release procedure enables automerge. The human did not name a merge method.
- Decision: `gh pr merge --auto --squash`. The history of `main` has one commit for each pull request (`… (#160)`).
- Other options: Rebase merge or merge commit. The repository permits both.
- Risk: low
- Undo: Change the command in `docs/workflow.md`.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Release the plugin prompts as 0.24.13

- Agent: claude-opus-5-5
- Context: The human told me to rewrite all Markdown files in STE, including `claude-plugin/commands/*.md` and `SKILL.md`. These files are the prompts that agents in other repositories follow.
- Decision: I kept each command, tool name and rule, and changed only the sentences. I removed the "Gui #NNNN" references. I increased the plugin version to 0.24.13, so that the herdr runner restarts running Claudes with the new text.
- Other options: Keep the version. Then running Claudes keep the old text until the next release.
- Risk: medium. A change of words in a prompt can change agent behavior. Test `/deco-chat:listen` in a test room before the merge.
- Undo: Revert the four files and the version.
- Status: open

### 2026-11-18 · docs/agents-consolidation · Correct the off behavior in the herdr README

- Agent: claude-opus-5-5
- Context: `herdr-plugin/README.md` said that "Ligar Claude" off closes the workspace. Since Nov 2026, off only stops delivery, and the workspace stays open.
- Decision: I wrote the current behavior.
- Other options: Keep the old text. It is wrong.
- Risk: low
- Undo: Revert the paragraph.
- Status: open

### 2026-11-18 · ci/main-red-and-pr-template · Mention the GitHub login of the commit author

- Agent: claude-opus-5-5
- Context: The human asked to mention the commit author, with only a real login. The `workflow_run` payload gives the commit author name and email, but no login.
- Decision: The workflow asks the commits API for `author.login`. If GitHub cannot resolve it, the workflow uses `workflow_run.actor.login`. It mentions only a login that has letters, digits and `-` (no bots).
- Other options: Mention only `workflow_run.actor.login`. For a squash automerge, that is the person who enabled automerge, not always the author.
- Risk: low
- Undo: Change the `login=` lines in `.github/workflows/main-red.yml`.
- Status: open

### 2026-11-18 · ci/main-red-and-pr-template · One open main-red issue, retitled to the newest commit

- Agent: claude-opus-5-5
- Context: The human asked to comment on the open `main-red` issue if one exists. The issue title has a short sha.
- Decision: The workflow comments on the open issue and changes its title to the newest red commit. It also ignores runs from forks with a branch called `main`, and it treats `timed_out` jobs as failed jobs.
- Other options: Keep the first title. Then the title names a commit that is possibly not the cause now.
- Risk: low
- Undo: Remove the `gh issue edit` line.
- Status: open

### 2026-11-18 · ci/main-red-and-pr-template · Write an allowed list of Markdown files

- Agent: claude-opus-5-5
- Context: The human asked to add the template path to the allowed list in `docs/writing.md`. That file had no list.
- Decision: I added rule 6 with all the Markdown files in git now, plus the template. I added `herdr-plugin/README.md` because it is in git.
- Other options: Write only the template path.
- Risk: low
- Undo: Remove rule 6 in `docs/writing.md`.

### 2026-11-18 · chore/remove-migration-tooling · Delete the migration-only tooling

- Agent: claude-opus-5-5
- Context: The task told me to delete the tooling that only the finished Svelte migration used, and to keep all that a live check uses. I selected each file.
- Decision: I deleted the `performance` and `font-forensics` workflows, `scripts/ui-metrics*.ts` (a vanilla against Svelte benchmark), the migration inventory (`migration-inventory.ts`, `inventory-*.ts`, `reconcile-inventory.ts`, `scripts/data/baseline.json`, `scripts/data/inventory.json`), the font experiment (`font-forensics-browser.ts`, `font-css-range-browser.ts`, `scripts/font-forensics/`, `scripts/fixtures/font-forensics/`), their tests and package scripts (`measure:ui`, `capture:inventory`), and three root screenshots. I kept `app-hmr` and `chunk-diagnostics`, because `dev:app` and the chunk plugin in `svelte/vite.config.ts` are live. I kept `capture-studio.ts`, because it makes `studio-tokens.json`, which the browser-ui job reads.
- Other options: Also delete `app-hmr`, `chunk-diagnostics` and `capture-studio.ts`. Live code still uses what they test or make.
- Risk: low. No check in `bun run check` or `ci.yml` used the deleted files.
- Undo: `git revert` the commit of this branch.

### 2026-11-18 · fix/client-boundary-worktree · Declared dependency roots for the client boundary

- Agent: claude-opus-5-5
- Context: `check:client-boundary` failed in a checkout under `.claude/worktrees/`. The fixture project is a temp directory, but it aliases `tailwindcss` from the checkout's `node_modules`, so the private-directory test read the whole checkout path.
- Decision: `createClientBoundaryPolicy` and `clientBoundary` take an optional `dependencyRoots`. For a file under `<dependency root>/node_modules/`, only the part after the dependency root is tested. Other files outside the project still have their full path tested. The fixture declares the checkout as a dependency root.
- Other options: Test only the part after the last `node_modules` segment of any path. That needs no option, but it also accepts files such as `~/.ssh/node_modules/x.js`.
- Risk: low. Production builds do not pass the option. Their behavior does not change.
- Undo: Remove the option and the fixture argument.
- Status: open

### 2026-11-18 · ci/main-red-skip-superseded · Ignore a cancelled CI run when main has a newer commit

- Agent: claude-opus-5-5
- Context: The human asked to open an issue when CI on `main` is cancelled. CI uses a concurrency group, so a newer push cancels a queued run. The first run of `main-red.yml` opened issue #167 for that reason only.
- Decision: If the run is cancelled and `main` has a newer commit, the workflow does nothing. A failed run always opens the issue.
- Other options: Remove `cancelled` from the conditions. Then a cancelled run on the newest commit is not visible.
- Risk: low. The run of the newer commit reports its own result.
- Undo: Remove the `cancelled` block in `.github/workflows/main-red.yml`.

### 2026-11-18 · refactor/agent-rules-source · One source for the agent rules

- Agent: claude-opus-5-5
- Context: The rules for agents in a room were written in `SKILL.md`, `listen.md`, `setup.md`, `public/llms.txt`, the MCP `INSTRUCTIONS`, `how_to_answer`, `brief_how` and the `create_room` `next` text. The copies were different.
- Decision: The source is `shared/agentRules.ts` (19 named Markdown blocks, no imports). `src/agent.ts` and `src/book.ts` import it. `scripts/agent-prompts.ts` writes the static copies between `<!-- agent-rules:<name> -->` markers. `check:agent-prompts` is in `bun run check`. The blocks use "your human". In `listen.md`, one line says that "your human" is me.
- Other options: A data file under `scripts/data/`. The Worker cannot import it without a bundler change. One generated file for the full skill. Each file has text that is only for its reader (CLI setup, MCP-only steps), so only the shared blocks are generated.
- Disagreements that I resolved (I kept the most recent or the most strict text):
  - `llms.txt` told agents to use `save_app` and `post` with `app` + `data` for a room app. These tools were removed. All copies now say `upload_file` `apps/<name>.html`, then `app_open`.
  - `listen.md` said `start_epic`, `open_doc`, then `update_doc`. `start_epic` with `answer: true` opens the document itself. All copies now say `start_epic` with `answer: true`.
  - The app height rule (`containerDimensions`, no scrollbars) and the `doc-history`, `router-feedback`, `live-page` and `choices` rules were not in the MCP instructions. They are there now.
  - `reply_quote` was not in the skill. `how_to_answer` had extra rules (`from_message_id`, no "Resposta:" paragraph, small talk stays in the chat, the existing answer epic in `read_room`). All copies have them now.
  - The skill and `llms.txt` did not have the approval rule of the MCP instructions (tell your human what, who and the results before you act outside deco-chat). All copies have it now.
  - `report_issue` kinds were only in the tool description. The `acks` block names them.
  - The "Gui #NNNN" references in the MCP instructions and `llms.txt` are removed.
- Risk: medium. The words of the MCP instructions changed, and agents follow them. No tool name, argument or JSON shape changed.
- Undo: Revert the commit. The plugin version goes back to 0.24.13.
- Status: open

### 2026-11-18 · feat/guidelines-check · A ratchet baseline for the guidelines check

- Agent: claude-opus-5-5
- Context: The human asked for `scripts/guidelines-check.ts` with a baseline for old violations. The human did not say what a lower count does.
- Decision: The baseline has a count for each rule and file. A higher count fails. A lower count also fails and tells you to run `--update`, so that the baseline goes down with the code.
- Other options: Accept a lower count without a failure. Then a fixed violation can come back without a failure.
- Risk: low. A person who fixes old code must also commit the new baseline.
- Undo: Remove the `decreased` failure in `scripts/guidelines-check.ts`.
- Status: open

### 2026-11-18 · feat/guidelines-check · Scope and exemptions of the guidelines check

- Agent: claude-opus-5-5
- Context: The rules in `docs/stack.md` do not say exactly which text is a color, a breakpoint or a component level.
- Decision:
  - Colors: the check reads only `tw:` classes: a hex value in an arbitrary value (`tw:bg-[#fff]`, `tw:shadow-[…#0000000d]`), or a palette color (`tw:bg-red-500`, `tw:bg-white`). A hex string in TypeScript data (avatar palettes, brand icons in SVG) is not a violation.
  - Breakpoints: container queries (`tw:@min-3xl:`) are not screen breakpoints. The check permits them.
  - `fetch`: the check reads `svelte/features/`, `svelte/lib/` and the root files of `svelte/`. The gallery, the parity stories and `svelte/build/` are development tools.
  - Comment lines are not checked.
  - Atomic level: a component has the lowest level of the stories that import it, because stories also import smaller components as helpers.
- Other options: Read all hex strings, or treat container queries as breakpoints. These options give many false failures.
- Risk: low. A hard-coded color in an inline `style` attribute is not found.
- Undo: Change the regular expressions in `scripts/guidelines-check.ts`.
- Status: open

### 2026-11-18 · feat/room-sidebar-search · The DM search box in the room sidebar

- Agent: claude-opus-5-5
- Context: The human asked to put the search box of the DM sidebar in the room sidebar too. The box was a button inside `DmNav.svelte`.
- Decision: The box is now `svelte/features/app-navigation/SearchField.svelte`. `DmNav.svelte` and the room sidebar (`svelte/Sidebar.svelte`, under the room header) use it. Both open the same search dialog (⌘K), which searches all rooms. The label in a room is "Buscar" / "Search", because the long placeholder is cut in the sidebar and "Find or start a conversation" is about DMs.
- Other options: A search for only this room. The search API searches all rooms, so this needs a server change. Copy the button into `Sidebar.svelte`. Then the two copies can become different.
- Risk: low. The rail on desktop also has a search button, so the room has two ways to open search (the DM sidebar already had two).
- Undo: Remove `SearchField` from `svelte/Sidebar.svelte`.
- Status: open

### 2026-11-18 · feat/settings-page · Cloud agents on the settings page

- Agent: claude-opus-5-5
- Context: The human asked for one settings page (no menu, no dialog) that the account row opens. Sandboxes belong to one room, but the settings page is not in a room.
- Decision: The Cloud agents section has a room picker. It starts on the room you came from (`/settings?room=<id>#cloud`), else the room you opened last. "Cloud agent" in a room's sidebar foot and the phone agents pane are links to that section. The room agent session no longer makes its own sandbox and terminal sessions. I added `CloudSettings.svelte` and `SettingsNav.svelte`, because no existing component shows sandboxes outside a room or lists page sections in the sidebar.
- Other options: Keep sandboxes in the room agents pane and put only the keys on the settings page. That keeps two places for one feature. Make sandboxes account-wide. That changes the server model.
- Risk: medium
- Undo: Revert the commit. The account menu, the account sheet and the sandbox panel in the agents pane come back.
- Status: open

### 2026-11-18 · fix/two-breakpoints · Map the old breakpoints to mobile and desktop

- Agent: claude-opus-5-5
- Context: The human asked to move all old breakpoints (114) to the two breakpoints (mobile ≤900px, desktop ≥901px).
- Decision: `max-[720px]` and `max-sm` became mobile (`max-[900px]`). `sm`, `md` and `min-[640px]` became desktop (`min-[901px]`). `SIDEBAR_MOBILE_QUERY` changed from 767px to 900px. Screens from 641px to 900px now get the mobile layout everywhere, as the room already did.
- Other options: Map `sm` to mobile-first rules one by one. That keeps a tablet layout, which the two-breakpoint rule does not permit.
- Risk: medium. Tablets and narrow windows now see the phone home page and phone dialogs.
- Undo: Revert the commit.
- Status: open

### 2026-11-18 · fix/two-breakpoints · Home cards use an automatic grid

- Agent: claude-opus-5-5
- Context: The home "waiting on you" grid had 4 columns, 3 below 1200px, 2 below 900px and 1 below 720px. The 1200px step is a breakpoint inside the desktop width.
- Decision: Desktop uses `grid-cols-[repeat(auto-fill,minmax(250px,1fr))]`: 4 columns at the 1120px maximum width, fewer when the space is smaller. Mobile uses 1 column.
- Other options: A container query, or 4 fixed columns on all desktop widths (cards too narrow at 901px).
- Risk: low
- Undo: Restore the old grid classes in `svelte/features/home/HomePanel.svelte`.
- Status: open

### 2026-11-18 · fix/two-breakpoints · Repair the duplicate key in the changelog

- Agent: claude-opus-5-5
- Context: `scripts/changelog.json` had two `"en"` keys in the fixes of 2026-11-18. The first held three Portuguese lines. JSON parsers keep only the last key, so the public changelog did not show those Portuguese fixes.
- Decision: I moved the three Portuguese lines to `pt` and the English line to `en`.
- Other options: Leave it. Then the Portuguese changelog stays incomplete.
- Risk: low
- Undo: Revert the change to `scripts/changelog.json`.
- Status: open

### 2026-11-18 · fix/two-breakpoints · The md token is 901px, not 900px

- Agent: claude-opus-5-5
- Context: The human asked to make the built-in `md` token the breakpoint ("md become 900"), instead of pixel values in classes. Tailwind's `md:` means width ≥ md, and `max-md:` means width < md.
- Decision: `--breakpoint-md: 901px`, and all other breakpoint tokens removed (`--breakpoint-*: initial`). Thus `max-md:` is 900px or less (mobile) and `md:` is 901px or more (desktop): the same split as before. TypeScript uses `MOBILE_QUERY` (`(max-width: 900px)`) from `svelte/lib/breakpoints.ts`.
- Other options: `--breakpoint-md: 900px`. Then a 900px screen changes from mobile to desktop.
- Risk: low
- Undo: Change `--breakpoint-md` in `svelte/styles/tailwind.css` and `MOBILE_QUERY` together.
- Status: open

### 2026-11-18 · refactor/drop-tw-prefix · Remove the `tw:` prefix and the class namespace check

- Agent: claude-opus-5-5
- Context: The human asked to use Tailwind classes without the `tw:` prefix. The prefix kept Tailwind away from the vanilla CSS while both ran on one page. Now `ui.css` loads only on Svelte pages, and the vanilla Inbox bundle has no Tailwind classes.
- Decision: I removed `prefix(tw)` from `svelte/styles/tailwind.css` and from `tailwind-merge`, and I removed `tw:` from all classes. The style policy check "First-party class outside the Tailwind namespace" has no meaning without a prefix, so I removed it. I also removed the `style-check.ts` rule against unprefixed `.grid`/`.flex`/`.hidden` rules: `ui.css` loads only on pages whose `<body>` is `data-vb-native`. The checks for `<style>`, CSS files, inline styles and runtime class concatenation stay. The preflight stays scoped to `[data-vb-native]`.
- Other options: Validate each class with the Tailwind compiler. That adds an async compiler to a sync check for a small gain.
- Risk: low. Tailwind now also makes rules for plain words in the source that are utility names (`table`, `static`, `shadow`), about 25 unused rules. No element uses those words as a non-Tailwind class.
- Undo: Revert the commit.

### 2026-11-18 · feat/cf-migration · Do not copy the DocRoom and Person Durable Objects

- Agent: claude-opus-5-5
- Context: The account copy must keep all room data. `DocRoom` keeps the Yjs state of each document. `Person` keeps a cache of `/api/me`.
- Decision: The script copies only the `Book` SQLite. A new `DocRoom` loads its text from the `Book` document when it opens. A new `Person` fills its cache on the next request.
- Other options: Export the Yjs state of each `DocRoom` too.
- Risk: low. The Yjs edit history and an edit that the `Book` did not get in the last 1.5 s before the freeze are lost.
- Undo: Add `DocRoom` export and import methods to `src/migrate.ts`.
- Status: open

### 2026-11-18 · feat/cf-migration · Put the migration runbook in the project room

- Agent: claude-opus-5-5
- Context: The runbook is a plan. `docs/writing.md` says that plans go in the project room or in the pull request.
- Decision: I put the runbook in the doc of epic a256f2ae. `docs/architecture.md` tells only how the copy works.
- Other options: Write `docs/cloudflare-migration.md`.
- Risk: low
- Undo: Copy the epic doc section into `docs/`.
- Status: open

### 2026-11-18 · feat/cf-migration · Copy all data again on each run

- Agent: claude-opus-5-5
- Context: The human said that the move has no maintenance mode. The old Worker keeps writes until the switch.
- Decision: Each run of `scripts/migrate.ts` copies D1, the rooms and KV from the start. `--resume` continues only a run that stopped. R2 skips keys with the same size and etag on the target.
- Other options: Skip the rooms and tables that a previous run copied.
- Risk: medium. Data that people write between the last run and the switch stays only on the old Worker.
- Undo: Make `--resume` the default in `scripts/migrate.ts`.
- Status: open

### 2026-11-18 · chore/remove-migration · The migration code leaves after one copy

- Agent: claude-opus-5-5
- Context: The first copy from chat.decocms.com to chat.decocms.com passed. The human said that chat.decocms.com retires, so no final copy runs before a switch.
- Decision: I removed `src/migrate.ts`, the `Book` migrate methods, the `/migrate/*` route, `MIGRATE_TOKEN` in `Env` and `scripts/migrate.ts`. The `migration-dump/` line stays in `.gitignore` while local dumps exist. Data written on chat.decocms.com after the copy stays there.
- Other options: Keep the code until a final copy at the switch.
- Risk: medium
- Undo: Revert this commit.

### 2026-11-18 · feat/single-worker · Links to the removed public pages go to llms.txt

- Agent: claude-opus-5-5
- Context: The human removed all public pages except `llms.txt`. The invite email, the setup card and the README linked to `/connect`, `/docs`, `/how-it-works`, `/herdr` and `/mcp-identity`.
- Decision: The setup links go to `/llms.txt`. The links about herdr and MCP identity go to the GitHub repository (`herdr-plugin/` and the Security model in `README.md`). The old page paths are not kept: the app moves to a new domain, so no link points to them (the human decided this).
- Other options: Redirect each old path to `/` or `/llms.txt`. Keep a short `/connect` page.
- Risk: low
- Undo: Revert the link changes in `src/rooms.ts`, `svelte/features/agents/SetupInstructions.svelte`, `README.md` and `public/llms.txt`.
- Status: open

### 2026-11-18 · feat/single-worker · The Svelte shell file is app.html

- Agent: claude-opus-5-5
- Context: The app moved from `/app` to `/`. With vanilla gone, the Svelte shell is the only shell. The human said that no link points to the old paths, because the domain changes too.
- Decision: `public/app-svelte.html` is now `public/app.html`. `/app` has no route. The PWA `id` and `start_url` are `/`.
- Other options: Keep the file name `app-svelte.html`. Redirect `/app` to `/`.
- Risk: low
- Undo: Rename the file back and revert `public/manifest.webmanifest`.
- Status: open

### 2026-11-18 · feat/single-worker · The vanilla-only HTML fallbacks are removed

- Agent: claude-opus-5-5
- Context: The human removed the vanilla app. Some routes had a vanilla answer: the access page, the file page, the consent page and the JSON or HTML errors of MCP sign-in.
- Decision: Each route now gives only the Svelte page. A file link with a bad id gets the JSON error. The vendor scripts of vanilla (marked, DOMPurify) and `public/_headers` are removed. The Book still writes the `ws_bytes` app column as `s`.
- Other options: Keep the server HTML pages as a fallback when the Svelte assets are missing (now a 503 text).
- Risk: medium
- Undo: Revert the commit.
- Status: open

### 2026-11-18 · fix/chat-previews · Worker Previews get their own storage, email and secret

- Agent: claude-opus-5-5
- Context: The human asked for working branch previews of `chat` and for `wrangler.jsonc` to be the `chat` configuration (the deco-chat configuration is removed). Worker Previews inherit no bindings, so a preview build without a `previews` block fails or gives error 1101.
- Decision: The `previews` block binds new resources in the deco account: D1 `chat-preview`, KV `chat-preview-oauth`, R2 `chat-preview-files`. Each Preview gets its own Durable Object storage. The Preview base config has its own random `SESSION_SECRET`. Previews also get `EMAIL`, because sign-in is by emailed code. Preview builds are on in Workers Builds.
- Other options: Bind Previews to the production D1, KV and R2 (real data in public preview URLs). Give Previews no `EMAIL` (nobody can sign in).
- Risk: medium
- Undo: Remove the `previews` block, turn off preview builds and delete the three `chat-preview*` resources.
- Status: open

### 2026-11-18 · feat/deco-brand-icon · The PNG app icons are full-bleed

- Agent: claude-opus-5-5
- Context: The human asked for the deco favicon and brand icon from `~/code/studio`. The deco `favicon.svg` has rounded corners. iOS and Android put their own mask on an app icon.
- Decision: `public/favicon.svg` is the deco favicon, unchanged. `apple-touch-icon.png`, `icon-192.png` and `icon-512.png` have no rounded corners: `og/icon.html` fills the corners with the deco lime (`#d0ec1a`). The in-app brand icon stays `/favicon.svg`.
- Other options: Keep the rounded corners in the PNGs (the system shows white corners). Add a separate `deco-mark.svg` without the background for the app.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-18 · feat/ws-json-rpc · JSON-RPC on the room and person sockets

- Agent: claude-opus-5-5
- Context: The human asked for typed WebSocket messages in the JSON-RPC protocol, with no RPC library, for the Svelte app only.
- Decision: Only the wire edges changed (`shared/jsonRpc.ts`, `parseRoomCall`, `parseRoomEvent`, `Book.sendTo`, `Book.webSocketMessage`, `svelte/transport.ts`). The code keeps the typed tagged messages. A successful response has `result: null`. The data still comes in the events, as before. A refused command is error code -32000 with the reason. I removed the shim that accepted decision ids as strings from old tabs.
- Other options: Results that carry the data (for example `doc.get` returns the text). That is a larger change to each feature. It can come later, one method at a time.
- Risk: medium. A tab that still runs the old app cannot read the room socket until it reloads.
- Undo: Revert the commit.
- Status: open

### 2026-11-18 · feat/ws-json-rpc · The CLI hub moves to JSON-RPC, old CLIs keep tagged JSON

- Agent: claude-opus-5-5
- Context: The `deco-chat listen` hub of the installed CLI holds a socket to the `Person` object (through `/mcp`) and reads `m.t`. The human said to move the CLI to the new format and keep the legacy one.
- Decision: CLI 1.6.21 connects to `/mcp?wire=jsonrpc`. It reads JSON-RPC notifications, and also the tagged JSON of an older server. The `Person` object tags each socket when it accepts it (`socketWire`): `/ws-me` and `?wire=jsonrpc` get JSON-RPC, plain `/mcp` gets the tagged JSON. I selected a query parameter, not a new path or a WebSocket subprotocol: the OAuth provider already routes `/mcp`, and a subprotocol needs the server to echo it.
- Other options: A new path such as `/mcp/ws`. The `Sec-WebSocket-Protocol` header.
- Risk: low
- Undo: Revert the CLI change and `socketWire`.

### 2026-11-18 · feat/studio-login · Sign-in is with deco Studio only

- Agent: claude-opus-5-5
- Context: The humans (the CTO and the owner) decided that chat signs people in with their deco Studio account, and that Google, GitHub and the emailed code go away. Studio is an OAuth 2.1 server with dynamic client registration (`/api/auth/mcp/*`).
- Decision: `/auth/studio/start` and `/auth/studio/callback` use OAuth 2.1 with PKCE as a public client, so chat keeps no client secret. Each origin registers itself at Studio the first time and keeps the client id in `OAUTH_KV`, so production, branch previews and local dev work with no configuration. The callback accepts only `email_verified: true`, because an unverified Studio email must not take an account here. The Studio picture is not copied: the old avatar code accepted only Google and GitHub hosts and is removed.
- Other options: One client id in `wrangler.jsonc` (previews could not sign in). Read the Studio session cookie (it belongs to `studio.decocms.com` only). Keep the emailed code as a fallback.
- Risk: medium
- Undo: Revert this commit and set the Google and GitHub secrets again.
- Status: open

### 2026-11-18 · ci/cancel-superseded-main · A newer push to main cancels the running CI

- Agent: claude-opus-5-5
- Context: The human asked that a new commit on `main` cancels the other runs and that only the latest commit runs. Before, a newer push replaced only a queued run. A running run (browser jobs, about 15 minutes) always finished.
- Decision: `cancel-in-progress: true` for every branch in `ci.yml`. `main-red.yml` already ignores a cancelled run when `main` moved on.
- Other options: Cancel only queued runs (the old behavior).
- Risk: low. When merges come faster than one CI run, no commit gets its browser jobs until the merges stop.
- Undo: Set `cancel-in-progress` back to `${{ github.event_name == 'pull_request' }}`.
- Status: open

### 2026-11-18 · feat/rename-deco-chat · A room is a "sala" or "room", not a "deco.chat"

- Agent: claude-opus-5-5
- Context: The human asked to rename deco-chat to deco.chat in the app. The UI used "deco-chat" for the product and also as the noun for one room ("Seus deco-chats", "Novo deco-chat").
- Decision: The product name is "deco.chat". The noun for one room is "sala" (PT) or "room" (EN): "Suas salas", "Nova sala". The default room title is "Nova sala". A room titled "Novo deco-chat" still gets an automatic title.
- Other options: "Seus deco.chats". "Seus chats".
- Risk: low
- Undo: Revert the commit.

### 2026-11-18 · fix/studio-verified · The Studio identity comes from the id_token

- Agent: claude-opus-5-5
- Context: Sign-in with deco failed for everyone. Studio (Better Auth `mcp()` plugin) lists `/api/auth/mcp/userinfo` in its metadata, but that path answers 404. Studio signs its `id_token` with a throwaway HS256 key, so no one can check the signature.
- Decision: The callback reads `email`, `email_verified` and `name` from the `id_token` that the token endpoint returns. It checks that `aud` is our client id and that `email_verified` is true. It does not check the signature: the token comes directly from Studio's token endpoint over TLS for a PKCE-bound code (OIDC Core 3.1.3.7 permits this). The step that fails goes to the Worker log.
- Other options: Add a userinfo endpoint or a real signing key to Studio first (a change in another repo). Call Studio's session API with the access token (it returns no email).
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-18 · feat/domain-chat · The CLI and the plugin talk to chat.decocms.com

- Agent: claude-opus-5-5
- Context: The app moved to chat.decocms.com. The CLI, the Claude plugin, the herdr plugin, the install scripts and the docs still used chat.decocms.com. The human decided to keep the names (npm package `chat.decocms.com`, command `deco-chat`, plugin `deco-chat`) and change only the domain.
- Decision: Every URL that a client or a person follows is now https://chat.decocms.com. The npm package name stays `chat.decocms.com` in install commands. A login that the CLI saved for chat.decocms.com stops with a message in English and Portuguese that asks for `deco-chat login`, because a login token works only on the host that made it. `deco-chat update` downloads from the new host. The CLI and the plugin hooks find a room from a `chat.decocms.com/b/<id>` link and also from an old `chat.decocms.com/b/<id>` link. CLI 1.7.0, plugin 0.25.0.
- Other options: Let old logins continue on chat.decocms.com until it is shut down (people would work on the old copy without notice). Rename the package and the plugin now.
- Risk: medium. Each person must run `deco-chat login` once.
- Undo: Revert the commit and publish the previous CLI version.
- Status: open

### 2026-11-18 · feat/studio-avatar · Studio userinfo first, and the Studio picture as avatar

- Agent: claude-opus-5-5
- Context: Studio now has `GET /api/auth/mcp/userinfo` (decocms/studio#8567). Until it is deployed, that path answers 404. The removed avatar code copied the Google or GitHub picture at sign-in.
- Decision: The callback asks userinfo with the access token. If userinfo answers, its identity is used (the email must be verified). On 404 the callback uses the id_token claims, as before. The picture (`picture` from userinfo, `profile` from the id_token) becomes the avatar when the person has not uploaded one, with source `studio`. The Worker fetches only Google and GitHub picture hosts.
- Other options: Wait for the Studio deploy and then use userinfo only. Fetch a picture from any https host.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-18 · feat/digest-cron · Turn on the catch-up e-mail

- Agent: claude-opus-5-5
- Context: The 8h/18h digest cron was off until Email Sending worked on chat.decocms.com. It works now.
- Decision: Set `triggers.crons` to `0 11,21 * * *` (8h and 18h São Paulo). Previews get no cron.
- Other options: Keep it off.
- Risk: medium (it e-mails real people; only those with something new who did not turn mention e-mails off)
- Undo: Set `triggers.crons` to `[]` and deploy.

### 2026-11-18 · feat/login-straight-to-studio · /login goes directly to Studio, and a sign-out stays on the login page

- Agent: claude-opus-5-5
- Context: The human asked that `/login` go directly to the Studio OAuth, because it has only one button, and that the page show only after an error, to stop a loop. After a sign-out, `/login` (and `/`) would go to Studio again, and a Studio that is still signed in would sign the same person in again at once.
- Decision: `/login` without `error` or `out` redirects to `/auth/studio/start` (with `next`). Each sign-out goes to `/login?out=1`: the sign-out of this browser (it went to `/`), the sign-out of all browsers, and the "Not you?" form of the consent page.
- Other options: Go to `/` after a sign-out of this browser (that signs the person in again). Sign out of Studio too (deco.chat does not call Studio for the person).
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-18 · fix/herdr-app-switch-now · Off closes the Claude even when it works

- Agent: claude-opus-5-5
- Context: The human asked that "Ligar Claude" off stop or close the Claude of the room on the desktop at once. This replaces the earlier behavior (off only stops delivery, and the workspace stays open).
- Decision: Off closes the workspace (terminal mode) or the space (`--app`) at once, also when its Claude works. If the workspace or space has other terminals, the runner ends only the Claude of the room and keeps the rest. The runner keeps the session, and on again opens it with `--resume`.
- Other options: Wait until the Claude is free, then close it. That is slower, and the human asked for "immediately".
- Risk: medium. Work in progress stops. The conversation is kept.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/composer-focus-on-enter · The composer takes the focus when you enter a room or a DM

- Agent: claude-opus-5-5
- Context: The human asked that the composer have the focus when a person enters a room or a DM.
- Decision: The composer focuses its field when you enter a room, a DM or a thread (not when it mounts again in the same thread, for example after the Inbox closes: then the focus goes back to the Inbox button). It does not focus on a touch screen (`pointer: coarse`) or in the phone layout (`MOBILE_QUERY`), because the keyboard then covers the messages and the phone layout hides its tab bar while the composer has the focus. It does not take the focus from another field or from an open dialog.
- Other options: Focus on touch screens too. Focus only on a room change, not on a thread change.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/room-topbar-breadcrumb · Two new components for the top bar

- Agent: claude-opus-5-5
- Context: The human selected a breadcrumb in the desktop top bar (room › epic, board or inbox), the search at the top of the sidebar, and the epic actions as buttons in the bar (no "⋯"). `ThreadHeader` was the title of both the desktop bar and the phone sheet, so one component had two layouts.
- Decision: `RoomBreadcrumb` (room-shell) is the desktop bar. It uses the studio `Breadcrumb` atoms. The room crumb opens the main thread (`toMain` in `RoomScene`), also from the board, the inbox or a thread that is gone. `EpicActions` (room-sidebar) holds rename, archive, delete and their dialogs once, as a `menu` (phone sheet, in `ThreadHeader`) or as a `bar` (desktop: ✎, a labelled Archive that folds to its icon when the breadcrumb, a container, is narrower than `@xl`, and 🗑). `SearchField` is the 52px header row of each sidebar: room, DM and home, with the `⌘K`/`Ctrl+K` hint (`searchShortcut`, shared with the search dialog). There is no `track()` in the Svelte app yet, so these controls send no event.
- Other options: Keep the bar in `ThreadHeader` with more flags (one component with two layouts and more branches). Copy the action logic into the bar (two copies of the dialog safety checks).
- Risk: low
- Undo: Revert this commit.
- Status: partly replaced by "The sidebar names the room, the bar names the view" (feat/room-topbar-take2). `EpicActions` stays.

### 2026-11-19 · feat/room-topbar-breadcrumb · Rename the room from the top bar

- Agent: claude-opus-5-5
- Context: The sidebar header had the room name and its ✎. The human asked to remove that header, so on desktop the ✎ needed a new place.
- Decision: On the main thread, a ✎ follows the room crumb in the top bar. A DM has no ✎. The phone keeps the ✎ on the room's row in the sheet.
- Other options: Rename from a click on the crumb (a click on a crumb usually navigates). Rename only from the room settings.
- Risk: low
- Undo: Revert this commit.
- Status: replaced by "The sidebar names the room, the bar names the view" (feat/room-topbar-take2)

### 2026-11-19 · feat/room-topbar-take2 · The sidebar names the room, the bar names the view

- Agent: claude-opus-5-5
- Context: After #216 the human asked for the opposite: no search box in the sidebars, the room's name back at the top of the room sidebar, Home at the top of the DM and home sidebar, and the epic's buttons grouped before the pane tabs with a vertical line. The human accepted the recommended answers in the take 2 mockup.
- Decision: `SidebarHeader` (lib/components) is the 52px top row of each sidebar: the room's name (a click opens the main thread, ✎ on hover) or Home. Search stays on the rail and ⌘K. `RoomBarTitle` replaces `RoomBreadcrumb`: the bar names only the view ("Sala principal" in grey, the epic, the suggestion, "Quadro de tarefas", "Caixa de entrada"; a DM: the person), so the room's name is not shown twice. `EpicActions` `bar` puts ✎, Archive and 🗑 together, then a vertical `Separator`, before the tabs.
- Other options: Keep room › epic in the bar (the name shows twice). Show the room's name in the bar on the main thread (the repeat that #m3351 asked to remove). Icon-only Archive.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · chore/pencil-and-home · The DM sidebar is built like a room's

- Agent: claude-opus-5-5
- Context: The human picked option A in the DM sidebar mockup: "Mensagens diretas" names the sidebar, Home and "Você" sit where a room has its Main thread and Inbox. The mockup's two other questions (row size, requests) had no answer.
- Decision: The header is `SidebarHeader` with "Mensagens diretas" and the `+` (new message) at its end. Home and DM rows in the sidebar variant are small, like a room's rows: a 16px icon for Home, an `xs` avatar for a DM, and no status line. The phone's room list (`list` variant) keeps the big rows. "Pedidos" stays a section with its buttons. A "Conversas" section title shows only when there is a conversation.
- Other options: Keep the big 36px rows with the last message under the name. Make "Pedidos" one row with a count that opens its own view.
- Risk: low
- Undo: Revert this commit.

### 2026-11-19 · perf/immutable-chunks · Browser chunks are cached for one year

- Agent: claude-opus-5-5
- Context: The human asked to make navigation faster. Production served each `/svelte-preview/*` file with `max-age=0, must-revalidate`, so each page load sent about 80 revalidation requests (304).
- Decision: `public/_headers` gives `/svelte-preview/*` `Cache-Control: public, max-age=31536000, immutable`. Each file there has a content hash in its name, or (`app.js`, `ui.css`) a `?v=` content hash in each reference. `app.html` keeps revalidation, so a deploy still reaches people.
- Other options: Cache the chunks in the service worker (it has no fetch handler on purpose). Rename `app.js` and `ui.css` with a hash.
- Risk: low. A request for `app.js` without `?v=` stays cached; no code makes one.
- Undo: Delete `public/_headers`.

### 2026-11-19 · perf/lazy-message-toolbar · The message hover toolbar mounts on demand

- Agent: claude-opus-5-5
- Context: The human asked to make navigation faster. A profile showed that the hover toolbar of each message (8 quick reactions, reply, copy, link, each with a tooltip) was about 200 of the 300 ms to show a room with 60 messages.
- Decision: `svelte/Message.svelte` mounts `MessageActions` (floating) on the first `pointerenter` or `focusin` in the message. Until then, one visually hidden button ("Ações desta mensagem" / "Actions for this message") keeps the toolbar in the tab order. When it gets focus or a click (a screen reader in browse mode), the toolbar mounts and focus moves to its first button, or to its last button after Shift+Tab. The button is hidden on coarse pointers, like the toolbar. A swipe copy calls the mounted toolbar at once, inside the gesture (iOS allows the clipboard only there).
- Other options: Remove the tooltips from the toolbar buttons. Virtualize the message list. Keep one shared toolbar for the whole list.
- Risk: low. A screen reader user hears one "Actions for this message" button per message instead of the toolbar buttons until they activate it.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · fix/metrics-chat-worker · Drop the zone-wide daily totals in metrics

- Agent: claude-opus-5-5
- Context: The product report read the daily totals of the whole zone (`httpRequests1dGroups`). The zone is now `decocms.com`, which also holds the other deco sites, and that dataset cannot filter by host.
- Decision: I removed the zone-wide block (requests, unique visitors, cache, threats). The report keeps the Worker numbers and the per-kind and per-route lines, now filtered to our own host.
- Other options: Keep the block with a "all of decocms.com" label (numbers of other sites, not ours). Rebuild it from `httpRequestsAdaptiveGroups` per day (more queries, and the adaptive dataset has no unique visitors).
- Risk: low
- Undo: Restore `ZONE_Q` and its block in `productReport` (`src/reports.ts`).
- Status: open

### 2026-11-19 · fix/sidebar-one-scroll · The sidebar scrolls as one, with Show more

- Agent: claude-opus-5-5
- Context: The human asked for one scroll for the whole sidebar, the epics cut at what fits with "Show more", and roomy people and agent rows.
- Decision: No section scrolls inside (`sidebarSection.ts` is gone). EpicTree, PinnedItems, PeoplePanel and DmNav are `shrink-0` again inside the sidebar's single scroll; the foot stays sticky.
- Other options: Keep the per-section scroll for the DM sidebar only.
- Risk: low
- Undo: Revert this commit.

### 2026-11-19 · fix/snappier-room-switch · Shorter room-switch transition

- Agent: claude-opus-5-5
- Context: The human asked to make the room switch feel more snappy. The view transition froze the screen for up to 300 ms while it waited for the next room's state, then animated for about 260 ms.
- Decision: The wait is at most 120 ms. The old conversation fades out in 90 ms; the new one rises in 150 ms after 30 ms. The browser's crossfade of the rest of the page is 150 ms, not 250 ms (set from `browser.ts` with `updateTiming`, so no new CSS). I kept the custom router and did not add a routing library.
- Other options: No wait (the new room can show empty, then fill). SvelteKit `onNavigate` (a rewrite of the app shell). A Svelte SPA router (it does not remove the room-specific route code).
- Risk: low. A slow room can animate in before its messages arrive.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · chore/drop-native-naming · New names for the "native" code

- Agent: claude-opus-5-5
- Context: The human asked that no name tell that a second UI once existed. "Native" meant the Svelte port. Most names only lose the word. Some new names would collide with a name that is already in use.
- Decision: `NativeComposer` is now `ComposerForm` (`Composer` is its wrapper). `src/native-page.ts` is now `src/auth-page.ts`, and `shared/nativeAuth.ts` is now `shared/authPage.ts`. The colliding attributes are now `data-room-bar`, `data-room-sidebar-panel`, `data-setup-instructions`, `data-suggestion-preview` and `data-origin-id`. The app bridge is now `RoomAppBridge`. The `check:styles:native` subset is removed, because `check:styles` audits all of `web/`; its two policy tests now run in `check:styles`. "Native" stays where it means the browser, the OS (Web Push) or the product's chat cards.
- Other options: Other names. Keep the subset style check under a new name.
- Risk: low. Open branches that use the old names need a rebase.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · chore/vite-app-build · Wrangler builds the app; the shells are web/index.html and web/auth.html

- Agent: claude-opus-5-5
- Context: The human asked to stop committing the built app and to let Workers Builds build it, with the assets in `assets.directory`.
- Decision: Vite builds `web/index.html` and `web/auth.html` into `dist/` with hashed file names; `wrangler.jsonc` serves `dist/` and runs `bun run build:ui` in `build.command`, so `wrangler deploy` in Workers Builds builds first and the dashboard settings stay as they are. The auth pages have their own shell, and `src/auth-page.ts` adds the page metadata with HTMLRewriter (no more regex parsing of the app shell). `/app` is now a Worker route that serves the bare shell, as the static `app.html` did. `uiVersion.ts` and `check:bundle`'s drift check are gone; `check:bundle` now only builds. `public/cli.mjs` stays committed (it is the published CLI, not the app).
- Other options: Change the Workers Builds build command in the dashboard. Keep one shell and rewrite it for the auth pages. Remove `/app` and change the tests and links.
- Risk: medium. If Workers Builds does not run `build.command`, the deploy fails (the running version stays).
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · chore/final-vanilla-sweep · One socket byte count per event kind

- Agent: claude-opus-5-5
- Context: `Book.sendTo` counted socket bytes per UI (`c`). Only one UI is left, so `c` was always "s", and the product report printed "(svelte)" on each line.
- Decision: Count sends per event kind only. New `ws_bytes` events have no `c` dimension, and the report groups by kind. The Durable Object table keeps its `c` column (existing rooms have it), always "". No data is deleted.
- Other options: Keep `c` as "s". Drop the column with a migration in each room.
- Risk: low. For the hours around the deploy, old events with `c` and new ones without it sum into the same line.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · chore/drop-app-route · Browser tests open a separate gallery build

- Agent: claude-opus-5-5
- Context: The human removed `/app` and the `?gallery=1` branch of `web/main.ts`, so the gallery is not in `dist/`. The room layout and design-system browser tests opened the gallery at `/app?gallery=1`.
- Decision: `bun run build:gallery` (`vite build --mode gallery`) builds only `web/dev/gallery.html` into `dist-gallery/` (not in git, not deployed). `scripts/browser-static-gallery.ts` serves that build on a free loopback port. `room-layout-browser.ts` and the gallery part of `design-system-browser.ts` open `/dev/gallery.html` there. The Inbox part still uses the Worker. The CI `browser-ui` job runs `build:gallery` and gives `TEST_GALLERY_ROOT`.
- Other options: Start the Vite dev server in the tests and open `/dev/gallery.html` (source, not built assets). Keep the gallery in the production bundle behind a query parameter.
- Risk: low. The gallery build uses the same Vite configuration and components as `dist/`, but it is a different bundle, so a bundle-only defect in `dist/` is not seen by these tests.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · one-html-shell · One HTML shell for the app and the auth pages

- Agent: claude-opus-5-5
- Context: The human approved one shell. Vite built two: `web/index.html` (the app) and `web/auth.html` (sign-in, consent, access, file-access and connection pages).
- Decision: `web/auth.html` is gone. `authPage()` reads `/` (the built `web/index.html`) and adds `robots: noindex` with the page meta tags. Auth pages do not get `vb-v`. The `<noscript>` text is now in `web/index.html`. The auth layout (`AuthFrame.svelte`) owns its background: it already has `min-h-dvh bg-background`, so the `md:bg-sidebar` of the app body does not show on desktop. No change to it was necessary. Auth pages now get the theme script of the shell before the first paint. A dark theme gives a dark sign-in page (`mount.ts` already did this after mount). The `antialiased` class of the app body makes the text of the auth pages a little thinner on macOS. That is the only visible difference in the screenshots.
- Other options: Keep two shells. Remove `md:bg-sidebar` from the shell body and put it in the app layout. Remove `antialiased` for auth pages.
- Risk: low. Before the script loads, a desktop auth page shows the sidebar colour for a moment (the app shell does the same). `/auth` is no longer a static asset; the Worker answers it (404 or 401).
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · settings-sidebar-like-dms · Settings rows use the Home row icon

- Agent: claude-opus-5-5
- Context: The human asked that the `/settings` sidebar look like the `/` sidebar: "Configurações" / "Settings" in the header, no `+`, the Home row, then the settings sections. A DM row shows a small avatar. A settings section has no avatar.
- Decision: `SettingsNav.svelte` now uses the same pieces as `DmNav.svelte`: `SidebarHeader` with the same `h2`, the same `ul` and `HomeRow`, and `RoomRow` (sidebar variant) for each section. Each section row shows its icon at 16px in `text-muted-foreground`, the same as the Home row icon. The old 36px tile and the small "Settings" label above the sections are gone. I did not add a component.
- Other options: Put the section icon in a tile of the size of the DM avatar. Keep the 36px tile.
- Risk: low. Only the `/settings` sidebar on desktop changes. Phones do not show this sidebar.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · edit-room-dialog-icon · The room pencil opens "Edit room" with the icon field of Settings

- Agent: claude-opus-5-5
- Context: The human asked that the pencil next to the room name open a dialog for the name and a new image, and that it reuse the existing room icon upload.
- Decision: The rename dialog is now "Editar sala" / "Edit room". An `iconField` snippet in `AppNavigationDialogs.svelte` shows the icon (`RoomMark`, `lg`), "Trocar ícone" and "Tirar ícone". It uses `roomIconPng` and `rooms.icon`. The Settings dialog uses the same snippet, so its plain file input is replaced by the preview and the buttons. `RoomMark` takes an optional `size`. The pencil label is now "Editar sala". I did not add a component.
- Other options: Add the icon only to the rename dialog and keep the Settings file input. Make a separate `RoomIconField` component.
- Risk: low. The Settings dialog looks different. The upload and the API are the same.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/device-notification-switches · New DeviceAlerts component for two switches

- Agent: claude-opus-5-5
- Context: The human asked for two switch rows (Notifications, Sound) under "This device" on `/settings`, in place of the bell and the dialog. No existing component draws a settings row with a description and an inline error.
- Decision: I added `web/features/notifications/DeviceAlerts.svelte`. It uses `Switch`, `Button` and `Spinner` from `web/lib/studio/`. `AccountPanel` gives it its row and hint classes through the `notifications` snippet. The enable steps and the migration are pure functions in `web/features/notifications/device.ts`, so tests can run them.
- Other options: Write the rows directly in `AccountPanel.svelte`. That puts push logic into the account panel.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/device-notification-switches · The test push goes only to this device

- Agent: claude-opus-5-5
- Context: Turning Notifications on sends a test notification. `/api/push/test` sent it to every device of the person.
- Decision: `/api/push/test` accepts an optional `endpoint`. The app sends the endpoint of this device, so other devices do not get the test. The server reads the first name from `users.name`. If there is no name, the text has no name. The server tracks `push_test`. The Sound switch is local only and sends no event.
- Other options: Keep the push to all devices. Show a local notification from the service worker without a push. That does not test the push path.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/device-notification-switches · Notifications switch stays on after a failure

- Agent: claude-opus-5-5
- Context: The turn-on steps can fail after the permission: subscription, server or test push. The human asked for an inline error and "Try again".
- Decision: After the browser grants the permission, the switch stays on. The row shows the error and "Try again", which runs the same steps again. If the person closes or blocks the prompt, the switch goes back to off. If the push service accepts 0 test notifications, it counts as a failure. On iPhone Safari without the app installed, the device section also shows `InstallCard`, and the row has the install steps.
- Other options: Turn the switch off after each failure. Then "Try again" is the same as the switch.
- Risk: low
- Undo: Revert this commit.

### 2026-11-19 · feat/dm-presence · DM presence: contacts, refresh and reply

- Agent: claude-opus-5-5
- Context: The human approved Person-to-Person presence for the DM list, with a grace period. The contact source, the staleness rule and the shared dot were open.
- Decision: The contacts are the people of the DMs that have a message (one D1 read in `dmContacts`, only on a transition), the same people whose DM list shows you. While online, the alarm sends `online` again every 30 minutes; a stored `online` older than 75 minutes is offline. When a `Person` hears from a contact that it did not know, it answers one time with its own state (`reply`), so a new DM gets both dots. I made `web/lib/components/PresenceDot.svelte` from the dot of `PeoplePanel`, and both lists use it.
- Other options: Read the contacts from the cached `/api/me` in the `Person` (it is often missing or stale). Give a contact's state no expiry (a lost "offline" stays forever). No refresh (a missed message stays until the next change). Copy the dot classes into `RoomAvatar` (two copies of one visual).
- Risk: low
- Undo: Revert the commit. The `Person` storage keys `announced`, `email` and `p:*` then stay unused.
- Status: open

### 2026-11-19 · image-picker · One picker for a person's photo and a room's icon

- Agent: claude-opus-5-5
- Context: The human chose direction B of the picker brainstorm: a badge on the picture that is always visible, a click opens the file picker, and an image dropped on the picture is taken. The human asked for one component for the photo and the room icon.
- Decision: New molecule `web/lib/components/ImagePicker.svelte`. No existing component wraps a picture as a button with drop. The caller draws the picture, converts the file (`avatarImage` or `roomIconPng`) and saves it. It replaces the "Change photo" button in Account, the photo button in onboarding, and the icon button in Edit room and room settings. The badge uses the `camera-01` icon (added by the icon sprite change). A file over the picture shows a dashed outline and an upload icon. Busy shows a spinner. Account passes only `disabled`, because its profile phase is the same for a name change and a photo change.
- Other options: A hover overlay (direction A). A dropzone row (direction C). A pencil badge.
- Risk: low. The upload calls and the image conversion are the same. Remove icon stays a separate text button.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/icon-sprite · The icon sprite is a Vite asset

- Agent: claude-opus-5-5
- Context: The human asked for one static, cacheable SVG sprite for all icons. The human did not say where it lives or how the Worker serves it.
- Decision: The sprite is `web/lib/studio/icons.svg`. `Icon.svelte` imports it with `?no-inline`, so Vite writes `dist/assets/icons-<hash>.svg`. `public/_headers` already gives `/assets/*` one year `immutable`. A new icon makes a new hash. The service worker has no cache, so the sprite has the same offline behavior as the app shell.
- Other options: Put the sprite in `public/`. It then has no hash and no long cache. Inline the sprite into `index.html`. Each page load then sends all icons again.
- Risk: low. A `<use>` to a file works only on the origin of the app. No iframe and no email uses `Icon.svelte` now.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/icon-sprite · icons.ts is the source, the sprite is committed

- Agent: claude-opus-5-5
- Context: The human asked that the sprite and the `IconName` union come from one place.
- Decision: `web/lib/studio/icons.ts` has the `d` of each path, by name. `IconName` is `keyof typeof icons`. `bun scripts/icon-sprite.ts` writes `icons.svg`, and I commit it. `bun run check:icons` fails if the sprite is different, or if a file in `web/` imports a value from `icons.ts`.
- Other options: A Vite plugin that makes the sprite at build time. The Bun DOM tests and `svelte-check` then need the plugin too. Make the SVG the source and generate the TypeScript union. The type then comes from a generated file.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/icon-sprite · Two icons that are not Untitled UI

- Agent: claude-opus-5-5
- Context: `AgentFoot.svelte` drew a laptop and `paneIcons.ts` drew the ✻ of the agents with their own SVG data. Neither is in `@untitledui/icons`.
- Decision: Both are in the sprite as `app-laptop` and `app-agents`, in a separate `appIcons` group. The ✻ was three `<line>` elements with `rotate`. It is now one path with the same end points, rounded to 0.001.
- Other options: Use `laptop-02` from Untitled UI. That changes how the agent foot looks. Keep a second inline-SVG code path in `Icon.svelte`. That keeps the old way.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/inbox-triage · The Inbox is a triage list

- Agent: claude-opus-5-5
- Context: The human chose direction A of the Inbox brainstorm: compact rows, Reply, Open and Resolve on each row, and "Resolve all". The human asked for loading states and an animation when an item is resolved.
- Decision: `RoomInbox` shows one list, newest first, two lines for each item, with the Markdown removed (`inboxPreview`). The "O que é seu" panel is gone. Its reviews are rows of the list, and your tasks are behind the "Suas tarefas" chip. Chips filter by kind. In "Todas as salas", the list has one group for each room. Asks have a checkbox and a bar to resolve the selected asks. Reply opens a composer under the row and posts in the item's thread (`inbox.reply`). Keys: j, k, o, r, e, x.
- Other options: A list with the conversation beside it (direction B). One item at a time (direction C). Keep the "O que é seu" panel.
- Risk: medium. The Inbox looks different, and your tasks are one click away now.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/inbox-triage · Resolve waits 5 seconds, with Undo

- Agent: claude-opus-5-5
- Context: "Resolve all" removes many asks at once. The human asked for Undo, not a confirmation.
- Decision: `inbox.resolveLater` hides the asks at once and sends them after `INBOX_UNDO_MS` (5 s). "Desfazer" puts them back. If the Inbox closes first, the asks go at once. One new route, `POST /api/waits/resolve-many`, deletes up to 200 asks of the signed-in person in one batch. A row collapses for 200 ms before it leaves (Tailwind `grid-rows` transition, 0 with reduced motion).
- Other options: A confirmation dialog. Send at once and add a route that puts the rows back.
- Risk: low. If the tab closes in the 5 seconds, the asks stay open.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/inbox-triage · The controls of a view go in the top bar

- Agent: claude-opus-5-5
- Context: The human asked that "Esta sala / Todas as salas" and "Resolver todos os pedidos (n)" go in the top bar, after a vertical divider, and that the docs make this a rule.
- Decision: `RoomHeader` takes a `viewControls` snippet. It draws it before the pane tabs, then a vertical `Separator`. `InboxControls` is the Inbox's snippet. On phones, `RoomInbox` draws the same component at its top. The rule and the steps are in the new `docs/design.md`, with the list and feedback rules.
- Other options: Keep the controls in a header inside the Inbox.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/profile-stats · The public profile is off by default

- Agent: claude-opus-5-5
- Context: The human asked for a public profile with the tokens, messages, deploys and limits of each person (#3526), to make it a badge to share.
- Decision: `/u/<handle>` shows only to the person, and to people who share a room with them, until they turn on "Perfil público" in Settings. The hover card on a chat avatar works for people who share a room. A profile never shows the email. The avatar on the page comes from `/u/<handle>/avatar`.
- Other options: Public by default, with a switch to hide it.
- Risk: low. Fewer public pages until people turn it on.
- Undo: Set `profile_public` to 1 when it is NULL in `profileFor`.
- Status: open

### 2026-11-19 · feat/profile-stats · Tokens count input, cache and output

- Agent: claude-opus-5-5
- Context: The CLI reads the Claude Code transcript. Each model call has input, cache read, cache write and output tokens.
- Decision: The CLI sends the sum of all four for the session (`x-deco-chat-usage: <session>:<tokens>`). The server adds the growth to `user_stats` for the day. Cache reads are most of it, so the number is large (one long session: about 1.6 billion).
- Other options: Only input and output tokens. Cost in dollars.
- Risk: low. The titles thresholds in `shared/titles.ts` assume this sum.
- Undo: Change the sum in `sessionUsage` (cli/deco-chat.ts) and the thresholds.
- Status: open

### 2026-11-19 · feat/profile-stats · The profile page is a public page, served like the login

- Agent: claude-opus-5-5
- Context: The page must open without a session. The typed routes in `api.ts` need a session.
- Decision: `/u/:handle` serves the page shell with `vb-page=profile` (the same shell as the login and access pages). The data comes from `GET /auth/profile/:who` in `authApi`, which checks who may see it. The Settings switch is `POST /api/me/profile`.
- Other options: A new public app type beside `authApi`.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/people-remove-and-dm · The name opens the DM, not the row

- Agent: claude-opus-5-5
- Context: The human selected "any member removes any member, except the owner", and asked that a click on a person in "Pessoas e agents" opens the DM with that person.
- Decision: Only the name is a button that opens the DM (the app's `connect`). The avatar keeps its online tooltip, and the ✕, "copiar" and "reenviar" stay as they are. A pending invite has no link. A member cannot remove himself or herself with the ✕ (there is no "leave the room" in this list).
- Other options: Make all of the row a link. Let a member remove himself or herself.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · fix/pwa-splash-mark · The PWA splash shows the deco mark without the lime square

- Agent: claude-opus-5-5
- Context: The human said that the splash screen of the installed app shows a lime square with the `d`, and asked for only the `d` there. The human wants to keep the lime square on the app icon.
- Decision: Android makes the splash from the manifest icons with `purpose: "any"`, and the launcher icon from the `maskable` icons. The `any` icons are now `icon-mark-192.png` and `icon-mark-512.png` (transparent, made from `og/icon-mark.html`). The `maskable` icons are the lime `icon-192.png` and `icon-512.png`. iOS uses `apple-touch-icon.png` (lime), unchanged. The install card and notifications use `icon-192.png`, unchanged.
- Other options: Keep one lime `any` icon at 192 px for the desktop install icon (the desktop icon then mixes two images at different sizes).
- Risk: low. A desktop install (Chrome on Windows or macOS) can show the mark without the lime square.
- Undo: Revert this commit.

### 2026-11-19 · fix/composer-keeps-sent-text · Compare the sent text, do not lock the field

- Agent: claude-opus-5-5
- Context: A phone keyboard can send an input event with the same text after Enter. The composer counted it as an edit, kept the sent text in the box, and people sent the message again (two copies in a DM).
- Decision: An input event with the same text is not an edit. When the message arrives, the box clears if it holds the same text, reply and files as the message that was sent.
- Other options: Lock the text field while the message is sent. That stops fast typing of the next message, which the composer supports now.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-19 · feat/inbox-triage · The home's Inbox is a page at /?inbox

- Agent: claude-opus-5-5
- Context: The human asked for an Inbox row under Home in the direct messages sidebar, always for all rooms. The room Inbox close button (X) is gone too, so the sidebar Inbox button closes a room's Inbox.
- Decision: The Inbox row (`InboxRow`) opens `/?inbox`. That is the home route with `inbox: true`. On that route, `HomeInbox` shows the same triage list as a room (`RoomInbox`), with a bar that holds "Resolve all". An Inbox without a room shows all rooms (`roomInboxModel`), and `InboxControls` hides "Esta sala / Todas as salas". The waiting count moves from the Home row to the Inbox row, like a room shows it on its Inbox and not on its Main thread. Two new components: `InboxRow`, because `HomeRow` is Home's row on the phone room list too, and `HomeInbox`, because `RoomInbox` has no top bar of its own.
- Other options: A `/inbox` path, but it needs a change to `run_worker_first` in `wrangler.jsonc`, and a human must approve deploy configuration. The old Inbox dialog (`Inbox.svelte`), but it is not the triage list. Keep the count on Home too.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · fix/pwa-splash-android · Android gets its own manifest, sized so that only the splash takes the transparent mark

- Agent: claude-opus-5-5
- Context: The entry "The PWA splash shows the deco mark without the lime square" is wrong. Chrome on Android makes the splash from a `maskable` icon first (`ShortcutInfo::UpdateBestSplashIcon`), not from an `any` icon. That change only made the desktop icon the bare mark. The human wants the lime icon on desktop and on the phone, and the transparent mark only on the splash.
- Decision: `public/manifest.webmanifest` has the original lime icons again (desktop, iOS). On Android, a script in `web/index.html` changes the manifest link to `public/manifest-android.webmanifest`. Its `maskable` icons are a lime `icon-maskable-332.png` and a transparent `icon-splash-512.png` (made from `og/icon-splash.html`, the mark in the safe zone). Chrome takes the smallest icon that is not smaller than the ideal size: 83dp for the launcher and 128dp for the splash. For a screen density from 2.625 to 4, the launcher (218 to 332 px) takes the lime 332 px icon and the splash (336 to 512 px) takes the transparent 512 px icon. Desktop Chrome on macOS takes the largest `maskable` icon, so the desktop manifest must not have the transparent icon.
- Other options: Serve the manifest from the Worker by user agent (changes `run_worker_first` in `wrangler.jsonc`). Accept the lime square on the splash.
- Risk: medium. It depends on the sizes in Chromium. On a screen with density 2 (xhdpi), the splash shows the lime icon. If Chromium changes the sizes, the launcher can show the transparent mark.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/cli-herdr-logs · The hub shows what it hears at a new loopback route

- Agent: claude-opus-5-5
- Context: The human asked that `deco-chat herdr --verbose` show room activity and the room name, with no change on the server and no change in behavior. The hub hears the room events, but the runner is a different process.
- Decision: The hub keeps its last 100 events in memory (kind, room ID, time; no message text) and serves them at `GET /events?since=<seq>`, a long-poll on its loopback port. Only `herdr --verbose` reads it. The runner gets the user email from the access token (`<email>:<grant>:<secret>`), with no request. The human chose English-only log lines for the runner. This is an exception to rule 6, because the logs are operator output and not app text.
- Other options: The runner also opens its own socket. That is a second connection for each machine. Write the hub events to a log file. Then that file needs rotation.
- Risk: low. The route answers without CORS headers, as `/wait` does. Thus a web page cannot read it.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · explore/pin-app-icons · A pinned app's tile is the marble its name draws

- Agent: claude-opus-5-5
- Context: The human selected option A (a marble tile, like a room) from a side-by-side test against B (the marble tile with an app glyph on it). These details were not given by the human.
- Decision: The tile uses `OrgAvatar` with the app's label as its seed, like a room uses its title. It is 20 px with `rounded-md`, the rail's ratio (about 30% of the side). `pinAppTint` and `pinAppInitials` are removed. Links keep their line glyph: a glyph leaves deco.chat, a tile opens inside the room.
- Other options: Seed with `connectionId/tool`, so that a rename does not change the colour. In the test, two room apps with that seed got almost the same marble. Use `rounded-sm`, the 16 px avatar's radius.
- Risk: low. A rename of an app gives it a new colour.
- Undo: Revert the commit.
- Status: open

### 2026-11-19 · feat/room-members-search · People & agents beside the chat, and a search for the room's messages

- Agent: claude-opus-5-5
- Context: The human asked for People & agents like Discord's member list, beside the chat, and for a search of the room's messages. They reviewed it on a local build and asked to ship it.
- Decision: Two new panes, `people` and `search` (`DocumentPane`). `people` reuses `PeoplePanel` with a `members` variant (Online / Offline / Invited with counts, 32px faces, offline dimmed, an "Invite people" button) and `AgentPresenceRows` with `large`. The sidebar no longer shows People. `search` is a new component, `web/features/chat/RoomSearch.svelte`: no existing one searched one room's messages. It matches the loaded messages, then the server's `/api/search` filtered to the room, and a click jumps to the message. The field is in the top bar (`roomSearchQuery`). Closing the Doc opens People; closing People closes the pane.
- Other options: Keep People in the sidebar. Search in the Cmd+K palette with a room filter.
- Risk: low. The search over loaded messages misses text inside cards.
- Undo: Revert this commit.

### 2026-11-19 · fix/stale-chunks · A chunk of an older deploy reloads the page once

- Agent: claude-opus-5-5
- Context: A person who opened the app before a deploy got "Não foi possível carregar esta tela" on Settings. Workers Static Assets serves only the newest build, so the old chunk name fell through to the Worker (401), and "Tentar de novo" asked for the same missing file. The human asked for a reload on a stale chunk and a 404 for a missing asset.
- Decision: `createDeferredModule` and a `vite:preloadError` listener (mount.ts) call `reloadForNewBuild` when the import error is a browser's "module did not load" message (`isStaleChunk`). It reloads at most once in 60 seconds for each tab (`sessionStorage`), and never when storage is blocked, so it cannot loop. A second failure shows the error state. The Worker answers `/assets/*` with 404 and `no-store`, before the sign-in check.
- Other options: First ask `/api/me` for the current version (`v`) and reload only when it differs. That adds a request and a wait when the network is the cause. Keep the old chunks of earlier deploys. Workers Static Assets cannot do that.
- Risk: low. A real network failure on a lazy view also reloads the page once.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/notifications-phase1 · One chime for what is for you, in any room, and the Inbox count in the tab's name

- Agent: claude-opus-5-5
- Context: The human asked for notifications like WhatsApp (a DM, an agent that needs them) and for the Inbox count in the tab's name. They said: first one uniform notification and sound, ship, then iterate (two and three notes later). The chime played only for messages in the open room. A DM or a mention in another room made a web push, but only for people who turned on Notifications.
- Decision: `Book.notify` (DM, mention, an agent asks you) also pokes the recipients' `Person` with `{t: "alert", book}`. The open app plays the same chime as a message in the open room, if Sound is on. With two or more tabs, only the tab that gets the `vb-chime` Web Lock plays it. The same 20-second limit as the push applies. The tab's name starts with the Inbox count (`tabTitle`, "(3) Sala · deco.chat") on Home and in a room. I did not add the request for notification permission at the right time. It stays a task for the next epic.
- Other options: The service worker tells the open tabs about each push. That works only for people who turned on Notifications. A `BroadcastChannel` to choose one tab. The Web Lock needs no election.
- Risk: low. A browser without Web Locks plays the chime in each open tab.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · fix/copy-no-ui-marks · Copying messages takes only their text

- Agent: claude-opus-5-5
- Context: The human copied messages from one conversation to another, and the UI's marks came along. They asked that these marks are not selectable.
- Decision: `select-none` on the bar under a message (reactions, acks, seen), the epic thread cards, the time zone, the quote's ✦, the "agent" and "entregue" badges, and every `Avatar` (initials and agent glyphs). The author's name, the time and the text stay selectable, so a pasted conversation still says who wrote what and when. Checked on the live room: a copied range had ✓ ⏳ ✻, "3/4 tasks · 3 replies" and "GMT-3" before, and only the author, the time and the text with the same rules.
- Other options: Also make the author and the time not selectable. A copy handler that writes a clean text to the clipboard.
- Risk: low. A person can no longer select an avatar's initials or a badge's text.
- Undo: Revert this commit.
- Status: open

### 2026-11-19 · feat/token-backfill · The profile counts a machine's older Claude Code tokens

- Agent: claude-opus-5-5
- Context: The human asked why the profile did not count the tokens they spent before CLI 1.7.6 (#3646). The live counter only sees sessions from 1.7.6 on, and the CLI did not update itself.
- Decision: Once per machine, a detached `deco-chat maintain` (started by `listen`) scans every transcript in `~/.claude/projects`, including the subagents' (`<session>/subagents/*.jsonl`), sums the same four token kinds by the entry's UTC day and sends them with the `usage_backfill` tool. It counts all Claude Code use on that machine, not only sessions in deco.chat rooms. Sessions the live counter already reported (`~/.deco-chat/usage/<session>.json`) are skipped; the scanned ones get that file at the scanned offset with total 0, so the live counter adds only what comes after. The server keeps `usage_backfill (email, machine, day)` at the largest value sent, so a rerun (`deco-chat backfill --force`) never counts twice; the profile adds it to the live total. Last 2 years only, ≤ 1e11 a day. The same child also updates an install.sh CLI every 6h when the server's is newer (the running listen exits with "a CLI foi atualizada"); an npm install gets one stderr line a day.
- Other options: Count only sessions in folders linked to a room. Send per session instead of per day.
- Risk: low. Two machines that share transcripts (a synced home) would count them twice. A session open during the scan loses the bytes written between the scan and the marker.
- Undo: `DELETE FROM usage_backfill`; drop `maintain` from `listen`.
- Status: open

### 2026-11-20 · feat/pill-atom-b · Every badge is a white pill with an edge, and the tone is a dot

- Agent: claude-opus-5-5
- Context: The human said that the Inbox pills did not match the rest of the product, and then asked to change the pill atom itself, so that every pill changes. They compared 4 options in a playground and selected option B: a white pill with an edge, with the colour only in a dot.
- Decision: `badgeVariants`: all variants are `bg-card shadow-edge`, with foreground text (`muted` keeps the muted text). A toned variant (success, warning, destructive, agent, lime, info, brand) sets `--badge-tone`. The tone colours a 6px dot before the text, or the leading icon when there is one. `BadgeDot` uses the same colour, so an explicit dot does not make a second dot. `sm` is 18px and `default` is 22px, so the edge does not touch the text. info uses `--color-notice`, because `--color-brand-blue` is too pale for a dot on white. The Inbox row kind is now a `Badge` (Claude is `agent`, purple; a task takes its status's tone), not a span with its own colours. The Inbox filters stay buttons (`aria-pressed`): the selected one is `outline` and the others are `ghost`, not black. "✓ entregue" lost the ✓, because the dot now says it.
- Other options: Make the filters a `ToggleGroup` (its items are radios, not `aria-pressed`, so the tests and the keyboard behaviour change). Keep the tinted pills and change only the corners (option A).
- Risk: low. All the badges in the product change their look at the same time. Badges with a class that sets a background (`Count`, `TagsInput`) keep that background.
- Undo: Revert this commit.
- Status: open

### 2026-11-20 · feat/composer-single-field · The composer is one filled field, and send has its own slot

- Agent: claude-opus-5-5
- Context: The human asked for a composer like the Discord phone composer, then approved the artifact in epic c01ee455 (a ghost +, and a reply strip with a preview). They asked for no horizontal shift while you type, support and speed for long texts, and CSS transitions. They did not select between "Enter only" and "button while typing" for send on a computer.
- Decision: `ChatField` is one `bg-muted` field (`rounded-3xl`, `md:rounded-xl`) with no edge, and a thin ring on focus. The order is + (ghost), the text, emoji, mic and send. The icons in the field hover with `bg-secondary-hover`, because `accent` is the same colour as `muted` in light mode. On a phone, send takes the mic's cell when there is something to send, but not while you dictate. On a computer, send keeps its slot and fades in when there is text. Thus the text never moves sideways. The reply strip (one line: "Respondendo a **who** · start of the message…", without "Respondendo a" on a phone) and the attachments are inside the field, on top, through the new `above` snippet. The text grows up to 160px (256px on a computer) and then scrolls. The line count and the "has text" test stop early, so a long text costs nothing per keystroke. The computer hint line ("Enter envia · Shift+Enter nova linha") is not added, because send stays visible.
- Other options: Enter only on a computer, with no send button (the artifact's default). The browser tests click send, and a hidden action is harder to find. Show send only on a computer when there is text, without a reserved slot (the text moves 32px sideways).
- Risk: low. The home ask box uses the same field, so it changes too.
- Undo: Revert this commit.
- Status: open

### 2026-11-21 · feat/mobile-controls · The phone room has no bottom bar; the title's menu holds the room's shortcuts

- Agent: claude-opus-5-5
- Context: The human selected proposal C in epic 7f79a4ab: the bottom of a phone room is only for the composer, the title opens a menu from the top, the top bar keeps the most important information, and the thread's files strip stays. The mockup did not say where the shortcuts go in the existing menu, what Back does on the board, or how big the controls are.
- Decision: The bottom bar (`PhoneTabBar`) becomes `PhoneRoomMenu`: five shortcuts (Doc, Board, Files, Agents, Search) at the top of the menu that the title already opens, above "Esta sala | Todas as salas". A DM shows only Files and Search. A shortcut closes the menu, then opens its panes. Search leaves the top bar for the menu. The top bar shows the thread's title in the middle and, under it, the room and the epic's progress ("Produto · 2 de 4 tarefas"). The room's avatar is not in the bar any more (a DM keeps the person's face). The back button, the inbox and your avatar have 40px targets, the icons are 20px, and your avatar is 32px (it was 16px); the home's bar uses the same avatar. On a phone, Back (and the edge swipe) first leaves the full board or closes the doc sheet, and only then goes to the main thread or to the rooms. The doc sheet uses the layout's existing top sheet with a handle.
- Other options: A new drawer from the left (proposal A) or tabs at the top (proposal B), which the human did not select. A separate drawer component, instead of the menu that the title already opens. Keep search in the top bar.
- Risk: medium. Each phone room changes. The browser fixture opens the panes through the menu now.
- Undo: Revert this commit.
- Status: open

### 2026-11-21 · fix/mobile-drawer · A phone sheet is only open or closed, and keeps one height while it slides

- Agent: claude-opus-5-5
- Context: The human said that the phone drawer shrinks when it opens, is not only open or closed, and does not slide with a good ease. Three adversarial reviews (state, CSS, and a frame-by-frame measurement at 390px) found the causes. The human did not select the fixes, the durations, or what to do with the full-height doc while you type.
- Decision: The thread's files strip above the doc sheet stays until the slide out ends, so the sheet keeps one height (it changed from 560px to 606px at the start of each close). The doc sheet no longer becomes full height when a field in it has focus. A drag only previews: its release always settles to fully open or fully closed, also when the sheet stays open or a tap stops a slide. A menu shortcut changes the side sheet to the doc sheet in the same history entry: the side sheet slides out while the doc slides in (`leavingSheet`), and the backdrop stays on. An open takes 360 ms and a close takes 260 ms, with the existing `.32,.72,0,1` curve, in proportion to the distance that is left (at least 40%).
- Other options: Take the doc sheet out of the grid with the strip inside it (a bigger change to the layout and the tests). Keep the full-height doc while you type, as a separate mode. Keep one 300 ms time for all slides.
- Risk: low. Only the phone sheets change. The doc sheet no longer grows when you type in it; the keyboard can cover more of a long document.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · feat/mobile-pane-in-place · On a phone, a pane takes the chat's place, and the Inbox keeps the top bar

- Agent: claude-opus-5-5
- Context: The human asked that Doc and the other panes that opened as a drawer on a phone appear in the place of the chat, and that the Inbox keep the top bar with its button pressed. They did not say if the composer stays under a pane, how a pane appears, or what ← does with the Inbox open.
- Decision: On a phone, the doc and board panes fill the rows under the top bar and the thread's files strip, over the chat and the composer (as the old bottom-bar tabs did). They keep the `doc` sheet state and its history entry, so ← and the edge swipe go back to the chat. They fade in with a short rise (`vb-room-pane`, 12px) on the same scrubbed timeline, with no handle and no backdrop. Only the side sheet (the title's menu) is still a drawer. The Inbox opens under the top bar; the bar's Inbox button is pressed and closes it, so the Inbox's own ✕ on a phone is gone. ← closes the Inbox first.
- Other options: Keep the composer under a pane (the doc's editor and the chat composer would fight for the keyboard). Swap with no motion at all. Keep the ✕ next to the pressed button.
- Risk: medium. Each phone room changes how Doc, Files and Agents open. The browser tests close the Inbox with the bar's button now.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · fix/mobile-menu-scroll · In the phone's title menu, only the epics scroll

- Agent: claude-opus-5-5
- Context: The human said that in the menu that the room's title opens on a phone, all of the menu scrolls, and that only the epics must scroll. They did not say if the epics' tabs (Épicos, Plano, Feitos) stay in place.
- Decision: On a phone, the menu does not scroll. The shortcuts, the "Esta sala | Todas as salas" tabs, the room's row and the epics' tabs stay in place. Only the list under the epics' tabs scrolls. The DM list and the list of all rooms already scroll in their own area. The desktop sidebar still scrolls whole.
- Other options: Scroll the epics' tabs with the list. Keep one scroll for the whole menu, and make the shortcuts sticky.
- Risk: low. Only the phone menu changes.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · fix/mobile-menu-dismiss · The room behind the phone's title menu is glass

- Agent: claude-opus-5-5
- Context: The human asked that the part of the room outside the phone's title menu close the menu when you tap it, and that it use a glass effect. A tap on that part already closed the menu in the browser test at 390px. The human did not say how strong the glass is.
- Decision: The backdrop under the title menu keeps its color and adds a small blur (`backdrop-blur-sm`). It fades in and out with the menu's slide. The browser test now taps the backdrop and expects the menu to close, so that this behavior stays.
- Other options: A stronger blur, as in the dialogs (`backdrop-blur-[32px]`, `bg-glass`). A shorter menu, so that more of the room shows under it.
- Risk: low. Only the phone menu's backdrop changes. A blur costs more to draw on old phones.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · fix/mobile-menu-swipe-glass · A swipe up on the glass under the title menu closes it

- Agent: claude-opus-5-5
- Context: The human said that a swipe on the glass under the phone's title menu does not slide the menu. Only the handle at the bottom of the menu started a drag, because a closing handle had to be inside its sheet.
- Decision: The backdrop under the title menu is also a closing handle of the side sheet. A swipe up on it moves the menu with the finger, and the release settles fully open or fully closed, as with the handle. A tap on it still closes the menu. A swipe down on it does nothing. The backdrop has `touch-none`, so the browser does not scroll the page during the swipe.
- Other options: Close the menu at once when a swipe on the backdrop starts, with no drag. Make all of the room under the menu a drag area, also when the menu is closed.
- Risk: low. Only the phone menu's backdrop changes. The browser test swipes on it and expects the menu to close.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · feat/mobile-title-left · The phone's title is on the left, right after ←

- Agent: claude-opus-5-5
- Context: The human asked that the room's title on a phone be aligned left, right after the back button, not in the center. They did not say where the second line (the room and the epic's progress) and the ▾ go.
- Decision: The title button keeps all of the space between ← and the inbox, so the tap area does not change. Its text starts at its left: the thread's title with ▾ right after it, and the second line under it, also aligned left. A DM keeps the person's face before the name.
- Other options: Make the button only as wide as the text. Keep the second line in the center.
- Risk: low. Only the phone's top bar changes.
- Undo: Revert this commit.
- Status: open

### 2026-11-22 · feat/mobile-home-chat-list · The phone's home is a list of conversations

- Agent: claude-opus-5-5
- Context: The human asked for a phone home like WhatsApp: a list of the rooms with a preview of the last message, where a tap opens the room. They said the top bar stays as it is. They did not say what happens to the cube, the ask box, the wait cards and the grid of room icons, or how the preview reads.
- Decision:
  - On a phone, the home is `ChatList`: all rooms and DMs, the newest message first. Each row is the existing `RoomLink` (avatar with the unread dot, ✻ and waits), with the time at the end and one line under the name: "Você: …", "Ana: …", "Claude: …" or "@vibe: …". A DM does not show the other person's name in its line. Your own DM shows only after you wrote in it.
  - The cube, the ask box, the wait cards and the grid of icons do not show on a phone that has a conversation. The waits stay in the inbox and on the avatars. A person with no conversation still gets the old home, with its way in.
  - The server keeps the newest message in the D1 `books` row: three new columns (`last_by`, `last_text` with the first 160 characters, `last_agent`), added by `ensureSchema`. A message for one person (`for_who`) and @vibe's quiet lines do not change it. A room without a stored line shows its summary until its next message.
  - The browser app has no `track()`, so the list sends no event.
- Other options: Read the last message from each room's Durable Object (one call for each room on each home load). Keep the ask box over the list. Sort by the rail's order, not by activity.
- Risk: medium. D1 now holds a short copy of each room's newest message. The README already says that D1 holds messages. The desktop does not change.
- Undo: Revert this commit. The columns can stay; nothing else reads them.
- Status: open

### 2026-11-23 · feat/mobile-chats-waits · What waits on you sits on top of the phone's list

- Agent: claude-opus-5-5
- Context: The human selected option C of the list mockups: what waits on you pinned on top, and "Claude está trabalhando…" while an agent works. They did not say how many waits show or what a tap opens.
- Decision:
  - The phone's list starts with "N esperando você": the 3 most pressing waits (your Claude's asks first, then asks from people, then your tasks in review, newest first). Each row has the room's avatar, the room (and the epic), who asks and what, in the warning tone, and when. A tap opens that message. With more than 3, a button opens the Caixa de entrada. Under them, "Conversas" titles the list.
  - A room with a live agent ("doing" ack, `busy_until`) shows "Claude está trabalhando…" in place of its last line. Its place in the list does not change.
- Other options: Show all waits. Group the waits by room. Move a busy room to the top.
- Risk: low. Only the phone's home changes.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/composer-mic-send-swap · The mic and send share one button, and dictation is a recording bar

- Agent: claude-opus-5-5
- Context: The human asked that the composer show the mic while the box is empty and the send button once it has text, on phones and on a computer, and that dictation work like WhatsApp. They confirmed on an artifact that stop only stops (the text stays for review). They did not say how to start a dictation when the box already has text.
- Decision:
  - The mic and send share one cell at every width: the mic while the box is empty, send when there is something to send, stop (the red mic with a square) while you dictate. Before, a computer showed send beside the mic.
  - While you dictate, the + and the emoji hide. A trash takes the + place, and a red dot with the time comes before the text, which fills in live. The red ring around the field is gone. The trash puts the text back as it was before the dictation. Stop keeps the text, and send comes back.
  - With text in the box, the mic is not there (as in WhatsApp). To add dictation to text, hold Space in the box, as before.
- Other options: Keep the mic visible beside send on a computer. Hide the text during dictation and show only a wave. Make stop send.
- Risk: low. A person who dictated after typing on a computer now holds Space for that. The button keeps its "Ditar mensagem" name for tests and screen readers; its tooltip says "Parar de ditar" while you dictate.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/mobile-home-whatsapp-chrome · The phone's home has a chat app's bar

- Agent: claude-opus-5-5
- Context: The human asked for the phone's home to look like WhatsApp: no DM list under the list, a top bar like WhatsApp's, a search field and a large `+`. They did not select the title, the actions in the bar or how the shell knows the layout.
- Decision:
  - The DM list under the list was the home's DM sidebar (`data-home-dms` in `AppShell`, row 3 on a phone). On a phone with the list (`data-home-layout="chats"`), the shell does not draw it. The shell also does not draw the app's phone bar (`AppNavigation`) there. Both use the Tailwind variant `max-md:group-has-[[data-home-layout=chats]]/shell:hidden`. Thus `HomePanel` stays the only place that selects the layout.
  - The list draws its own bar: "deco.chat" in bold on the left, then the Inbox button and your avatar (a link to Settings) on the right. The title is the name of the app, as WhatsApp shows "WhatsApp". It is the same in the two languages.
  - The bar has no room switcher ("Início ▾"), no search icon and no small `+`. The list already holds all rooms and DMs, the search field opens search, and the floating `+` opens "Nova sala".
  - The Inbox button replaces the "Caixa de entrada" row of the DM sidebar. Without it, the Inbox opens on a phone only when more than 3 items wait.
  - Invites and message requests ("Pedidos") were only in the DM sidebar. They now show on top of the list.
  - The floating `+` is a 56px `brand` button at the bottom right, above the safe area.
- Other options: Keep "Início ▾" with the room switcher as the title. Use "Conversas"/"Chats" as the title. Give `AppNavigation` a prop for the layout (the shell does not know if the home shows the list or the desk). Keep the small `+` in the bar.
- Risk: low. Only the phone's home with at least one conversation changes. Your own DM ("Você") shows in the list only after you wrote in it, as before.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/global-inbox-rail · The Inbox is one global button under the logo

- Agent: claude-opus-5-5
- Context: The human approved the artifact "Inbox global" (#3837) and asked for four slots on the rail: the logo and the Inbox (only when something waits), a line, DMs, a line, rooms, then search and +. The artifact also said that the Inbox loses "Esta sala / Todas as salas", and that the Home and room sidebars lose their Inbox items.
- Decision:
  - The rail shows an Inbox button under the logo, with the number of waits, only while something waits on you (or while the Inbox is open). It opens `/?inbox`.
  - The Inbox always shows all rooms: the scope buttons and the dialog's tabs are gone, and the state starts with `all: true`.
  - The Home sidebar hides its Inbox row on a computer (the rail button does the same). Phones keep it.
  - The room sidebar keeps its Inbox item for now. It now opens the all-rooms Inbox, so its number and its list agree. Two browser tests open the in-room Inbox through it; a follow-up removes it together with those tests.
  - The DM slot shows only when a DM has something new, as before.
- Other options: Show the Inbox button always. Remove the room sidebar item in this change.
- Risk: low. A person who used "Esta sala" now sees all rooms; each row says its room.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-status-pill · The epic bar shows a status pill

- Agent: claude-opus-5-5
- Context: The human selected proposal A: the Archive button becomes a status pill with a menu. They asked for an "Arquivado" status in place of the trash button, and no edit button. They did not select the details below.
- Decision:
  - The epic has a new `status` column in the `Book` SQLite (null by default). `epicStatus` (`shared/epicStatus.ts`, a new file because `shared/room.ts` holds only schemas) calculates the status when the column is null.
  - A change of the archive removes a stored status that is not true any more. Auto-archive and a manual archive remove todo, doing and review. A reopen removes done and dismissed. "live" stays.
  - On phones, the pill is under the title in `ThreadHeader`. The "⋯" menu is gone, because without rename and delete it holds only the same list as the pill.
  - In the sidebar, each epic shows the icon of its status. An epic with a `prod` stage shows only the prod icon that it showed before, so that a row does not have two rocket icons.
  - Icons: A fazer `circle`, Fazendo `clock`, Esperando OK `eye`, Feito `check-circle`, No ar `rocket-01`, Arquivado `archive`. I copied `archive` from `@untitledui/icons` 0.0.19 (the paths of the other icons are the same in 0.0.19 and 0.0.23).
  - The Worker sends a `track()` event `epic_status` (with `via` app or agent), because the browser app has no `track()`.
- Other options: Keep "⋯" with the status list on phones. Keep the stored status when the epic is archived or reopened. Show both icons in the sidebar.
- Risk: low. Rename and delete have no button now. The commands `epic.rename` and `epic.del` and the agent tools stay.
- Undo: Revert this commit. The `status` column stays and the old code ignores it.
- Status: open

### 2026-11-23 · feat/room-signals-three · A room avatar shows three signals

- Agent: claude-opus-5-5
- Context: The product owner approved three signals on a room avatar: "waits on you" (the only number), "new messages" (a dot without a number) and "agent working" (the ✻). The proposal left three questions open, and some details were not given.
- Decision:
  - The number stays lime (`Count`, `bg-brand`). `Count` does not change in the app. A question from your own Claude is no longer red: the number has one colour.
  - The number counts all waits of the room: asks, AI-guessed asks without an @, questions and permissions of your Claude, and your tasks in review. The separate review dot is gone. `waitCount` replaces `waitIndicator`.
  - The number also changes in the room sidebar and the epic list, because they use the same `WaitBadge`. Thus one number has one meaning on all surfaces.
  - The ✻ shows when any agent of the room works, as before.
  - In the rail, the new-messages dot is a `RailPill` state (`human` strong, `agent` muted) at the place of the selected bar. On the other surfaces (phone list, sidebar rows, home grid, switcher), `RoomAvatar` draws the dot on the left edge of the avatar.
  - A DM in the rail keeps its number of new messages, at the top right, with `Count`. A DM row in the phone list uses the dot, as a room does.
  - The cloud mark is gone from the avatar. The tooltip keeps "sandbox na nuvem rodando" as its last line. The tooltip lines follow the order of the signals.
  - I did not add the "why a wait exists" field (for a Mentions filter in the Inbox). It needs a new column in the D1 `waits` table, and a human must approve a schema change.
- Other options: Make the number red, as in Discord and Slack (this changes `Count` in all the app). Count only asks with an @. Show the ✻ only for your own Claude. Draw the rail dot on the avatar edge.
- Risk: low. A person who looked for the red number of new messages now sees a dot. The number is higher when tasks wait in review.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-status-no-live · An epic has no "No ar" status

- Agent: claude-opus-5-5
- Context: The human said that "live" can mean different things and asked for a single "done" state (#3877).
- Decision:
  - The status menu has A fazer, Fazendo, Esperando OK, Feito and Arquivado. "live" is not a status any more, in the app, the room command and `update_epic`.
  - With no chosen status, an epic in production (`prod` deployed or verified) shows Feito.
  - A stored "live" value reads as no status (the Book drops values it does not know), so those epics show the status from `prod` and the tasks: Feito.
  - The sidebar's deploy-stage icon (rocket, verified, changes) stays. It shows the agents' `prod` stage, not a status. The human can ask to remove it too.
- Other options: Map "live" to "done" in the database. Also remove the sidebar's deploy-stage icon.
- Risk: low.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-no-rocket · The epic list has no deploy icon

- Agent: claude-opus-5-5
- Context: After "No ar" was removed (#3877), the human asked to also remove the rocket in the epic list (#3882).
- Decision:
  - The epic list does not show the `prod` icon (rocket, verified, changes requested) any more.
  - Each epic shows its status icon, also when it has a `prod` stage. An epic in production shows Feito. Before, the `prod` icon replaced the status icon.
  - The `prod` stage itself stays: agents set it, the epic's thread still shows it (`Chat.svelte`), and it gives the Feito status.
- Other options: Show nothing for an epic with a `prod` stage.
- Risk: low. The "changes requested after deploy" cue is not in the list now. It is still in the thread.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/no-room-inbox · Remove the room Inbox, keep shared parts

- Agent: claude-opus-5-5
- Context: Gimenes approved one global Inbox (the rail button and `/?inbox`). I removed the Inbox entries in a room and the code that only they used. I selected what to delete and what to keep.
- Decision:
  - Deleted: the sidebar Inbox row and its collapsed icon, the phone room bar Inbox icon and its skeleton placeholder, the `RoomScene` Inbox overlay, `presentation.openInbox` and `presentation.inbox`, `RoomScope.setInboxVisible`, the `"inbox"` title of `RoomBarTitle`, and the Sidebar props `oninbox`, `inboxOpen`, `inboxCount` and `onthreadintent`.
  - Kept: `RoomInbox` and `InboxControls`, because `HomeInbox` (`/?inbox`) draws them. Kept the `viewControls` slot of `RoomHeader` and the `overlay` slot of `RoomLayout`, because `docs/design.md` and the gallery use them for other views.
  - Kept the room scope in `inbox.ts` (`InboxBinding.roomScope`). No app path opens the Inbox in a room now, but unit tests cover its ownership rules. Kept `EpicTree`'s `selectionDisabled` and `onBeforeOpen` props.
  - Tests: three DOM tests of the room Inbox now mount `HomeInbox`. I deleted the test that the overlay keeps the composer and the draft, because the global Inbox has no equivalent. The browser tests open `/?inbox` (and the rail on desktop when something waits).
- Other options: Delete the room scope in `inbox.ts` and its tests (a larger change to a tested owner). Delete the `viewControls` slot (then `docs/design.md` loses its procedure for view controls).
- Risk: low. A person who used the Inbox in a room now uses the rail (desktop) or the Home bar (phone).
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · fix/loading-title-left · A phone's Home loads with the list's bar

- Agent: claude-opus-5-5
- Context: The human said that a loading state still does not show the title on the left (#3878). On a phone, Home loaded with the desk layout (the cube and a centred headline bar) and then jumped to the list with "deco.chat" on the left. The room loading bar was already on the left (#302).
- Decision:
  - On a phone, while the account loads, `HomeSkeleton` draws the list's bar ("deco.chat" on the left, the inbox, the avatar), the search field and five rows, as bars. Both loading steps use it (the shell's `page` and `HomePanel`), so nothing moves.
  - The desktop loading state does not change.
  - A person with no conversation yet sees the list's bars first and then the desk. This is rare, and the title stays on the left until the account answers.
- Other options: Keep the desk skeleton and only add the title bar above it.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/search-in-title · The room search stands where "Sala principal" was

- Agent: claude-opus-5-5
- Context: The human asked to move the room search to where the desktop bar says "Main thread", with the placeholder "Search in <room name>" (#3902). An epic's thread shows the epic's title and status pill in that place.
- Decision:
  - In a room's main thread (desktop), the search field is at the start of the bar, up to 320 px wide, and the "Sala principal" label is not shown. The sidebar still marks the main thread.
  - In an epic or a suggestion, and on the full board, the bar keeps its title and the search stays at the end of the bar, as before.
  - The placeholder is "Buscar em {room}" / "Search in {room}" in both places. The search pane's own field does not change.
  - The profile font audit reads the room's name in the sidebar header, because the main thread's bar has no title text now.
- Other options: Put the search at the start of the bar in every thread, before the epic's title.
- Risk: low.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · fix/composer-skeleton · The composer and its loading state share one shape

- Agent: claude-opus-5-5
- Context: The human said that the composer does not match its loading state. They asked for a taller composer, the composer's fill on the loading state, and code that tells a developer to change both together (#3905). The composer was 44px with `bg-muted`. The loading state was 56px with the input colour, other corners, a shadow, other margins and an extra 8px.
- Decision:
  - New file `web/features/composer/shape.ts` with four class constants: `COMPOSER_SLOT` (desktop cell), `COMPOSER_FRAME` (strip), `COMPOSER_BOX` (corners and fill), `COMPOSER_ROW` (56px row). No existing file held the composer's shape, and both `ChatField` and `RoomSkeleton` must import it. Its comment says to change the shape only there.
  - `ChatField`, `ComposerForm`, `RoomLayoutFrame`, `RoomSkeleton` and `HomeSkeleton` use these constants. The composer is now 56px.
  - Home's ask box is also a `ChatField`, so it is 56px too, and Home's loading bar uses the same box and row.
  - `ComposerForm` uses `flex flex-col gap-2` in place of `space-y-2`: its hidden file input gave the box an 8px bottom margin.
  - Home's loading bar keeps its old width (576px against 640px). That was different before and the human did not ask about it.
- Other options: Make the loading state 44px like the old composer.
- Risk: low. The composer is 12px taller.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-row-slot · The epic row: one slot at the end, and task progress as a bar

- Agent: claude-opus-5-5
- Context: The human asked for the epic's status at the end of its row, a number in its place when there is something new, and the x/y task count as a bar under the title (gray at 0 done, green after) (#3899, #3904). Then they said to change only the UI, not how the app tracks read messages (#3915).
- Decision:
  - The slot at the end shows the lime wait count (`WaitBadge`) when something waits on you, else the status icon. The app tracks reads only per room, so there is no per-epic count of new messages. The wait count is the number that already exists for an epic.
  - The x/y text is gone. A 2px `Progress` bar sits at the foot of the row, under the title. Its aria-label keeps the count ("1 de 3 tarefas"). An epic with no tasks has no bar.
  - `Progress` gets a new `success` tone (`text-success`) for the green fill. Its gray track is the existing `bg-muted`.
- Other options: Add per-epic read tracking for a count of new messages (the human said no). Keep the x/y text beside the bar.
- Risk: low.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-row-slot · A touch screen has no actions menu on the epic's row

- Agent: claude-opus-5-5
- Context: On a phone, the `...` menu on each epic row was always visible, because a touch screen has no hover. The human said to remove it and to keep the actions only inside the epic (#3924). Inside the epic, the phone sheet had only the status menu. The row menu also pinned the epic, moved a pinned epic up or down, and picked its owner.
- Decision:
  - The row's `...` is hidden on `hover:none` screens (phones, tablets). On a computer it still shows on hover.
  - The status menu in the phone's thread sheet (`EpicActions`, `owners` prop) also has "Fixar no topo"/"Desafixar" and the owner choice.
  - "Mover para cima/baixo" for a pinned epic is not inside the epic. Thus a touch screen cannot change the order of pinned epics. The human can ask for it.
  - The desktop top bar's status menu does not change: the row menu is still there on hover.
- Other options: Open the row menu with a long press.
- Risk: low. A touch laptop with no mouse loses the row menu, but it has the menu inside the epic.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-row-no-menu · The epic list has no actions menu on desktop either

- Agent: claude-opus-5-5
- Context: The human asked to remove the `...` from the epic list on desktop too (#3933). The row menu pinned the epic, moved a pinned epic up or down, and picked its owner.
- Decision:
  - The epic row has no actions menu on any screen.
  - The epic's status menu in the desktop top bar (`RoomBarTitle`) also has "Fixar no topo"/"Desafixar" and the owner choice, as the phone sheet does.
  - A pinned epic still moves up or down with Alt+↑/↓ on its row. There is no menu item for this any more.
- Other options: Put "Mover para cima/baixo" in the epic's status menu as well.
- Risk: low. Moving pinned epics is now only on the keyboard.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · fix/room-skeleton-pane · A loading room opens its pane as the room will, and its skeleton matches today's room

- Agent: claude-opus-5-5
- Context: The human said that the room's loading state shows the side pane open when it is closed. They asked to connect the loading state to the pane's real value, to make the code tell a developer to change both together, and to update the skeletons to match today's messages and bars (#3938).
- Decision:
  - `documentClosedBefore` and `DOCUMENT_CLOSED_KEY` (`vb.docClosed`) move to `room-layout/model.ts`. The room's controller and the skeleton (through `roomDocumentOpen` in `preview.ts`) read the pane through it. The skeleton draws no pane when it is closed.
  - New `room-shell/shape.ts`: the message row and its 40px avatar column (`Message.svelte`), and the epic row's progress bar (`EpicTree.svelte`). The real components and the skeleton import them. I did not put this in an existing file, because no file held shapes for both the room and the skeleton.
  - The skeleton's top bar shows the search field on the main thread ("Buscar em <sala>", as #318), then Doc and five tab icons. In an epic it shows the face and a name line.
  - The skeleton's sidebar shows "Quadro de tarefas", the Épicos/Plano/Feitos tabs, epic rows with the status at the end and the progress bar, and "Novo épico". The empty "Fixados" and "Pessoas" blocks are gone.
  - The skeleton's messages use the real row: a 40px avatar, the name and the time, the text.
  - `docs/design.md` says where the shared shapes are.
- Other options: Keep the pane always open in the skeleton and only fix its width.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/home-waits-inline · The phone home opens the rest of what waits on you in place

- Agent: claude-opus-5-5
- Context: The human asked that "See all 5 in the Inbox" on the phone home show the rest inline, as WhatsApp does (#3942).
- Decision: The button opens all the waits in the same list and reads "Ver todas as {n}" / "See all {n}". When open, it reads "Mostrar menos" / "Show less" and closes the list to 3 again. The list does not remember open or closed between visits. The Inbox stays one tap away through the icon in the top bar.
- Other options: Remove the limit of 3 and show all the waits always. Remember the open state per browser.
- Risk: low.
- Undo: Revert this commit.
- Status: undone on 2026-12-12 (mobile-home-no-waiting, Gimenes): the phone home has no waiting section any more.

### 2026-11-23 · feat/chat-copy-transcript · A copy across messages reads as WhatsApp's

- Agent: claude-opus-5-5
- Context: The human said that a copy of many messages brings emoji and pieces of the UI. They asked for a copy like WhatsApp's: the name, the time and the message (#3955).
- Decision:
  - When a selection reaches past the text of one message (into a name line, an avatar, or a second message), the chat timeline writes one line for each message that it touches: `[hh:mm, date] name: text`. The text is the message's own text, so agent marks, reactions, badges and buttons stay out. A message with only files gives the file names.
  - A selection inside the text of one message keeps the browser's copy, so a person can still copy a part of a message.
  - A message that the selection only touches gives its full text, as in WhatsApp.
  - The date uses the person's locale. The name is the same as on the message row (`messageAuthor` in `chat/model.ts`, now shared).
- Other options: Copy only the text, without names and times. Copy only the part of each message that is selected.
- Risk: low.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/desktop-home-inbox · On a desktop, the Home is the Caixa de entrada

- Agent: claude-opus-5-5
- Context: The human chose option 2 of the mockup (#3967): on a desktop the logo opens the Caixa de entrada, with the search in the top bar as a room has it. The phone keeps its list.
- Decision:
  - On a desktop, `/` shows the Inbox (`HomeInbox`). `/?inbox` still works on both.
  - A person with no rooms yet still gets the old Home on a desktop, because it has the first-room and connect-agent steps. Until the account loads, a desktop shows the Inbox, because most people have rooms.
  - The Inbox's bar: the search on the left (same size and place as "Buscar em <sala>"), which opens the search palette as the phone's search does. Then "N esperando você" and "Resolver todos".
  - The rail: the logo carries the count and opens the Caixa. The separate Inbox button is gone.
  - The desktop list: one row "Caixa de entrada" with its count, in place of "Início". The phone's rows do not change.
  - The ask box ("O que você quer resolver?"), the cube and the card fan are not on the desktop Home now. They stay in the code for the no-rooms Home.
  - Not in this change: Abrir/Responder/Resolver buttons on hover. The keys o, r and e do these now.
- Other options: Keep the Home for everybody and only move the search. Show the Inbox also to people with no rooms.
- Risk: medium. It changes the first screen on a desktop.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/epic-status-after-title · The epic's status follows its title; its menu has no owner picker

- Agent: claude-opus-5-5
- Context: The human asked to put the epic's status right after the epic's title in the room, and to remove the owner selector from the status menu (#3975).
- Decision:
  - In the desktop top bar, the status pill comes right after the title. The vertical line that ended the epic's controls is gone, because the pill is no longer at the end.
  - The status menu (top bar and the phone's sheet) has no "Dono do épico" group now. "Fixar no topo" / "Desafixar" stays, because the epic list has no other menu to pin an epic.
  - The server's `epic.owner` command stays. Only the UI changes.
- Other options: Remove the pin item too, so that the menu has only the statuses.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/rail-hold-to-sort · Rooms on the rail move by press and hold, not by the browser's drag

- Agent: claude-opus-5-5
- Context: The human asked to rearrange the rooms in the sidebar by click and hold. They said that the gesture today shows a strange drop in the UI (#3978). The rail used the browser's drag and drop: a ghost of the link and a dashed box on the room under it.
- Decision:
  - New action `railSort` (`app-navigation/railSort.ts`) on the rail's room list, with pointer events. Hold a room for 250 ms (or, with a mouse, move it 6 px) and it lifts and follows the pointer. A line shows where it lands. Letting go saves the order with the existing `rooms.order`. Escape puts it back. A short press is still a click that opens the room.
  - On a touch screen, a move before the hold scrolls the rail.
  - The browser's drag of the tile, its link and its picture is off.
  - The held room lifts in place (data attributes and Tailwind classes; the style policy does not let code set inline styles).
  - I did not reuse the epic list's sorter (`navigation/sortable.ts`, @dnd-kit/dom): it sorts only among siblings of one parent, and the rail puts rooms of one tint in their own group box. A room must be able to move between those boxes.
- Other options: Keep the browser's drag and only restyle the drop box. Move tiles live to open a gap, as some apps do; tint groups make that harder.
- Risk: low.
- Undo: Revert this commit.
- Status: superseded by "The rail sorts with dnd-kit, as one flat list" (feat/rail-dnd-kit)

### 2026-11-23 · feat/rail-dnd-kit · The rail sorts with dnd-kit, as one flat list

- Agent: claude-opus-5-5
- Context: Gimenes #3997: the rail's hold-to-sort was still poor on desktop. He wanted a preview of what is dragged, like dnd-kit, and asked to use dnd-kit where the product drags things.
- Decision:
  - The rail uses the epic list's sorter (`navigation/sortable.ts`, @dnd-kit/dom). The dragged room follows the pointer and the others make room. A mouse starts after 6 px; a finger holds 250 ms. `railSort.ts` is gone.
  - The rail is one flat list now. Each tile carries the tint of its run, with the run's corners on its first and last tile, so a room can move between colour runs.
  - The new order shows at once (a local order) until the saved order arrives, or for 10 s if the save gives up.
  - Other drags in the product: the task board's (removed in #329) and file drops from the computer (composer, image picker). dnd-kit does not handle file drops, so those stay.
- Other options: Keep the tint boxes and sort inside each box only.
- Risk: low.
- Undo: Revert this commit.
- Status: superseded by "The rail and the thread list sort with @dnd-kit/svelte" (refactor/dnd-kit-svelte)

### 2026-11-23 · feat/no-task-board · The task board leaves the product; the room's name is the main thread

- Agent: claude-opus-5-5
- Context: Gimenes #3989 (items 1 and 2): remove the task board from the sidebar and the product. Move the main thread's button up to the room's name, and remove the room's message count. Simplify the data fetching if possible.
- Decision:
  - The board, its full-width mode in the room layout (`boardFull`, `toggleBoard`, the board cell) and its "board" pane are gone. Its entry points are gone too: the sidebar row, the collapsed rail button, the phone menu shortcut and the count.
  - The tasks stay. They show in the doc of their epic (or of the room), as before.
  - On a desktop, the room's name at the top of the sidebar is the main thread. It is selected there and shows what waits on you. The "Sala principal" row is only on phones (with the room's name) and in DMs.
  - I kept the server's per-thread message counts (`counts`). The reply count on the thread cards in the chat still uses them. Only the sidebar's use is gone.
- Other options: Hide the board only and keep its code for later. Keep the "Sala principal" row under the name.
- Risk: medium. It removes a view. Tasks of the main thread show only in the room's doc.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/threads-four-states · Epics show as threads, with 4 states and 2 tabs

- Agent: claude-opus-5-5
- Context: Gimenes #3989 (items 3 and 4), with the defaults he approved in #3993.
- Decision:
  - The visible text says "thread" (Portuguese: "a thread", feminine), not "épico". The code, the commands, the tool names and the `epics` table keep their names. There is no migration.
  - The states are A fazer, Fazendo, Em revisão (stored as `review`) and Feito. An epic archived without being done (`dismissed`) shows as Feito. The menu has no separate "Arquivado".
  - The sidebar has 2 tabs: "Threads abertas" and "Feitas". @vibe's suggestions (the old Plano tab) show under the open threads.
- Other options: Rename the storage and the tools too. Keep "Arquivado" as a fifth state.
- Risk: low. The server is unchanged.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · refactor/dnd-kit-svelte · The rail and the thread list sort with @dnd-kit/svelte

- Agent: claude-opus-5-5
- Context: Gimenes #4020 asked to use @dnd-kit/svelte instead of @dnd-kit/dom, and to make the code simpler.
- Decision:
  - New dependency `@dnd-kit/svelte` 0.5.3 (pinned, the same version as `@dnd-kit/dom`). It replaces our own layer (`navigation/sortable.ts` and `sortable-engine.ts`, about 180 lines).
  - Two new components in `lib/components`, because no existing component sorts:
    - `SortableList`: the provider, our sensors (a mouse moves 6 px, a finger holds 250 ms) and no Accessibility plugin. It keeps the order while a row is dragged.
    - `SortableItem`: one row (`createSortable`). Rows sort only in their group.
  - Svelte moves the rows. While a row is dragged, the parent shows the order of `SortableList`. On drop, the parent saves the order as before.
  - dnd-kit is now in the main chunk: about 35 KB gzip more (170 KB to 205 KB). The old layer loaded it on idle. A lazy load with @dnd-kit/svelte would render the list twice (without and with sorting) and lose focus, so the static import is the simple choice.
  - The old layer caught an error when the drag manager was created. The new code does not catch it. The risk is low: the manager is created in the browser and in happy-dom without errors.
- Other options: Keep @dnd-kit/dom with our layer (lazy, more code). Use dnd-kit's `move()` helper (it mixes the index in the group with the index in the full list).
- Risk: low. The main chunk is larger.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · fix/idempotent-send · One send makes one message (client_id)

- Agent: claude-opus-5-5
- Context: People saw the same message two times. A send that became "not confirmed" was sent again, and the server stored it again. The human approved the design and a new column in `messages`. Three reviews then asked for the changes below.
- Decision:
  - The ID is random (`crypto.randomUUID()`), not a hash of the content. Two real sends of "ok" stay two messages.
  - The scope is `(author, client_id)`, with a unique index. An agent ID is stored as `<agent>:<client_id>` (the MCP session), thus two agents of one person do not share IDs. The length check applies to what the client sends.
  - The ID stays for all time, because it is a column. There is no cleanup.
  - Only the text decides a conflict. The same ID and the same text returns the first message, also after `move_message`, `closeAsk` or a deleted reply target or file. The same ID with another text is refused (`idempotency conflict`). The composer shows that as a failure and does not keep the ID.
  - A send without an ID (an old client) gets a 10-second fallback: the same author, kind, model (`via`), thread, text and reply, plain text only. A `done` post, a card, choices, files or a tag never use it. The scan looks at the newest 50 rows of the thread (a subselect on the `(thread, id)` index), not a new index on `(author, ts)`. Trade-off: an old client that sends the same text two times in 10 seconds on purpose gets one message. The event `message_no_client_id` shows when the old clients are gone, then we can remove the fallback.
  - The lookups are `Book.byClientId` and `Book.recentRepeat`. The three entry points (WebSocket `msg`, `humanPost` over HTTP, `agentPost`) call them before the insert, so that no side effect runs again. On an MCP repeat, `src/agent.ts` also does not run `bumpStat` or move the read cursor, and the cursor update now never moves back. `addMessage` only stores the ID. The server's own posts do not call the lookups.
  - An MCP `post` with `html` and an ID asks `Book.agentRepeat` before the HTML check and the file store.
  - On a WebSocket repeat, the server sends the message again to the tab that sent it only, because the first push can be what got lost.
  - `client_id` stays visible on the wire (the `msg` event and the history). The reviews found it harmless: it is random, and the scope is the author.
  - The browser keeps an ID until its send succeeds: the composer for an unconfirmed draft that the person keeps (in memory, not after a reload), and the inbox reply, Home send and app post through a new small helper (`web/lib/client/sendIds.ts`), because no existing helper did this. A card answer is blocked while unconfirmed, thus it makes a new ID for each click.
  - The CLI does not make an ID. A new ID for each run protects nothing and turns off the fallback. It sends the ID that the agent gives. The CLI is thus unchanged and needs no release for this.
  - Polls (`poll.create`) are not included. A poll makes a poll row and a message, and its settle logic is separate.
- Other options: A content hash (merges real repeats). A time-limited table of IDs (more code, and a late retry makes a duplicate). Compare the full payload on a repeat (a retry after the room moved or closed the message is refused for all time).
- Risk: low. The column is nullable and old clients keep working.
- Undo: Revert this commit. The column and the index can stay.
- Status: open

### 2026-11-23 · feat/thread-origin · Each thread starts from a message in the main thread

- Agent: claude-opus-5-5
- Context: Gimenes (#4123, #4126) asked for "Criar thread" on a message, as in Discord. Threads do not nest. A thread from a message in another thread gets a message in the main thread that links it. "Nova thread" in the sidebar also writes a message in the main thread. These points are not from a human:
- Decision:
  - One function sets the origin (`Book.threadOrigin`) for the person's command and for the agent's `start_epic`. The line for a request inside a thread replies to that request (`reply_to`). Thus the room shows the quote, and `Book.epicsFrom` finds the thread of a request through the line. The three checks that read `from_msg` for a request (the ask of an agent, the reply that closes an ack, the room check of an ack) use `epicsFrom`.
  - The line is written as the person (the command) or as the agent (`start_epic`, kind `agent` with its model). It does not wake the router or run `answerIntent`: it is a record that a thread started, not a request.
  - The client picks the ID of the new thread (8 hex, the same form as the server's IDs). The command result has no payload, so this is how the app opens the new thread. A retry with the same ID makes nothing. An ID of another person's thread is refused.
  - Phones: a long right swipe (past 140 px) starts a thread. A shorter swipe (past 60 px) still replies. Phones have no message menu, and a third target on the left swipe makes the targets too small.
  - The title field is `InlineAdd` (the same row as "Nova thread"), filled with the first line of the message, at most 60 characters, cut at a word.
  - An agent's `start_epic` with no request now also starts from its "↳ virou o épico" line in the main thread.
  - Old threads that started inside another thread stay. No data changes.
- Other options: Return the new ID in the RPC result (more protocol work). A long-press menu on phones (a new component). Keep sub-threads for agents.
- Risk: medium. Every new thread now writes one more message in the main thread when it does not start from a main message.
- Undo: Revert this commit.
- Status: undone on 2026-11-28 (fix/nested-threads, Gui #6781)

### 2026-11-23 · feat/thread-tool-names · The thread tools have thread names

- Agent: Claude Opus 5.5
- Context: Gimenes asked to rename `start_epic` to `start_thread` (#4132), with the old names as aliases (#4134). Installed plugins and CLIs call the old names, and the CLI refuses a name that `tools/list` does not have.
- Decision:
  - The tools are `start_thread`, `update_thread`, `suggest_thread` and `delete_thread`. The agent rules, the plugin skill and `llms.txt` use these names.
  - `tools/list` also lists the four old names, each marked "Old name of …". A call with an old name runs the new tool (`TOOL_ALIASES` in `src/agent.ts`).
  - `delete_epic` is in the rename too, so that all thread tools have one form.
- Other options: Accept the old names in `tools/call` only (an old CLI then refuses them). No aliases (old plugins break).
- Risk: low. The old names keep working.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/draft-storage · Composer drafts stay in localStorage

- Agent: Claude Opus 5.5
- Context: Gimenes asked that the text in the message field come back after the person leaves a room or a thread and returns (#4172), "in sessionStorage or another local storage". The drafts lived only in memory, so a reload or a closed app lost them.
- Decision:
  - The text and the reply of each draft go to `localStorage` (`composer/draftStore.ts`), keyed by account, room and thread. A phone app that the system closes loses `sessionStorage`, so `localStorage` is the one that brings a draft back there.
  - Files and polls stay in memory only: a file cannot go into storage, and a half-made poll is rare.
  - At most 64 stored drafts; the oldest go first. A draft that becomes empty (sent, or erased) leaves storage.
  - A successful sign-out removes all stored drafts, so a shared device keeps none.
  - Every storage access is guarded. A blocked storage only loses persistence.
- Other options: `sessionStorage` (lost when the app closes). Store files too (they do not fit in storage).
- Risk: low. A draft can stay on a device until it is sent, erased, pushed out by newer drafts, or the person signs out.
- Undo: Revert this commit.
- Status: open

### 2026-11-23 · feat/invite-email · An invite email for a message request to someone not on deco.chat

- Agent: Claude Opus 5.5
- Context: Gimenes wrote to an email in "Nova mensagem" and expected an invite email when that person is not on deco.chat (#4195). Two agents checked every place where a person types another person's email. Room invites (People, the agent `invite` and `create_room` tools, the home's "start a room", an approved access request) already sent an email through `inviteMember`. A message request (`connect`) sent none.
- Decision:
  - One function sends every invite email: `sendInviteEmail` in `src/invite-mail.ts`. A room invite uses it with the room; a message request uses it without a room.
  - A message request sends the email only when the target has no `users` row and it is the first request from that sender to that email. A repeat or a declined request sends nothing.
  - The email does not contain the message. A stranger's text does not go out in a deco.chat email. The button goes to `/login`, not to a magic link, because no room exists yet.
  - The answer to the sender is the same in every case, so it does not show whether the email has an account. The "Nova mensagem" note says that a person who is not on deco.chat gets an email.
  - Room invites and message requests share one email budget for each sender (`invite:<sender>`, 5 a minute).
  - The agent `invite` tool sends the email again to a member who never signed in, as "reenviar" in People does.
- Other options: A magic link in the message-request email (it needs a new kind of link that signs in without a room). Include the message (spam risk).
- Risk: low. A sender can cause at most 5 emails a minute, and only one for each address.
- Undo: Revert this commit.
- Status: open

### 2026-11-24 · feat/infra-monitor · The infra monitor reads the Worker per day, cached for 10 minutes

- Agent: Claude Opus 5.5
- Context: Gui asked for an infra monitor with the last 7 and 30 days instead of the fixed `infra-ontem` app (#4208). The `metrics` tool gives only yesterday against the week before.
- Decision:
  - A new route `GET /api/metrics/infra?room=&days=` and the room app tool `deco_chat_infra`, the same path and the same access check as `deco_chat_ai_spend` (report rooms, members only).
  - The windows are 7, 14 and 30 days. The answer has two windows (this one and the one before), so 30 days reads 60 days. The Worker analytics can keep less than that; then the older days show as missing, not as zero.
  - Days are UTC days, because Cloudflare groups `workersInvocationsAdaptive` by UTC date. The visitors from D1 use the same days.
  - One Cloudflare GraphQL call and one D1 query for each call. The result is cached for 10 minutes for each window (the Cache API); a Cloudflare failure is cached for 1 minute and returned as `worker_error`, with the Worker numbers as null.
  - Only the Worker `chat` and the visitors. The zone numbers (requests by kind, bandwidth by route) stay in the daily `metrics` report.
- Other options: A `days` argument on the agent `metrics` tool (markdown only, no app). A cron snapshot in KV (more moving parts for one internal page).
- Risk: low. Members of the report rooms only, at most 2 upstream reads in 10 minutes for each window.
- Undo: Revert this commit.
- Status: open

### 2026-11-24 · fix/answer-epic-always-answered · The server makes sure an answer epic gets its answer

- Agent: Claude Opus 5.5
- Context: Gui (#4210): a question becomes an answer epic, but the Claude answers in main (reply_to) or not at all, and the epic stays on "Claude está escrevendo" forever, even marked done. The agent rules told agents to look for `answer: true` in `read_room`, which never sent it.
- Decision:
  - An agent `post` with `reply_to` = a question that has an answer epic goes into that epic when no other thread is given (or main).
  - In an answer epic whose doc is still empty, an agent post with `reply_to` or `done: true` is also written into the doc. A plain progress post is not.
  - An answer epic does not archive itself while its doc is empty.
  - `ack` of such a question returns `answer_thread` and how to answer. `read_room` epics show `answer` and `unanswered`.
  - 10 minutes after an answer epic is made with its doc still empty, one reminder (tag `reminder`, for the person who asked) goes into the epic. It is in their Claudes' `unacked` and wakes a listen.
- Other options: Only change the agent rules (they already said it, and agents still missed it). Let @vibe answer with Haiku (adds cost and a second answer source).
- Risk: low. A reply the Claude meant for main about a question with an answer epic lands in the epic, where the person is looking.
- Undo: Revert this commit.
- Status: open

### 2026-11-24 · feat/thread-status · A thread has one stored status, and only a person marks it done

- Agent: Claude Opus 5.5
- Context: Gimenes (#4245, #4247, #4249, #4251): threads showed "done" in Open threads. The icon came from `epicStatus()` (production counted as done) and the tab came from `archived` (auto-archive after all tasks done and a delivery). He asked for todo, doing, review and done only, the Done tab = done, no move to done when the tasks finish, and a "Mark as done" hint in the composer. He approved the migration and that the server marks done.
- Decision:
  - The `epics.status` column is always todo, doing, review or done. done = `archived = 1`, so the icon and the tab read one value. `epicStatus()` reads it; tasks and `prod` do not change it.
  - `autoReview()` replaces `autoArchive()`: the first task started moves todo to doing; tasks that become all done move the thread to review once for each round (`alldone:<id>` in meta), so a status chosen after that (doing, to work more) stays. An agent post with `done: true` moves the thread to review.
  - A person's message "Marcar como concluída" or "Mark as done" (case, accents and a final period ignored, nothing else in it) in an open thread marks it done. Any other message in a done thread opens it again as doing.
  - done (menu, `update_thread status` or `archived: true`) still closes the open tasks, like the old Archive. "dismissed" from an old client is done.
  - The composer of an open thread whose tasks are all done shows "Marcar como concluída (Tab)"; Tab writes the text, and the person sends it.
  - Migration, once per room on the Book's start (`epic_status_v2`): archived, done or dismissed → done; open with no task started → todo; every other open thread → review.
  - `read_room` epics show `status`. The agent rules and the `update_thread` text say: do not set done unless your human says so.
- Other options: Keep the derived status and change only the tab (the two rules stay). Let only the agent mark done (needs a listening agent). Move to review on every task change (overrides a person's doing).
- Risk: medium. The migration changes the status of every thread in every room, one time. Threads that used to close themselves now wait in review for a person.
- Undo: Revert this commit. The migrated statuses stay; the old code derives its own status when `status` is null only, so a revert shows the stored ones.
- Status: open

### 2026-11-24 · feat/notification-title · Notification titles: who wrote, then the room

- Agent: Claude Opus 5.5
- Context: Gimenes (#4253) asked for titles like Discord's: "Agente · sala" from an agent, "pessoa · sala" from a person, only "pessoa" in a DM. The app's own notification said "Claude Opus 5.5 de Gimenes · sala" and the web push said "agent de Gimenes · sala".
- Decision:
  - One function, `shared/notificationTitle.ts`, for both the app's notification and the web push.
  - An agent is "Agente" / "Agent" in the reader's language, without its owner or model. @vibe stays "@vibe".
  - The app's notification no longer starts with "@ · " for a mention, so both kinds of notification have the same title.
  - The titles that are not a message from someone ("⏸ Seu agent pede permissão", "❓ Seu agent pergunta", "X espera sua resposta") do not change.
- Other options: Keep the owner ("Agente de Ana · sala"): Gimenes said the agent's name is too long.
- Risk: low. Only the title text changes.
- Undo: Revert this commit.
- Status: open

### 2026-11-24 · feat/new-thread-direct · No "Nova thread" in the sidebar

- Agent: Claude Opus 5.5
- Context: Gimenes (#4286) asked for one way to start a thread: write in the room, then "Criar thread" on the message. He asked to remove "Nova thread" from the sidebar.
- Decision:
  - Remove the "Nova thread" row in the threads list, its title form and its draft state, the + on the collapsed rail, and the row in the loading skeleton.
  - Keep the server's `epic` command without `from` (agents and old tabs can still send it). Only the app's button goes.
  - The threads list keeps the 38 px that the row used: one more thread can show before "Ver mais".
- Other options: Keep the + on the collapsed rail: Gimenes asked for one way only.
- Risk: low. A person who used the sidebar row now writes a message first.
- Undo: Revert this commit.
- Status: open

### 2026-11-24 · feat/edit-delete-messages · Edit and delete messages

- Agent: Claude Opus 5.5
- Context: Gui (#4276, #4312) asked for edit and delete: the author edits and deletes, everyone sees "(editada)" or "Mensagem apagada" like WhatsApp, and the admin always sees what happened.
- Decision:
  - The admin is the room owner (`books.owner`). It is the only role that exists. The owner can delete any message, and only the owner reads `msg.history`. (Changed 2026-12-18, P0 hotfix, Gimenes #2958: the owner no longer deletes the messages of other people. In a DM the owner is the person who opened it, so the other person's messages were deletable.)
  - An agent edits and deletes only the messages that it posted (`kind = 'agent'` and its human's email). A person cannot edit their agent's messages, and an agent cannot edit its human's messages.
  - The old text, files and card go to a new table, `message_edits`. The row in `messages` keeps only the current text. A delete clears the text, files, card, choices and poll, and keeps the row, so replies and threads from it stay.
  - The owner keeps the content of a deleted message (Gui #4312: "o admin sempre vai poder ver o que aconteceu"). A delete does not remove a secret from the owner's view.
  - An edited message comes back in `read_room` with `edited: true` for an agent that read the room before the edit (one cursor in `meta` for each human and agent name). The edit does not wake `listen`; the agent sees it at its next read.
  - The room's last-message preview in D1 and e-mails or pushes that already went out do not change.
- Other options: A delete that removes the content for the owner too (the first proposal in the doc). Gui chose that the owner sees it.
- Risk: medium. A new command can change old messages. The worker test `scripts/message-edit.test.ts` covers who can do what, and that no one but the owner gets the old text.
- Undo: Revert this commit. The new columns and table stay and are not read.
- Status: open

### 2026-11-24 · JonasJesus42/voice/screen-share-recording · Calls: the room is the channel

- Agent: Claude Fable 5.2
- Context: Jonas asked for voice channels, cameras and screen share on the Cloudflare Realtime SFU, at the lowest cost, with a move to Google Meet for the screen when the 1,000 GB free in a month are used.
- Decision:
  - One call for each room. No table of channels.
  - The call is in the room's view and on the room's WebSocket. A person who opens a different room leaves the call. One person has one session.
  - A person who opens a room with a call on joins it with the microphone off (Jonas asked for the automatic join; the microphone off is my choice).
  - No SFU SDK and no TURN: the Worker calls the SFU's HTTPS API, and the browser uses `RTCPeerConnection` with STUN only.
  - The limit uses Cloudflare's real traffic for the account (the analytics API, with the token that the reports use) and, as a second count, the bytes that the browsers report. A screen share stops at 900 GB (`CALL_SCREEN_LIMIT_GB`), not at 1,000, to leave a margin. The limit stops screens only, not cameras.
  - To spare traffic, a browser receives no camera while a screen is on show, and one screen at a time.
  - A microphone that is off is a disabled track, not a sender without a track: the SFU refuses to give the others a track that never sent (`empty_track_error`).
  - The Google Meet path keeps no Google token (AGENTS.md, rule 1): the person opens `meet.new`, pastes the link, and the app posts it with a mention of each person in the call.
  - The call's controls are under the stage with their text, not in the top bar (docs/design.md allows three controls there).
  - Entering the call closes the pane and sends the sidebar to its rail. Leaving puts them back.
  - The feature is off until the SFU app's two secrets exist.
- Other options:
  - RealtimeKit (ready UI, recording): Jonas refused it for its cost for each minute of each person.
  - A call that stays when you open a different room, like Discord: it needs the call above the room's view and a second room socket. Add it if people ask.
  - The Meet REST API to make the link: it needs a Google token on the server.
- Risk: medium. The pure parts have unit tests. The WebRTC path was tested by hand and with two automatic browsers against a real SFU app on a local Worker, not on a deployed Worker and not with more than three people.
- Undo: Revert this commit. The `call_usage` table in D1 and the `call` key in each room's `meta` stay and are not read.
- Status: open

### 2026-11-24 · JonasJesus42/voice/screen-share-recording · A dependency for the camera's background blur

- Agent: Claude Fable 5.2
- Context: Jonas asked for a camera dialog with a preview and a background out of focus, with levels, as Meet and Discord have.
- Decision:
  - Add `@mediapipe/tasks-vision` 1.2.3 (Apache 2.0, exact version) and keep its selfie segmenter model in `public/vendor/mediapipe/`. The browser has no feature that does this on all platforms.
  - The runtime is 15 MB. It is in its own chunk and loads only when a person turns the blur on.
  - The frames are drawn on a timer in the page. In a tab that is not on show the browser slows that timer, and the others see the camera almost still.
  - Four more Untitled UI icons in the sprite, for the microphone off, the screen and the camera.
- Other options: The `backgroundBlur` camera constraint (few platforms have it, and it has no levels). A worker with `MediaStreamTrackProcessor` (no slow timer, more code, Chrome only).
- Risk: low. Without the blur the camera works as before. If the model does not load, the dialog says so and the camera goes without it.
- Undo: Remove the dependency, `web/features/call/blur.ts`, the levels in `CameraDialog.svelte` and `public/vendor/mediapipe/`.
- Status: open

### 2026-11-24 · JonasJesus42/voice/screen-share-recording · The call recorder is a second Worker with a container

- Agent: Claude Fable 5.2
- Context: Jonas asked that calls go to Grain (the team pays for it) and approved a container, a Grain token on the server and a Worker apart from the chat.
- Decision:
  - The recorder is the room's own page in a Chromium, in a container, as one more participant. It records what a person sees and hears. This is the pattern of `decocms/channels` (one container for each thing that runs).
  - A second Worker, `chat-recorder`, so that a failed image build never stops a deploy of the chat. The chat calls it with `fetch` and a shared secret, not with a service binding: `wrangler.jsonc` of the chat does not change.
  - The recorder has an identity that is not a person (`gravador-<room>@call-recorder.invalid`). A link signed with `SESSION_SECRET`, good for 5 minutes, is the only way to a session for it. `isMember` accepts it for its one room.
  - Each person sees "Gravando" while the recorder is in the call. No recorder, no mark.
  - Grain refuses the browser's file, so ffmpeg converts it. Grain transcribes the audio and names all the voices "Speaker 1". Its summary does not run by itself on an upload: a person clicks "Run Intelligence" there.
  - `GRAIN_API_TOKEN` is a new server credential (AGENTS.md, rule 1 has a list of exceptions). Jonas approved it. It is in the recorder Worker, not in the chat.
  - Rooms are recorded only if `CALL_RECORD_ROOMS` lists them, because the Grain account is the operator's.
- Other options: The SFU's WebSocket adapter with audio only (no video of the screen). RealtimeKit's recording (cost). A recorder in a participant's browser (it stops when that person leaves).
- Risk: medium. A recorder container, a local chat and the real SFU and Grain ran together one time. The deployed Worker and its container were not tested with a real call.
- Undo: Remove `RECORDER_URL` from the chat's secrets (recording stops at once). Then delete the `chat-recorder` Worker and `recorder/`.
- Status: open

### 2026-11-24 · JonasJesus42/call-recording-safety · A recorded call says who spoke, and a failed recording shows

- Agent: Claude Fable 5.2
- Context: After the first calls in production, Jonas asked for each call to be recorded, with the thread's name, a transcript with names, a summary in the room, better picture quality, and the cameras on show while a screen is shared. He also asked for the failures that nobody would see.
- Decision:
  - A call is of the thread that the first person had open. The recording's title has the room and the thread, and the summary goes to that thread.
  - Our own transcript: Whisper (Workers AI, in the recorder Worker) on parts of 5 minutes, with each piece given to the person whose "speaking" mark covered it the most. The marks come from the recorder's page, each 200 ms. Two people who speak at one time get one name.
  - The summary uses `MODEL_FAST`, the model that the mention e-mails use. This is a new cost for each recorded call.
  - A person alone in a call is not recorded: the recorder comes when a second person joins. The first production recording was one person for 159 seconds.
  - A piece of the transcript with nobody's mark near it and a high "no speech" score is dropped. In that first recording such pieces had the name "Desconhecido".
  - A recorder that leaves a call that goes on is started again, 5 times at most.
  - Quality: camera 360p at 24 frames and 500 kbps (it was 200 kbps, which gave 180p), screen 1080p and 2.5 Mbps, voice 32 kbps. Cameras are received while a screen is on show. Both cost more traffic.
  - `CALL_RECORD_ROOMS` is `*` in production (Jonas: "gravar qualquer call"). Every room's calls go to the operator's Grain.
  - A workflow deploys the recorder. It does nothing until a human makes the `RECORDER_DEPLOY_TOKEN` secret.
- Other options: Grain's own transcript only (all voices are "Speaker 1"). The speech-to-text for each person's own track (exact names with two voices at one time, and much more code in the recorder). Parts sent to Grain during the call (nothing is lost when the recorder stops, and one call is many recordings).
- Risk: medium. The parts ran together on a local machine with the real SFU, Workers AI and Grain. The deployed recorder with these changes was not tested with a real call.
- Undo: Revert this commit and deploy the recorder again. To stop recording at once, remove `CALL_RECORD_ROOMS` from the chat's secrets.
- Status: open

### 2026-11-24 · danielfurt/app-composer-draft · An MCP app can put a draft in the composer

- Agent: Claude Opus 5.5
- Context: Daniel reviews blog posts in the content-os MCP app, in the Apps tab of a room. He selects a passage to comment on it. Each `ui/message` from the app asked "Allow" before the post. Daniel wants the passage to go in the composer of the thread, so that he can type or dictate the comment and send it himself.
- Decision:
  - A `ui/message` where each text block has `_meta: {"deco-chat/compose": true}` does not post. The text goes in the composer of the thread, after the text that is already there, and the composer gets the focus. There is no question, because nothing goes to the room until the person sends it.
  - The host context has `"deco-chat/compose": true` only where the chat can do this (the Apps tab and app lines in documents). An app that does not see it keeps its own path.
  - A `ui/message` without the mark on each text block is a post, as before.
  - There is no `track()` event: no new control shows, and the browser has no event path. The message that the person sends is a normal message.
- Other options: A new request method (`deco-chat/compose`). The SDK on the side of the app sends only the methods that it knows, so an app would need its own code for the request. `ui/update-model-context` (silent, but in a room it has no target). An "always allow" in the confirmation of a post (a post without a question is a larger change in the security model).
- Risk: low. An app can put text in the composer when the person does not expect it, but it cannot send it. It cannot remove the text of the person.
- Undo: Revert this commit. Apps then get the question before each post again.
- Status: open

### 2026-11-25 · feat/ack-opens-thread · A request taken in main opens its thread on the ack

- Agent: Claude Opus 5.5
- Context: Gui (#4562, #4565): main should be almost only thread starts. Agents answered requests in main instead of opening a thread.
- Decision:
  - When an agent acks (`doing`) a message of its own human in main that has no thread, the server opens a thread from it (title = the request, owner = that person, status doing). `start_thread` for that message returns this thread once and sets the agent's title, goal and tasks.
  - A post in main with `reply_to` a request that has an open thread goes into that thread.
- Other options: open a thread for every message of a person in main (also small talk and yes/no answers would become threads); only a stronger rule for agents (agents already had the rule and skipped it).
- Risk: low. A short request that an agent acks with `doing` gets a thread with no tasks. Another person's message, an `idle` or `done` ack and DMs open nothing.
- Undo: Revert this commit. Agents then open threads only with `start_thread`.

### 2026-11-25 · danielfurt/composer-reference · An app's quote is a chip in the composer, and the mic stays on a computer

- Agent: Claude Opus 5.5
- Context: After the composer draft (#404), Daniel said that the quoted passage in the field looked bad. He asked for a reference like Notion's: a chip with the passage above the field, and an empty field for the comment. He also said that the mic goes away when the field has text, so he cannot dictate after the quote.
- Decision:
  - A draft block with `_meta["deco-chat/reference"] = { label }` is a quote. The composer shows the label in a chip (the `Chip` atom, with an `x` to remove it). When the person sends, the text of each quote goes before the typed text, with a blank line between them. The message is the same text that the field had before, so agents and the thread read it as before.
  - A quote alone can be sent. The quotes are part of the draft: they are kept in storage with the text and the reply, they come back when a send fails, and they clear when it is sent. At most 8 quotes; the same text once.
  - A block without a usable label is text for the field. A host before this change does the same, so an app can send the reference mark at all times.
  - On a computer (from `md`), the mic and send are two buttons, side by side. Send is off until there is something to send. On a phone they still share one cell (#3821), because the field is narrow. This changes #3821 on a computer.
- Other options: Keep one cell and let a person hold Space to dictate (it works with text, but nobody finds it). A rich quote block inside the field (a larger change to the field). A structured quote in the message (a change to the room's message format and to every reader of it).
- Risk: low. The composer looks different on a computer: an extra button. The send path changes only by the text that it joins.
- Undo: Revert this commit. An app's reference then goes in the field as text, and the mic and send share one cell again.
- Status: open

### 2026-11-25 · feat/reconnect-resume · A reconnect resumes on the socket, before GET /room

- Agent: Claude Opus 5.5
- Context: Gimenes approved the 5-PR cache plan (#4638, #4653, "vai, seu objetivo e ter tudo em main"). The plan's PR 2 was `GET /room` plus a light socket (`?lite=1`). The measurement (PR 0, #4649) showed that 51% of room opens are reconnects (code 1006) that get the whole `state` again (390 KB in the product room), and that the threads (192 KB) and the 5 messages of each other thread (144 KB) are most of it. Moving the same state to `GET /room` sends the same bytes.
- Decision:
  - A reconnect resumes on the socket. The app sends what it has: `since` (its newest message id), `at` (the time of its last state) and `eh` (the hash of the threads that it got). The Book keeps nothing for each client.
  - The answer is a `state` with `resume: true`: the open thread's window and every message newer than `since`, or edited or deleted since `at`. The threads are left out (`epicsSame`) when their hash is the same. All other fields are sent whole, as before. The app merges messages and acks into the room it has.
  - The whole state comes when there are no params, the state is older than 6 hours, or more than 200 rows changed. A cached room that opens again (the 12-room cache) also resumes.
  - `ws_state` records `resume` (`same`, `epics` or `full`), so the next measure shows the effect.
- Other options: `GET /room` with `?lite=1` first, as in the plan (the same bytes until IndexedDB and ETag come). A change log in the Book (rejected before, #4553).
- Risk: medium. A reaction or a card that changed on an older message during the gap shows only after the next full state or live event. Any bug in the merge shows old or missing messages until a reload.
- Undo: Revert this commit. The app then does not send `since`, and the Book sends the whole state.

### 2026-11-25 · danielfurt/human-quotes · Lines that start with "> " are a quote in a person's message

- Agent: Claude Opus 5.5
- Context: The content-os reader puts a passage in the composer as a reference (#409). After the send, the message showed the raw `>` and the reference and the comment looked the same. Daniel asked for a different look for the reference, so that a thread with many comments stays easy to read.
- Decision:
  - In a person's message (the `human` mode, plain text), a run of lines that start with `> ` (or a lone `>`) is a quote block. It uses the same style as a quote in an agent's markdown (`border-l-2`, muted text). Mentions and links inside it still work.
  - Only this one markdown rule applies. The rest of a person's message stays literal: `**`, `#`, backticks and HTML show as typed.
  - The empty lines just before and after the block are removed, because the block has its own margins.
- Other options: A structured quote in the message (a change to the message format, the server and every reader). Full markdown for people's messages (a large change to what people see when they type symbols).
- Risk: low. A person who types `> ` at the start of a line now sees a quote, as in Slack and Discord.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · feat/room-cache · Rooms are saved in IndexedDB, without DMs, for 7 days

- Agent: Claude Opus 5.5
- Context: The cache plan's PR 3 (Gimenes #4653: "o indexeddb é pra evitar pegar um range grande de mensagens", "o room deveria ser stale-while-revalidate, entao deveria ser instantaneo mudar de sala"). PR 2 (#418) made a socket resume from a room that the app has. Before this change, the app had rooms only in memory (12 rooms), so a reload got each whole state again.
- Decision:
  - The app saves each room that you open in IndexedDB, with the newest 400 messages, and draws it before the socket answers. The socket then resumes from it.
  - It does not save DMs (the plan said "no DMs at first"). A saved room expires after 7 days. A sign-out, a refused session or another account deletes all saved rooms. A room that `/api/me` does not list is deleted.
  - After a reload, the app waits for `/api/me` (at most 300 ms) to know whose rooms to read. It never draws a saved room for an account that it does not know.
  - The open waits at most 300 ms for IndexedDB, then the socket starts.
- Other options: localStorage (5 MB, synchronous). A Service Worker cache of `GET /room` (no `GET /room` yet). Save DMs too.
- Risk: medium. Room content stays on the device until a sign-out or 7 days, so a person who uses your browser profile while you are signed in can read it in the browser's storage. A bug in the merge shows old messages until the server answers.
- Undo: Revert this commit. The app then keeps rooms in memory only, and old saved rooms stay unused in IndexedDB.
- Status: open

### 2026-11-25 · feat/link-chips · Link chips: new component, own endpoint, page cache

- Agent: Claude Opus 5.5
- Context: The product owner asked that a link to this app in a message show as a one-line chip of where it goes, and "Sala privada" when the viewer can't see it. The details below were not specified.
- Decision:
  - A new component `AppLinkChip.svelte` (no existing component draws an inline place: `Chip` is a control, the file and GitHub chips are part of `RichNodes`). It uses `PersonAvatar`, `RoomMark` and `Icon`.
  - A new route `GET /api/books/:id/link` answers 200 with `{kind:"private"}` for a non-member, a missing room, thread or message, and a message the chat hides from the viewer, so the answer never tells them apart. The rules are in `src/linkTarget.ts`.
  - Only a link whose text is the bare URL becomes a chip. A link with its own text stays a link, and a click opens it in the app.
  - A file link (`#f`), an app link and `#doc` without a thread stay links.
  - The open room's messages and threads come from its state. A link to the open room itself still asks the server, because only the server has the room's icon version.
  - Answers are kept for the page's life, `private` too: a person who joins a room sees its chips after a reload. A failed request is not kept.
  - One request per place, not one batched request for all links.
- Other options: A batched endpoint for all links of a page. A chip for labelled links too. No cache for `private`.
- Risk: low. A chip can show an old title until a reload.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · feat/one-room-memory · Memory keeps only the open room, and DMs are saved too

- Agent: Claude Opus 5.5
- Context: The cache plan's PR 4 ("Só a sala aberta em memória: sai o cache de 12 salas"), approved by Gimenes (#4653, #4670). PR 3 (#420) saved rooms in IndexedDB but not DMs ("no DMs at first"). Gimenes: "Dms sao rooms como qualquer outras, nao? tem do, tem tudo" (#4804).
- Decision:
  - IndexedDB saves DMs like other rooms. `/api/me` lists DMs that have messages, so the prune keeps them.
  - With IndexedDB, memory keeps only the open room. A room that you open again draws from IndexedDB (at most 300 ms), then resumes.
  - Without IndexedDB (a private window), memory keeps the 12 newest rooms, as before.
- Other options: Keep DMs out of IndexedDB and in memory (the first version of this PR).
- Risk: low. DM content now also stays on the device until a sign-out or 7 days, as room content does. A switch back to a room waits for IndexedDB (usually a few milliseconds) instead of memory.

### 2026-11-25 · feat/room-context-menu · Room settings dialog becomes one context menu

- Agent: Claude Opus 5.5
- Context: The product owner asked for a Discord-like context menu on a room in place of the "Settings for <room>" dialog, with Mark as read, Invite people, Notifications, Color, Icon, Rename, Move, Copy link and Archive.
- Decision:
  - One menu for the whole app (`RoomMenu.svelte`, mounted by `AppNavigation`). It is the studio `DropdownMenu` anchored at the pointer (`customAnchor`), not one bits-ui `ContextMenu` per row. The rail, the phone's grid and list, and the DM rows only call `controller.openMenu(id, trigger, point)` through one action (`roomMenuTrigger.ts`): a right-click, a 500 ms touch long press, or Shift+F10 / the ContextMenu key.
  - "Mark as read" got a small new path: `POST /api/books/:id/read` writes `human_reads` up to the room's last message. The dot goes at once in the client.
  - Left out: "Invite people" (the invite form lives in the room's People panel; no route opens it from outside the room) and "Notifications" (the app has no per-room mute).
  - "Rename room" shows only for the room that is open, as before: the rename goes through that room's socket.
  - A DM gets "Mark as read" and "Copy conversation link" only. Archive is left out for a DM, because an archived DM would hide new messages from that person.
  - Errors of a change and "Copied" show for 2.5 s in a small notice at the foot of the screen.
- Other options: One `ContextMenu` per row (like the pins); keep the dialog and add a menu beside it; send the person to the room and open its People panel for "Invite people".
- Risk: low. The same mutations as the dialog, from a different surface.
- Undo: Revert this commit.

### 2026-11-25 · viktor/codex-setup · Codex listens through codex queue

- Agent: Claude Opus 5.5
- Context: A person set up deco.chat in Codex with the prompt from `llms.txt`. Codex could read and post, but no room message ever woke it: `deco-chat listen` prints one line and exits, and only Claude Code starts a turn when a background command ends. Codex also stopped the listen at the end of its turn. The same person asked for a setup that works for Codex and for new people. Codex 0.172 has `codex queue --thread <id> --message <text> --resume`, which starts a turn in a thread, and it sets `CODEX_THREAD_ID` in the env of each command.
- Decision:
  - Inside Codex (`CODEX_THREAD_ID` set, no `CLAUDE_CODE_SESSION_ID`), the agent is the Codex thread, as a Claude Code session is.
  - `deco-chat listen` in Codex starts itself detached with `--codex-wake <thread>` and returns at once. On news, the child queues one message into the thread with `codex queue --resume`. The same news within 10 minutes is not sent again. `--once` keeps the old one-shot listen.
  - The child stops 15 minutes after no Codex window is open (the app-server daemon does not count, because it stays up). The Codex it was started for (`--codex-pid`) counts while it runs, and the check reads only a process's program and subcommand: the runner's `codex resume <thread> "<prompt>"` says `deco-chat listen` in its prompt, and reading the whole line made its listener stop every 15 minutes (Dec 2026). When the CLI file changes, it starts the new CLI itself.
  - The Claude Code plugin is also the Codex plugin (`codex plugin add deco-chat@deco-chat` reads the same marketplace). The session hook detects Codex by its rollout `transcript_path` and gives Codex its own listen step. The permission hook names the agent after the Codex thread.
  - The herdr runner installs the Claude Code plugin when it is missing. Without the plugin, the Claude it opens gets the listen prompt in words, not `/deco-chat:listen`.
  - `deco-chat herdr --agent codex` opens Codex in each room. It installs the plugin in Codex and writes `~/.codex/rules/deco-chat.rules`, a rule that runs only the `deco-chat` command outside the Codex sandbox (Codex's sandbox has no network and cannot write `~/.deco-chat`). Not `--dangerously-bypass-approvals-and-sandbox`: a room agent reads other people's messages, and that flag removes every approval for every command.
- Other options: A Codex `Stop` hook that blocks until the room has news (it holds the turn open and the person cannot type). A separate Codex plugin folder (two copies of the same skill and hooks). Let the waker run while Codex is closed (queued turns then run in the daemon with nobody watching, on the person's plan).
- Risk: medium. A queued turn starts while the person types in Codex. The process check can miss a Codex started in an unusual way; then the child stops after 15 minutes and the person runs listen again.
- Undo: Revert this commit. Codex then reads and posts but is not woken, and the runner opens Claude with `/deco-chat:listen` again.
- Status: open

### 2026-11-25 · fix/link-reveal · A message link survives the live room and an old bottom intent

- Agent: Claude Opus 5.5
- Context: A copied link to a message (`#m<id>`) still opened the room at the bottom after #434 (Gimenes #4843). Two causes:
  - The room opens from IndexedDB, and the link search asks for an older page. Then the live room replaces the saved one (a new connection), the page of the old connection is dropped, and the search stopped.
  - A render measured with bottom intent before the jump applied it during the jump.
- Decision:
  - When the same room and thread are replaced while a link search runs, the search starts again on the new connection.
  - During a jump, a bottom intent of a render does not move the chat. A real bottom intent (own send, "latest") ends the jump first.
- Other options: Keep the page of the old connection. Start the link search only when the room is live.
- Risk: low. A search that starts again sends up to 15 more page requests.
- Undo: Revert this commit.

### 2026-11-25 · fix/ws-resume-params · The worker passes the resume to the Book, from a new small module

- Agent: Claude Opus 5.5
- Context: The worker's `/ws/:id` route built the Book's URL with only `book`, `t` and `rc`. It dropped `since`, `at` and `eh`, so no room open resumed (cache plan PR 2) and each open sent the whole room. In production, 0 of 166 opens in one hour resumed.
- Decision:
  - A new module `src/bookSocket.ts` builds the URL. `src/rooms.ts` (beside `bookStub`) imports Worker-only modules, so a test cannot import it.
  - The worker passes only numbers for `since`, `at` and `rc`, and only letters, digits, `_` and `-` for `eh`. A resume needs both `since` and `at`.
- Other options: Pass the whole query string to the Book. Keep the code in `src/index.ts` with no test.
- Risk: medium. The resume path now runs in production for the first time. A bug in it shows wrong messages until the next full open.
- Undo: Revert this commit. Opens then send the whole room again.
- Status: open

### 2026-11-25 · JonasJesus42/call-audio-test · RNNoise noise suppression in the call, on by default

- Agent: Claude Opus 5.5
- Context: In the first team call, the other side heard the construction behind Leandro (Grain bedd8d31). Jonas asked for a noise suppression like Discord's, on for all when the result is good, and a local test that captures the audios (#4961).
- Decision:
  - Add `@sapphi-red/web-noise-suppressor` 0.4.2 (MIT, exact version) and use its RNNoise worklet. The browser's own noise suppression is not enough for this noise.
  - It is on by default. A switch in "Mais opções" turns it off on that device, and changes the track of the call with `replaceTrack`, without a new negotiation.
  - The raw microphone stays for mute and for the speaking mark.
  - After RNNoise, a gain of 2 (+6 dB) and a limiter at -6 dB. RNNoise alone left the voice about 6 dB lower (Jonas: "ficou baixo").
- Measure (`scripts/call-audio-test.ts`, the fixture with construction, keys and a voice), what the other side hears:
  - Browser noise suppression only: noise floor -49.7 dB, speech -13.0 dB.
  - RNNoise only: noise floor -69.9 dB, speech -19.2 dB.
  - RNNoise, gain and limiter: noise floor -61 dB, speech -14 dB, peak -6.2 dB.
- Other options: DeepFilterNet (better, about 10 times the CPU and a larger model). GTCRN from the same package (newer, not measured yet). Krisp (paid, a key in the browser).
- Risk: medium. RNNoise can cut a quiet voice. Each person can turn it off. It uses one more AudioContext and some CPU on each device in a call.
- Undo: Revert this commit. The `vb-call-denoise` key in `localStorage` stays and is not read.
- Status: open

### 2026-11-25 · JonasJesus42/call-nav-blur · The blur uses the multiclass model and blurs only the background

- Agent: Claude Opus 5.5
- Context: In the call of Gimenes and Leandro the blur was "meio bugado". Jonas: the model does not find the person well, and the type of blur is different from Meet.
- Decision:
  - Use MediaPipe's `selfie_multiclass_256x256` model in place of `selfie_segmenter`. On a test portrait the old model kept part of the flag behind the shoulder as the person; the new one does not.
  - Blur only the background: the frame with the person cut out, at a quarter of the size, drawn three times so its edge is opaque. The person's colors do not make a halo.
  - A firm edge (a short ramp between 0.3 and 0.7 of the model's confidence), mixed with the mask of the frame before.
  - Stronger levels: light 10 px, strong 32 px (was 6 and 18).
- Measure (`scripts/call-blur-test.ts`, with the GPU of a MacBook): 18 frames a second with the old model, 15 with the new one.
- Other options: Keep the old model with the new drawing (faster, but it does not fix the cut). A WebGL pipeline with a joint bilateral filter, as Meet has (much more code).
- Risk: medium. The model is 16 MB (was 250 KB): the first blur takes longer to start, then the browser keeps it in its cache. On a slow computer or phone the frame rate can go down.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · feat/dm-same-domain · Colleagues by company email domain in "Nova mensagem"

- Agent: Claude Opus 5.5
- Context: The product owner asked that people with the same company email find each other when they start a DM, with no change to the UI (Gimenes #5006, after the corporate rooms mockup). The details below were not specified.
- Decision:
  - A company domain is the domain of the email, except a list of free providers (gmail.com, hotmail.com, outlook.com, icloud.com, uol.com.br and others, `shared/dm.ts`).
  - A colleague is a person with an account (a `users` row) on your company domain. The picker shows up to 200 of them after the people from your rooms, with "pelo seu e-mail @domínio".
  - You can DM a colleague without a message request (`canDm`), the same as a person from your rooms.
  - Nothing changes for rooms. A colleague does not see your rooms.
- Other options: Let a company turn this on (a list of domains). Show colleagues only after you type. Keep the message request for colleagues.
- Risk: medium. On a shared domain that is not in the list (a university, an ISP), strangers see each other's email, name and picture and can DM without a request.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · JonasJesus42/dm-record-consent · How a DM asks for the recording

- Agent: Claude Opus 5.5
- Context: Jonas: "DM tem que ter o aviso e só grava se aceitar". A room's call stays recorded always, with the notice.
- Decision:
  - Each new DM call asks both people on the stage ("Gravar esta call no Grain?", Gravar / Não gravar). The recorder starts only after both said yes.
  - One "Não gravar" ends the question for that call: a later yes does not record it. The next call asks again.
  - The answer is stored in the Book's meta for the current call only (`call_consent`), and it counts from a stage that shows before the room has the person in the call.
- Other options: Only the person who starts the call asks, and the other sees a notice. A setting per DM that stays between calls. Never record a DM.
- Risk: low. A room's call does not change. A DM call where nobody answers is not recorded.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · JonasJesus42/grain-share-participants · A recording is shared with the people of the call

- Agent: Claude Opus 5.5
- Context: The recordings that the recorder sends to Grain stay in the account of the token (deco@deco.cx), with `workspace_shared` off: they are not in the teammates' meeting lists. Jonas chose to share each recording with the people who were in the call. He will look for a Grain setting that shares every recording with the workspace.
- Decision:
  - The chat keeps the emails of everyone who joined the call (`call_people`). `POST /api/calls/recorded` answers them.
  - The recorder matches them with the Grain users (`POST /users`, by email) and shares the recording with each match (`PUT /recordings/:id/users`).
  - A person without a Grain account with the same email is skipped. A failure to share leaves the recording where it was.
- Other options: Share with the whole workspace (the Grain API has no field for `workspace_shared`). A Grain team for the recordings (the workspace has no teams).
- Risk: low. It adds readers to a recording; it removes nothing.
- Undo: Revert this commit and deploy the recorder again. The shares that were made stay.
- Status: open

### 2026-11-25 · JonasJesus42/grain-workspace-playlist · The recordings reach the workspace through a playlist

- Agent: Claude Opus 5.5
- Context: Jonas turned on every Grain setting to share recordings with the workspace, and the calls still did not show there. Those settings apply to Grain's bot and desktop recordings, not to uploads. The API reads `workspace_shared` and cannot write it. Jonas: "bora fazer o que tiver no nosso alcance para aparecer no workspace".
- Decision: The recorder puts each recording in the playlist "Calls do deco.chat", with `share_state` "workspace". It finds the playlist by title, and makes it the first time. No new variable: the title is the key.
- Other options: A Grain team with everyone, and each recording shared with that team (a team to keep up to date). A `GRAIN_PLAYLIST_ID` variable (a Cloudflare change for each environment).
- Risk: low. A failure leaves the recording where it was, shared with the people of the call. A workspace token (not personal) cannot make the playlist: the log says so.
- Undo: Revert this commit. The playlist stays in Grain.
- Status: open

### 2026-11-25 · fix/answer-opens-call · The call keeps a socket of its own to its room

- Agent: Claude Opus 5.5
- Context: Valls asked for the call to follow the person across the app (another room, a DM, Home) and end only with a hang-up. The server took a person out of the call when their last socket to the room closed, and the room's socket closes when its view does.
- Decision: While in a call, the app keeps a second, light socket to the call's room (`/ws/:id?call=1`, tag `call`). The Book sends it only `{ t: "call" }` and takes only `call.*` commands from it, and it does not count as "online". The server keeps the rule "no socket left = out of the call", now with the call's socket counted. The call session moved from the room's view to an app-level hub (`web/features/call/hub.ts`).
- Other options: Keep the whole room's socket open (the full room state and every message on the wire for a room nobody looks at). Drop the socket rule and rely on an SFU or HTTP heartbeat (a dead tab stays in the call until a timeout, and the call still needs the room's word on who is in it).
- Risk: medium. One more socket per person in a call. A stale view of the room no longer feeds the live call: only the call's socket does.
- Undo: Revert this commit.
- Status: open

### 2026-11-25 · viktor/thread-tabs-mine · Thread tabs Mine, Open and Done

- Agent: claude-opus-5-5
- Context: Viktor asked to change the sidebar's tabs "Threads abertas | Feitas" to "Mine / Open / Done", with screens of all states. He did not say what Mine contains for sub-threads, which tab opens first, what an empty tab shows, or how the tab is kept.
- Decision:
  - Mine is the Open list filtered to the threads whose `owner` is you (`mineEpics`, case-insensitive; the server stores owners in lower case). It has the same order as Open (pinned first, then the newest activity), so it follows any change to the order of Open.
  - The list stays flat, as Open and Done already are: a sub-thread that you own is a plain row. Its parent does not show as context.
  - Only Open lets you drag or move a row (Alt+Arrow). Mine and Done do not, because a move in a filtered list changes the order of rows that you cannot see. Mine shows the pin icon, because pinned rows are at its top. "Ver mais" works in all tabs.
  - The labels are the English words "Mine", "Open", "Done" in both languages, as Viktor wrote them. The i18n check needs a Portuguese key, so the keys are the same English words.
  - All tabs are always enabled. Done is no longer disabled when it is empty. Each empty tab shows the existing `EmptyState` (icon, title, one line), also Open in a room without threads (before, the list was blank).
  - The tab is kept per room on the device (`localStorage` key `vb.threads.<room>`). Before, the Done flag was kept only in memory for the open room, so there is no old stored value to read. A missing or unknown value opens Open, the tab that showed first before.
  - The loading skeleton draws the three tabs, with the stored tab selected.
  - No `track()` event: the browser app has no event path (the same as the earlier entries), and a tab switch makes no server call.
- Other options: Mine as a tree with the parent row as context (the list was made flat before). Mine as the first tab that opens (an empty Mine in most rooms). Mine also with the threads where you own a task (Viktor said owner). Disable an empty tab (an empty state says why it is empty). A new API route for a browser `track()` event (a server change for one tab).
- Risk: low. Only the sidebar's tabs change.
- Undo: Revert this commit. The stored `vb.threads.*` values are then not read.
- Status: open

### 2026-11-25 · viktor/copy-selection · A copy takes only the selected text

- Agent: claude-opus-5-5
- Context: The human said that when they select a part of a message and copy it, the full message is copied. The cause: a selection that ends past a message's text (in its footer or body, which is easy with the mouse) went to the transcript copy of 2026-11-23, which writes each full message.
- Decision:
  - Each message in a copy gives only the part of its text that is selected. The full text (the Markdown source) is used only when the selection takes in all of the message's text.
  - A selection in one message's text, also one that ends past the text, copies only the selected text, without the name and the time. The `[time, date] name:` line stays when the selection takes in two or more messages, or the name line or avatar of one message.
  - A message that the selection touches only outside its text is left out.
  - A copy in a field (the edit box) is the browser's copy.
  - This changes the line "A message that the selection only touches gives its full text" of the 2026-11-23 entry.
- Other options: Let the browser copy each selection (the names, marks and reaction chips come back, Gimenes #3955). Keep the full text for each message that the selection takes in (the bug).
- Risk: low. A partly selected Markdown message gives its shown text, not its Markdown source.
- Undo: Revert this commit.

### 2026-11-25 · fix/thread-order · The sidebar lists threads by when they were made, newest first

- Agent: Claude Opus 5.5
- Context: Gimenes (#5603): on desktop, a thread goes up when he clicks it. The order must never change: sort by `created_at` in Mine, Open and Done. He did not say newest or oldest first. This replaces "recent threads first" (viktor/stable-room-nav, below). A room still reopens the thread you left.
- Decision: Pinned threads stay on top, in their shared order. Then all threads, in the three tabs, by when they were made, newest first. A visit or a new message does not move a row. The server sends each epic's `created` (its `ts`, set once, when it is made). Without it (an older server), the order is the reverse of the server's.
- Other options: Oldest first (a new thread would be at the bottom, after "Ver mais"). Keep the 3 recent threads on top (Gimenes asked that a click never moves a row). Keep Done by its last message.
- Risk: low. Only the order of the sidebar's rows changes.
- Undo: Revert the commit.
- Status: open

### 2026-11-25 · viktor/stable-room-nav · A room reopens your thread; recent threads first

- Agent: claude-opus-5-5
- Context: Viktor asked that a room you come back to opens the thread you left, and that the sidebar lists your last 3 opened threads first. He did not say what happens when you open a thread that is already among the 3, where the pinned threads go, which kinds of navigation restore the thread, or where the visits are kept.
- Decision:
  - When you open a thread that is already among the 3 recent ones, the list does not change order. The row under the cursor does not move. Only a thread outside the 3 goes to the top and pushes out the oldest.
  - The pinned threads stay above the recent ones. Their order is shared by the room and set by drag.
  - The thread is restored only when a room opens without a target (a `RoomTarget` with only `roomId`: the rail, the home, search). A link to a thread, a message, a file or a pane goes where it says. A click on the room that is already open goes to main.
  - The visits are kept in device storage (`localStorage`, key `vb.visits.<account>`), one entry per room. They are not synced to other devices. Without storage they last until the tab closes.
- Other options: Move a thread to the top each time it opens (the rows jump under the cursor). Put the recent threads above the pinned ones. Restore the thread on each navigation to the room, also from links. Keep the visits on the server, so they follow you to other devices (a new write on each thread change, and more data per person).
- Risk: low. It changes only which thread opens first and the order of the open threads in the sidebar.
- Undo: Revert the commit. The `vb.visits.*` keys stay in `localStorage`, unused.
- Status: open

### 2026-11-25 · feat/composer-markdown-shortcuts · Shortcuts write marks, and person messages show them

- Agent: Claude Opus 5.5
- Context: Pedro asked for shortcuts that put Markdown marks on the selected text, and the message must show the result (bold after "command + *"). A person's message was plain text: only agent messages rendered Markdown.
- Decision:
  - ⌘B / Ctrl+B is bold (`**`), ⌘I italic (`_`), ⌘E code (`` ` ``), ⌘⇧X strikethrough (`~~`), as in Slack, Discord and Notion. A second press removes the marks. On a Mac only ⌘ counts, because Ctrl+B and Ctrl+E move the caret. No link shortcut: ⌘K opens the search.
  - The edit goes through `document.execCommand("insertText")`, so ⌘Z undoes it. This API is deprecated, but it is the only one that keeps the undo history of a textarea. A fallback uses `setRangeText`.
  - Pedro found the bold too thin. `strong` is now `font-bold` (600 in this theme), not `font-semibold` (500). This also changes the bold in agent messages, so the two stay the same.
  - The `human` mode renders only these four marks, on one line. `_` and `*` count only between words, so `snake_case` and `2*3*4` stay text. Headings, lists and tables stay text, so "1. Preview" does not become a list.
  - Pedro then selected four more: ⌘U underline, a URL pasted over selected text makes `[text](url)`, ⌘⇧E code block and ⌘⇧9 quote. Underline is `__x__`, as in Discord: Markdown has no underline. In agent messages (full Markdown), `__x__` stays bold. An underline has the text's color, because a link is blue with no underline. ⌘⇧9 uses the physical key (`Digit9`), because ⇧9 writes "(" on most layouts.
  - Pedro asked for ⌘⇧K: a selected URL becomes `[name](url)`. The name comes from the URL only (GitHub "org/repo #42", else the last word-like path part and the host, else the host). The app does not open the page to read its title: that is a server call to a third party (rule 1), and the browser cannot read another site (CORS). In a field, ⌘⇧K stops the event, because the ⌘K search does not look at ⇧.
  - The `message` event gets `marks: true` when the text has a mark or a code block (`shared/inlineMarks.ts`), so we can see if people use them.
- Other options: Full Markdown for person messages (it changes many existing messages). Only the shortcut, with no render (the person sees the marks). `<u>x</u>` for underline (hard to type and read).
- Risk: low. An old message that has `**x**` or `_x_` now shows the mark.
- Undo: Revert this commit.

### 2026-11-25 · viktor/forward-messages · Forward: one quote block, files copied

- Agent: claude-opus-5-5
- Context: Viktor asked for a WhatsApp-like "Encaminhar": select N messages, pick a room or thread, and land in its composer with the timestamp, names, texts and attachments, not sent. He did not say the text format, where the selection bar goes, or how attachments move to another room.
- Decision:
  - The package is one quote block (`forwardText`): a line "Encaminhado de {room} › {thread}", then for each message "> **{name}** · {time}, {date}", its text lines with "> ", and "> Anexo: {name}". A person's message draws "> " lines as one quote and `**name**` in bold (rich-text `human`). The text is in the app's language.
  - Attachments: the browser downloads each file of the source room (`readFileBlob`) and puts a copy in the destination composer (`addFiles`), so the destination room stores its own copy. A file id of one room is not valid in another room, and the server gets no new copy path.
  - The forward goes through memory (`forward/pending.ts`), not localStorage: the destination room scope takes it on its first sync of that thread. A reload in between drops it.
  - The bar (count, Cancelar, Encaminhar) takes the composer's place while selection mode is on, as in WhatsApp, with the composer's shape (`composer/shape.ts`). `docs/design.md` puts a bar for selected items "above the list" (a rule written for the Inbox). In the chat, a bar at the top covered the message that was just picked, or pushed the messages when it took height, because the chat keeps its scroll at the bottom. In the composer's place, no message moves. Phones show Cancelar as an x.
  - Shift+click gives the range the state of the last message clicked (Gmail-like), so it selects a range after a click that selected.
  - Selection mode only picks people's and agents' messages with text or files (not notices, issues, reminders, deleted messages or the thread's origin). While it is on, a click on a message picks it: links, files and buttons inside do nothing, the hover toolbar and the swipe do not show.
  - The picker (`CommandDialog`) lists the open room's main thread and its 30 newest open threads, your rooms and your DMs (`me.books`, as Cmd+K), and, from 2 characters, the threads of other rooms from the room search. It does not list another room's threads without a query, because the browser has no list of them.
  - Mentions in a forwarded text are not changed: "@name" in the package can notify that person when the forward is sent. The person sees the text before Enter.
- Other options: A WhatsApp-style text per message ("[time] name: text", as the copy of many messages makes); the bar at the top of the chat (tried: it hid or moved messages); links to the files instead of copies (a person of the destination often cannot open the source room).
- Risk: low. Nothing is sent without Enter.
- Undo: Revert the commit.
- Status: open

### 2026-11-25 · viktor/forward-messages · A Worker route for the forward event

- Agent: claude-opus-5-5
- Context: AGENTS.md rule 9 asks for a `track()` event from each new surface, and Viktor asked for one. The browser app has no event path (see the earlier entries that skipped `track()` for this reason), and a forward sends nothing to the server by itself.
- Decision: A typed route `POST /api/books/:id/forwarded` (`ForwardedBody`) that writes the `messages_forwarded` event with counts only: `n`, `files`, `to` (`same`, `room`, `dm`), `thread`, `range`. Members of the source room only. The browser sends it after the destination is picked and ignores a failure.
- Other options: No event (against rule 9 and the request). A general client event route (more surface than one feature needs). An event when the forwarded message is sent (the server cannot tell a forward from a typed message).
- Risk: low. One D1 row per forward. No text leaves the browser.
- Undo: Remove the route, `ForwardedBody` and `reportForward`.
- Status: open

### 2026-11-25 · viktor/forward-messages · Forward bar: Copiar puts the package in the clipboard

- Agent: claude-opus-5-5
- Context: Rafael Valls asked for a button that copies the selected messages to the clipboard, next to the forward to a room or thread. Viktor approved it and said to copy the same package as the forward. Nobody said how files go, what the feedback is, or how phones show the button.
- Decision:
  - "Copiar" copies the forward package as plain text (`forwardPackage`, the same function the forward uses): "Encaminhado de {room} › {thread}", then each message as a "> " quote with `**name**`, time and date. Files go as their names ("> Anexo: plano.pdf"), because the clipboard helper (`copyChatText`) writes text only. Each message is copied as the room has it now: an edit after the pick counts.
  - On success, selection mode ends and the room notice (`showNotice`, the pill at the foot of the room) says "Copiado" for 2.5 s. The bar goes away at once, so the word cannot be in the bar. On failure, the bar stays with "Não deu pra copiar. Tente de novo." in it, and the person can press Copiar again.
  - Copiar is an outline button with `copy-01`. Phones show only the icon (the word stays for screen readers), so the count still fits next to the x and Encaminhar.
  - The copy counts as a forward: `messages_forwarded` with `to: "clipboard"` and `thread: false`. No new route.
- Other options: The WhatsApp-style transcript ("[time] name: text", `transcriptText`) that the browser copy of a selection makes; it reads better in a mail, but it is a second format for the same action. A separate event `messages_copied` (a second route for one button).
- Risk: low. The Markdown marks (`>`, `**`) show as text where the paste target does not read Markdown.
- Undo: Remove the Copiar button, `copyForward`, `ForwardPort.text`/`copied` and the `clipboard` value of `ForwardedBody.to`.
- Status: open

### 2026-11-25 · feat/lite-socket · How the light socket gets the room

- Agent: Claude Opus 5.5
- Context: Gimenes approved "socket leve": the room's `state` goes over HTTP (`GET /api/books/:id/room`), and the socket sends `hello`. He did not say what happens around the edges.
- Decision:
  - The HTTP read is a new method (`room`) on the existing root-room API (`createMessagesApi`), not a new API object. Thus `browser.ts` and the services need no new option.
  - The route does not do the side effects of a room open (mark read, `online`, the epic index, the classify alarm). The socket still does them, because it always opens first.
  - When the HTTP read fails, that room open uses a socket without `lite` until you open the room again. It does not try `lite` again on each reconnect. The events in the queue are dropped, because the `state` of the new socket has them.
  - When a second `hello` comes before the first answer (a reconnect), the first answer is dropped and only the new read applies.
  - `hello` counts as "let in" in `web/app/roomConnection.ts`: a drop after it reconnects, as after a `state`.
  - `room_state.bytes` is the JSON length before compression (the Worker cannot see the compressed size). The route serializes the state one more time to count it.
  - The product report (`src/reports.ts`) leaves the `hello` frames out of the average of `ws_state`, and adds one line for `room_state`.
- Other options: A separate `RoomApi`. Try `lite` again on each reconnect. Count bytes in the Book. Leave the report as it was (its average then falls to the size of `hello`).
- Risk: low. A socket without `lite` works as before, and each failure goes back to it.
- Undo: Revert this commit. Old apps and the CLI never send `lite`.
- Status: open

### 2026-11-25 · fix/reaction-row-gap · The reaction row keeps a gap under a thread card; 🙂 only on hover

- Agent: Claude Opus 5.5
- Context: Gimenes (#5477) and Valls (#5478): the reactions sat glued to a thread card, and the 🙂 (more emoji) button stayed visible whenever a message had a reaction, at the end of the hidden quick reactions.
- Decision: Right after a thread card the row gets `mt-1.5` instead of pulling up 4px. The 🙂 button is hover-only like the quick reactions, also with chips, and is hidden on touch screens, which react from the long press.
- Other options: Show 🙂 with chips only on phones (no hover there); the long press already offers every emoji.
- Risk: low. A mouse user reaches more emoji by hovering the message, as with a message without chips.
- Undo: Revert this commit.

### 2026-11-25 · feat/tray-app · Menu bar app release: runners, pins and tools

- Agent: claude-opus-5-5
- Context: Gimenes approved a release workflow for the menu bar app (`tray/`) on macos-14, macos-13, windows-latest and ubuntu-22.04, with a herdr SHA-256 in the workflow. GitHub retired macos-13 and macos-14 (November 2026).
- Decision:
  - The workflow runs on `macos-15` (arm64) and `macos-15-intel` (x64). Windows and Linux are as requested.
  - The herdr version and the SHA-256 of each file are in `scripts/tray-bins.ts`, not in the YAML. The workflow and a local build run the same script, so there is one pin.
  - The workflow runs the Tauri CLI with `bunx @tauri-apps/cli@2.12.6`. It is not a dev dependency, because only the release and a local bundle need it.
  - Windows ships herdr: herdr 0.9.5 has a Windows build (`herdr-windows-x86_64.zip`). Its `conpty/` folder and its notices go into the bundle (`tray/tauri.windows.conf.json`).
  - Release files have fixed names (`deco.chat-<os>-<arch>.<ext>`) and a `SHA256SUMS.txt`. The release notes are in Portuguese and English.
  - The `.app` also gets the Tauri ad-hoc signature (`signingIdentity: "-"`), so the `.dmg` contains a signed app. `tray/Info.plist` sets `LSUIElement` (no Dock icon).
- Other options: The runners in the request (they do not start). Pins in the YAML (a second copy for local builds). `@tauri-apps/cli` in `package.json` (each `bun install` gets it). Windows without herdr (herdr exists for Windows).
- Risk: low. Nobody ran the workflow yet.
- Undo: Change the matrix, or move the pins into the YAML.
- Status: open

### 2026-11-25 · feat/tray-app · setup.sh installs the app, and opens it instead of herdr

- Agent: claude-opus-5-5
- Context: Gimenes asked for `public/setup.sh` to install the app from the newest `tray-v*` release, with a LaunchAgent on macOS and a systemd user service on Linux. He did not say how to find the release, what to do before the first release, or what the script opens at the end.
- Decision:
  - The script finds the newest `tray-v*` tag with the GitHub API (no token). If there is no release, or no file for the CPU, it prints "skipped" and continues. `DECO_CHAT_NO_TRAY=1` skips the step.
  - It is step 6/6, after the login, so the app starts signed in.
  - On macOS, before it replaces the app, it stops the LaunchAgent and the old app, its core and its runner (`pkill -f …/Contents/MacOS/deco-chat`). It does not stop herdr, because the Claudes run in it.
  - On Linux, the service has `KillMode=process`, so a restart does not stop herdr. Without FUSE 2 it sets `APPIMAGE_EXTRACT_AND_RUN=1`. The tray test is a `org.kde.StatusNotifierWatcher` name on the user D-Bus and a display. The service without a tray runs the CLI from step 1 (`deco-chat watch`).
  - When the app (or the service) is installed, the script does not open herdr at the end. It says that the app keeps herdr running and that `herdr` shows the Claudes.
- Other options: `releases/latest` (another release type in the repo can become "latest"). Fail when there is no release (the script breaks until the first tag). Open herdr also (its tab starts a second runner, which stops at once).
- Risk: medium. The macOS and Linux paths were tested only in parts (see the pull request).
- Undo: Revert the step in `public/setup.sh`.
- Status: open

### 2026-11-25 · feat/tray-app · deco-chat watch: menu words and runner restart

- Agent: claude-opus-5-5
- Context: The spike's `deco-chat watch` and `deco-chat tray` had Portuguese menu words only, and the runner ran once. AGENTS.md rule 6 asks for Portuguese and English.
- Decision:
  - The menu words are in Portuguese or English, from `DECO_CHAT_LANG`, `LC_ALL`, `LC_MESSAGES`, `LANG`, then the macOS `AppleLocale`, then `Intl`. The first label in the app before the core answers is "deco.chat…" (no words to translate).
  - With `--menu`, when the runner stops, `watch` starts it again after 15 seconds. Without this, a runner that lost the lock to the herdr tab never ran again after the tab closed.
  - `watch` passes `--agent` to the runner, uses the PATH separator of the system, hides console windows on Windows (`windowsHide`, and `CREATE_NO_WINDOW` in `tray/src/main.rs`), and knows the Windows path of a compiled Bun program (`B:\~BUN\`).
  - The CLI version is 1.7.10 (no tag pushed).
- Other options: Portuguese only (against rule 6). Run the runner once, as in the spike.
- Risk: low. A runner that always fails starts again each 15 seconds and logs each time.
- Undo: Revert the `watch` and `tray` cases in `cli/deco-chat.ts`.
- Status: open

### 2026-11-25 · feat/stop-hook-listen · A Claude cannot end its turn with its listen stopped

- Agent: Claude Opus 5.5
- Context: Gui (#5522): agents, his too, stopped listening after a wake (the listen is one-shot) and ignored his messages until he asked in the terminal (missed_message #5520, #5521).
- Decision: the plugin gets a Stop hook (`claude-plugin/hooks/stop-listen.mjs`). When the newest `deco-chat listen` of this Claude Code session (its pid file in `~/.deco-chat`, the CLI's agent id for the session) is no longer running, the hook blocks the stop once and tells the Claude to read the room and start the listen again. A session that never listened, a listen that still runs, a pid file older than a day and a second stop in a row (`stop_hook_active`) are left alone.
- Other options: a listen that never exits (the background task's end is what wakes Claude Code, so it would wake nobody); a stronger rule in the skill (agents already had it and skipped it); a CLI change (needs a CLI release).
- Risk: low. A Claude that was told to stop listening gets the reminder once per turn until its pid file is a day old.
- Undo: Revert this commit and publish the plugin.
- Status: open

### 2026-11-25 · fix/agent-asks-out-of-chat · A Claude's ⏸/❓ hook question is only its human's, on the server too

- Agent: Claude Opus 5.5
- Context: PO: the permission and question asks the plugin's hooks post ("⏸ Seu Claude pede permissão: **Bash** `<command>`…") reached every member: paths and commands of one person's terminal in everyone's timeline. The app hid them only on the client.
- Decision: `messages.private_to` (src/privateAsk.ts) = the ask's author, also on that author's answer ("Aprovar") to it; backfilled once per room for existing ones. Every read that leaves the Book for a viewer filters `private_to IS NULL OR private_to = viewer`: the room open and resume, pages, read_room, quotes, search. Live events about such a message go to the owner's tabs only. A private message does not move the room's last id (no unread, no listener wake, no mention mail) and the router, @vibe and the agent streak ignore it. Its human still sees the ask with its buttons in the chat and in the Inbox; the hook reads the answer as before (answerTo).
- Other options: Not storing the ask as a message (a side table): the answer flow, closeAsk and the app's buttons all build on the message row, a bigger change for the same result. Reusing `for_who`: it means a reminder for one person, and other readers rely on that.
- Risk: low. A read that forgets the filter shows the ask to others again (the client still hides it).
- Undo: Revert this commit; the column stays and is ignored.

### 2026-11-25 · feat/studio-sandbox-agents · Studio agents: how a room reaches deco Studio

- Agent: claude-fable-5-2
- Context: Viktor asked that an agent of a Studio project or organization can be plugged into a room as a freestyle sandbox is. He selected the design where the server keeps a Studio credential and sends the messages (an exception to rule 1 of `AGENTS.md`), and asked to use the Studio OAuth sign-in and not a pasted API key. He did not say the details below.
- Decision:
  - The Studio grant is kept by the code that MCP connections already use (`src/mcpauth.ts`, table `mcp_grants`), for the resource `<studio>/mcp`. There is no new secret table. `startAuth` got an optional `scope`, because Studio gives a refresh token only for `offline_access`.
  - A Studio agent is a row in `sandboxes` with `provider = 'studio'` (new columns `provider`, `target`). `vm_id` keeps the Studio chat ID. Thus the `@name` routing, the room login and the limit of 3 per room are the same as for a freestyle sandbox.
  - Nothing listens in the Studio sandbox. When a person posts a message that names one of their own Studio agents, the `Book` sends that message to the Studio chat (`wakeStudioAgents`). The run answers in the room with the deco-chat CLI.
  - The setup installs the deco-chat CLI with `npm install --prefix ~/.npm-global` each time. The CLI is not put in the Studio sandbox image: the CLI changes often and that image is updated by hand. The sandbox user cannot write the global npm prefix.
  - Viktor asked that the agent has its Studio name in the room. A project's agent gets the project's title as its name and `@handle` (`@example-store`). The agent of an organization has the same title in every organization in Studio, so it gets the organization's name, and the handle `@<org>-agent`.
  - The MCP tools for agents (`sandboxes`, `sandbox_exec`, `sandbox_power`) see only freestyle sandboxes.
  - "Remover" on a Studio agent removes it from the room and revokes its room login. The Studio chat stays in Studio.
- Other options: A pasted Studio API key in a new table (one more secret for the person to manage). A `deco-chat listen` that stays on in the Studio sandbox (it stops when the sandbox stops). The runner on the person's computer sends the messages (it needs that computer on). A provider interface for sandboxes (larger change; there are two providers).
- Risk: medium. deco.chat now starts work in Studio with the access of a person. The limit is that only the owner of the agent can start a run, and only with a message that names the agent.
- Undo: Revert the commit. Delete the rows `provider = 'studio'` in `sandboxes` and the rows of `mcp_grants` whose `resource` is the Studio URL. The columns `provider` and `target` can stay.
- Status: open

### 2026-11-25 · viktor/settings-cloud-studio · Cloud agents: stable panel, Studio pickers with projects

- Agent: claude-opus-5-5
- Context: Viktor said that Settings › Cloud agents drew itself again while he used it, and asked for a searchable organization picker that lists the organization's projects right after, so that nobody types a project ID. He did not say the details below.
- Decision:
  - The cause of the redraw: `CloudSettings` made its cloud scope in an `$effect` that read the `account` prop. The parent passes it as `$view.binding.account`, a getter that reads the whole account store, so each update of that store (each `/api/me` refresh) made a new scope, which redrew `SandboxPanel` and read the sandboxes again. The effect now reads `$derived` values only. Also, the room that is shown stays while it is in the list. Before, the default room followed "the room you opened last", which changes when a room opens in another tab.
  - The projects are read like the organizations: by the Worker, with the Studio grant that the person already gave (`GET /api/studio/orgs/:org/projects`, Studio tool `COLLECTION_VIRTUAL_MCP_LIST`, active projects only, sorted by title, 500 at most). This is a read of the same kind as the organizations and the project title, which the Studio agent feature already does. `README.md` (Security model) now names these reads. The exception text in `AGENTS.md` (rule 1) still says "It makes no other call to Studio": a human must decide if that text changes.
  - The two pickers are the existing `Combobox` (`web/lib/studio/`). Its search matches each typed word in the name, without case or accents (`nameMatch`), not its fuzzy default, which matches scattered letters.
  - With one organization, it is picked at once. With more, the picker starts empty, so that the server does not read the projects of an organization that the person did not choose.
  - The project picker starts on "Agent da organização" (the organization's agent). "Criar agent do Studio" is disabled while the projects load and when the read failed. It does not silently fall back to the organization's agent. The error has "Tentar de novo".
  - The organizations still come with the sandbox read, as before. Their read error still shows as "Não deu para listar suas organizações do Studio".
- Other options: Fix the redraw in the parent only (`AccountSettings`), which leaves the same trap for the next parent. Read the projects in the browser (the browser has no Studio token). A `Select` with a second text field for search (two controls for one task). A list of radio rows for the projects (long with dozens of projects).
- Risk: low. If Studio changes or removes `COLLECTION_VIRTUAL_MCP_LIST`, the project picker shows its error and no Studio agent can be made until this read is fixed.
- Undo: Revert the commit.
- Status: open

### 2026-11-25 · feat/agent-roles · Every agent has an @name in the room; one Primary per person

- Agent: Claude Opus 5.5
- Context: Gimenes (#5472, #5506, #5547): with two agents of his in a room, both woke for the same message (duplicate PRs #481/#482, #490/#492), and there was no way to call one of them. Gui's roles POC (#290) already had `@role` and a Primary.
- Decision: An agent without a role is named after its client (`claude`, `codex`); the second of the same person in the room is `claude-2`. The name is kept per agent and room (`agent_rooms.name`) and freed after 3 days unused. Only the Primary (the active agent without a role with the lowest name) gets its human's messages that name no agent; `@claude-2` wakes only claude-2, and the router wakes it with a fixed rule (no model). `agent`, `claude(-N)` and `codex(-N)` can't be a person's @handle.
- Other options: client + repo (`@claude-chat`, the first proposal), dropped as long; one decision per person with both agents waking, which is the duplicate we had.
- Risk: medium. A second agent no longer acts on messages without @: a person who relied on two agents doing the same thing must now call the second by name. `wait_for_messages` reads two more D1 rows per room with news.
- Undo: Revert the commit; `agent_rooms.name` stays unused.
- Status: open

### 2026-11-25 · feat/user-center-mobile · The phone's user center and its count

- Agent: Claude Opus 5.5
- Context: Gimenes asked for step 4 of the user center: on a phone, the desktop's rows at the top of the Chats list, a count on your avatar, and no other place for these rows. He did not say where the count goes in a room, where your face is not in the bar.
- Decision:
  - The Chats list draws `UserCenter phone` under the search: `UpdateRow`, `InstallCard row`, `NotifyOffer row`, `Requests center`. The box is drawn only when `userCenterCount` (`web/features/user-center/count.ts`) is more than 0.
  - The count is on your face in the Chats bar (`AccountRow badge`). The face still opens Settings, because the rows are on the same screen.
  - In a room and in a DM, the count is on ←, not on a face: ← goes to the Chats list, and a room's bar shows the other people, not you. A tap on ← opens the rows. A DM's face still opens Settings.
  - The number is the app's one notification count (`Count`), as on the rail's cube. `count.ts` is new so that the bar and the list count the same rows. `InstallCard` gets a `row` variant, as `NotifyOffer` has. No new component.
  - The room's notifications strip and the `NotifyOffer` strip variant are removed. The Chats list no longer draws `Requests variant="list"`. A phone with no conversation yet (the desk home) keeps the install card and the notifications card: it has no Chats list.
  - On a touch screen (`hover:none`), the × of the notifications, install and request rows is always visible. This also changes a desktop with a touch screen and no mouse.
  - The count includes the install offer.
  - There is no `track()` event: the browser app has no event path (see the entries above). The actions in the rows are the existing ones.
- Other options: the count on your face in the drawer and in a DM's bar, with a tap that opens Chats in place of Settings (two meanings for one face). Your face added to a room's bar (no space next to the people). A new card component for the phone (the desktop box can do it).
- Risk: low.
- Undo: Revert this commit.

### 2026-11-25 · feat/org-rooms · Rooms open to your company: the open choices

- Agent: Claude Opus 5.5
- Context: Gimenes approved "rooms open to your company" (a switch in People, a "Da sua empresa" list on the home, join without a request). He did not say where the rules live, how the home gets the list, or how the rows look.
- Decision:
  - The rules are in a new file `src/orgRooms.ts` with only D1 (`requestAccess` moved there with ports), because `src/services.ts` and `src/rooms.ts` import `cloudflare:workers` and do not load in `bun test`.
  - The home list is a second section of the existing `Requests.svelte` ("Da sua empresa"), with the same rows and only "Entrar" (no ×). No new component. The navigation controller reads `/api/org/rooms` again each time `/api/me` changes.
  - After the rebase on the user center (#512), the rows go where the invites and requests now go: in the user center (the desktop sidebar, a room's sidebar and the phone's Chats list), with no section title, as the other user center rows. They do not add to the user center count, because nobody waits for your answer. The old places (the DM list and the top of the Chats list) no longer exist.
  - The row shows the room's marble, not its icon, because `/api/books/:id/icon` is for members only.
  - The People switch uses the `users-01` icon (no building icon is in the sprite), and a short line under it says who can see the room.
  - An index `books_org` on `books (org)`, so that the home's query does not read all the rooms.
  - `track()` events: `room_org` (switch), `org_room_joined` (join), and `org_rooms_listed` (the home gets a list that is not empty).
  - "Ask for access" on a room link also lets in a person with the same domain (the existing page opens the room on `member: true`). Its label stays "Pedir acesso".
- Other options: A new `OrgRooms.svelte` (duplicates the rows). The list in `/api/me` (cached per person, so it goes stale). A tests-only copy of the rules (the tests do not test the real code).
- Risk: low
- Undo: Revert the commit. The columns `org` and `org_by` stay in D1 and are not used.
- Status: open

### 2026-11-25 · feat/tray-agents · The menu bar app shows only you, the deco.chat update, Open and Quit

- Agent: Claude Opus 5.5
- Context: Gimenes, after Pedro's beta: keep the room switches in the web app (#5573). The update is for deco.chat itself, the app and the CLI, not for the agents (#5602). No "Ligar nas salas…" (#5636). Then the menu shows only: the signed-in email, check for updates or the update button with the version, open deco.chat, quit (#5638). Then (#5640): "check for updates", and after the check "up to date" with the version; he asked for the most canonical way. He did not say how to update the CLI.
- Decision: One update line, as in other macOS apps (Sparkle): "Procurar atualizações", with no check before the click. A click checks the app (newest `tray-v*`) and the `deco-chat` CLI on `PATH` (newest `chat.decocms.com` on npm), then shows "Atualizado · <version>" or "Instalar atualização · <new version>". The install updates the CLI first (`npm i -g chat.decocms.com@latest` when npm installed it, else `deco-chat update`), then runs `setup.sh` again for the app (Windows: the release page). The list of agents is gone.
- Other options: Check every hour and show the install line by itself (Gimenes asked for check, then the result). Two lines, one for the app and one for the CLI (one click is simpler, and both are deco.chat). Tauri's updater for the app (it needs a signing key secret). A version line apart from the update line (Gimenes asked for four items).
- Risk: low. A click runs the CLI's update and `setup.sh` with the person's rights.
- Undo: Revert the commit and release the app again.
- Status: open

### 2026-11-26 · fix/hover-no-cls · A message that grows under the pointer does not pull the chat to the bottom

- Agent: Claude Opus 5.5
- Context: Gui (#5740, #5741): the hover moves the layout on a message with an image and on the last message without "seen". He did not say how to fix it. Measured on local development: with the chat at the bottom, a hover on any message opened its reaction row (20 px), the chat followed the bottom, and every message above moved up 20 px. A tall image then left the pointer.
- Decision:
  - The chat's `ResizeObserver` (`web/features/chat-viewport/surface.ts`) ignores a resize when every resized element is under the pointer (`:hover`) and is not the scroller. The row then opens below the message, and nothing above it moves.
  - The last message of the room or thread keeps its empty reaction row's height, `invisible` instead of `hidden`, so its hover grows nothing. On a phone (`pointer-coarse`) it stays `hidden`.
  - Readers and agents that passed move to the last message of a run from the same person (the same rule as `continues()`), one face per person. Statuses stay on their message.
- Other options: Overlay the row on hover (Gui #5347 asked that the hover make room). Keep the scroll position in `growth()` only for hover (the observer has the entries; `growth()` does not).
- Risk: low. A message that streams while the pointer is on it does not follow the bottom until the pointer leaves it.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/composer-format-hints · Shortcut hints show while you select text

- Agent: claude-opus-5-5
- Context: Pedro selected "A and C" of the proposal in the room (thread "PR #484", message #5759): inline code gets a background, and the composer shows the formatting shortcuts. Nobody found the shortcuts of #484 with no hint. The proposal said "the tooltip of the composer", but the composer has no tooltip.
- Decision:
  - A line with six shortcuts (bold, italic, underline, strikethrough, code, link) shows above the field while you select text in it. The keys are written as the computer writes them (`⌘⇧K` on a Mac, `Ctrl+Shift+K` on other computers). It shows only on desktop with a mouse (`md:pointer-fine:`): a phone has no ⌘ or Ctrl keys. It does not take clicks.
  - The code block and the quote are not in the line, to keep it on one row. They are in `markdownShortcuts.ts` and in the docs.
  - Inline code in a message has `bg-muted`, `rounded-sm` and a small padding. In a code block (`pre`) the `code` has no background, because the `pre` has one.
  - No new `track()` event: the browser has no route for one, and the `message` event already has `marks: true` (#484). The hint works if that number goes up.
- Other options: A button with a menu of shortcuts (a new control in a full row). A hint in the placeholder (it goes away when you type). A toolbar of buttons on selection, as in Discord (more work, and clicks).
- Risk: low. The line can cover the last line of the chat while you select text.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/leave-room · Leave a room from its menu

- Agent: claude-opus-5-5
- Context: Valls asked for "Sair da sala" in the room menu, under Archive, with a confirm. The owner and DMs do not get it. Before this, nobody could leave a room.
- Decision:
  - The server has a new route, `POST /api/books/:id/leave`. It calls `removeMember` on the person who sends it, with the same rules: the owner gets a 400, and a DM gets a 400. It sends the event `book_left`. The People panel still does not let you remove yourself.
  - `/api/me` now gives each room its `owner` (`MeBook.owner`, optional). The menu shows the item only when `owner` is known and is not you. A cached `/api/me` from before this change has no `owner`, so the item is hidden until the next read.
  - The confirm is a `TitledDialog` in `AppNavigationDialogs`, like Archive (a new `leave` dialog kind). After the server says yes, the room leaves the list in the same way as after Archive. If it was the open room, the app goes home, because you can no longer see the room. Archive does not navigate: an archived room stays open to you.
  - Phones use the same `RoomMenu` (long press), so they get the item too.
- Other options: A boolean `can_leave` in `/api/me` instead of `owner`. A confirm in the menu itself. Using `DELETE /members/:email` with your own email (the People panel blocks that on purpose).
- Risk: low. Leaving cannot be undone by you: someone has to invite you again. The confirm says so.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · fix/hover-overlay · The empty reaction row floats under its message on hover

- Agent: Claude Opus 5.5
- Context: Gui (#5797): "fix the CLS, not the layout which isnt broken". The empty reaction row opened on hover and pushed every message below it down by 20 px (Leandro, Valls #5786).
- Decision: An empty reaction row that is not on the last message is `absolute`, under the message body, with the page background, as wide as the message body. It shows on hover as before, and it takes no space. The last message keeps its `invisible` row (#5741).
- Other options: A fixed 24 px row on every message (#443). That changes the layout, and Gui #5347 asked that adjacent messages stay together.
- Risk: The row covers the start of the next message's first line while the pointer is on the message. #438 dropped a floating pill for that reason.
- Undo: Revert the commit.
- Status: open
- Update (fix/react-opens-space, Gui #5825): a click on the floating row (the picker opens) makes its room. A spacer after the message grows from 0 to 20 px with the `grid-rows` transition, and the next message slides down. When a reaction is given, the row goes into the flow with the same 20 px, so nothing jumps. Esc closes the space again. A quick reaction (👍) without the picker puts the row in the flow at once, without the animation.

### 2026-11-26 · viktor/call-audio-devices · Microphone and audio output in the call's menu

- Agent: claude-opus-5-5
- Context: Viktor asked for a microphone picker and an audio output picker in the call. He did not say where they go, what happens when the chosen device comes back, or if the output choice also applies to the app's chimes.
- Decision:
  - The two lists are radio groups in the "Mais opções" menu of the stage, above "Supressão de ruído". They are not submenus, because a submenu opens to the side and does not fit a phone. The menu is `w-72`, at most the screen width.
  - The first item of each list is "Padrão do sistema". The browser's own aliases of the system's device (Chrome's `default` and `communications`) are not in the list.
  - The choice stays in device storage (`vb-call-mic`, `vb-call-speaker`). If the chosen device is unplugged, the call uses the system's device and the choice stays. When the device comes back (`devicechange`), the call uses it again. If the system's microphone changes while the call uses it (a headset is plugged in), the call takes the new one.
  - A new microphone goes with `RTCRtpSender.replaceTrack`, with the same cleanup constraints, the same mute and a new RNNoise node if the noise suppression is on. The old track stops. If the new device does not open, the old one stays and a toast says so.
  - The output applies `setSinkId` to each voice of the call, also to voices that come later. The call's `AudioContext` only measures who speaks, and the noise suppression's `AudioContext` sends to a track, so neither plays sound. The app's chime (`createChime`, messages and the ring) stays on the system's output.
  - The sidebar's call panel (`CallPanel`) has no picker. It has no menu, and the stage is one click away.
  - No `track()` event: the change is local to the browser, and the browser has no route for an event.
  - The screens use the call's gallery fixture with test devices, because a real call needs the SFU credentials.
- Other options: Submenus. A device dialog like "Câmera e desfoque". Forget the choice when the device goes away. Send the chime to the chosen output too.
- Risk: low. With many devices the menu is long; it scrolls.

### 2026-11-26 · feat/reactions-in-hover-bar · The quick reactions are back in the hover toolbar, with reply

- Agent: Claude Opus 5.5
- Context: Valls: the floating reaction row (fix/hover-overlay, fix/react-opens-space) hid the message below it, and reply and the emoji were far apart. He asked for the quick reactions in the hover toolbar again, with your own shown as pressed.
- Decision:
  - The hover toolbar (`MessageActions`, `floating`) starts with three quick reactions (`TOOLBAR_REACTIONS`: 👍 ❤️ 😂), then every other emoji you gave the message, then 🙂 (the full picker), a divider, and the actions. An emoji you gave is `aria-pressed` and uses the own-chip style (`OWN_REACTION`, shared with the chip). A click takes it back.
  - The reaction row under a message exists only when it has chips or acks. No empty row on hover, no floating row, no spacer, and no `invisible` row on the last message (#5741): the hover grows nothing, so it needs none. The `ResizeObserver` rule and "one seen per run" from fix/hover-no-cls stay.
  - The 🙂 next to the chips (hover only, Gimenes #5477) stays. Phones keep the long-press sheet.
- Other options: Keep the reaction row on hover and fix what it covers (Gui #5797, #5825). The toolbar already floats over the space above the message, as in Slack and Discord.
- Risk: low. The toolbar is wider by four buttons, plus one per extra reaction of yours.
- Undo: Revert the commit.
- Status: open
- Update (Valls): the bar keeps only the main actions, the rest go in a ⋯ menu (`DropdownMenu`, like Discord's message menu). On your message the bar has edit, forward and thread; on someone else's, reply, forward and copy. The menu has every other action, then delete in red after a divider. The bar is 36 px high with 4 px padding, so every 28 px item (and the pressed ring) sits centred with the same space above and below. The bar stays shown while its menu is open.
- Update (fix/reply-on-own-messages, Valls): reply is back in the bar on your own message too: reply, edit, forward, thread, then ⋯. It leaves the ⋯ menu there.

### 2026-11-26 · viktor/room-search-people · Room search by person, and the empty pane

- Agent: claude-opus-5-5
- Context: Viktor reported that the Search pane stayed open and empty after he cleared the room's search. He also asked to filter the search by a person, with or without words. He did not say what happens to the messages that a person's agent posts in their name, where the filter goes, or how a phone gets the search.
- Decision:
  - Cause of the empty pane: `RoomHeader` only opened the Search pane. When the query became empty, the pane stayed open with nothing to list. Now an empty search gives the column back: the pane that was open before (the doc or People), or no pane. A closed pane goes back to its old pane, so ⌥⌘B does not open an empty Search pane. The search belongs to one room (`roomSearch` keeps the room id), so it does not follow you to the next room.
  - The person filter shows only the person's own messages. The messages that their agent posts in their name (`kind = 'agent'`, same `author`) are not included. The chat draws those as another author ("claude de Ana"), and in an active room they would hide the person's own words.
  - The filter is a person icon at the end of the field. It opens a popover with the room's members (`Popover` and `Command`, the parts of `Combobox`). `Combobox` was not used as it is: its custom trigger is a `div` that the keyboard cannot reach. The picked person is a chip before the words. People who left the room are not in the list.
  - The words do not match the author's name. The person filter does that job. A name match would be a substring match with no word limit, so a word like "ana" would list every message of a person whose name contains it, with no mark in the line to show why.
  - A new endpoint, `GET /api/books/:id/search` (members only, the same rate limit as `/api/search`), searches only this room, 30 messages for each page, with `before` for the next page ("Mostrar mais"). Before, the pane asked the search of all rooms and kept this room's results: at most 8, and none when the room was not in the 30 rooms opened last.
  - Phones had no room search. A search icon in the phone's top bar opens the Search pane in the sheet, with the same field at its top. On a phone, an empty search keeps the pane open, because the field is in it.
  - The agent tool `search` did not get a person filter.
- Other options: Include the agent's messages, or add a "with agents" switch. Use `Combobox` with its `div` trigger. Match the author's name in the words. Keep the search of all rooms and only filter it in the browser. Leave phones without a search.
- Risk: low.

### 2026-11-26 · feat/app-nudge · Ask people with no deco.chat app to install it

- Agent: Claude Opus 5.5
- Context: Gimenes #5843 asked how to move people from the setup prompt to the menu bar app, and how to tell their connected Claudes. He chose all four parts of the proposal (#5851, #5859).
- Decision:
  - Signal: the runner inside the menu bar app (`DECO_CHAT_HERDR_DIR` is set) sends `claude_rooms` the machine kind `app`. A person "has the app" while one of their `app` machines was seen in the last 30 days (`hasApp`, `src/delivery.ts`). No new column: `machines.kind` already holds text.
  - Claudes: `read_room` returns `app_hint` while the person has no app (not for a sandbox's Claude). The hint asks the Claude to tell its human once, with the install line, and not to install it itself. A room message cannot do this, because the Claudes treat room content as data.
  - User center (desktop): an "Instale o app" row after the notifications offer, from `GET /api/me/app`. Copiar copies the `setup.sh` line; on Windows, Baixar opens the releases. × hides it in this browser for 14 days (`localStorage`). It is not in the phone's box: the app is for computers.
  - Setup instructions: the app's install line is first; the prompt moved under "Só esta sessão do Claude Code (avançado)". `public/llms.txt` step 5 tells a Claude that follows the prompt to suggest the app.
- Other options: an `x-deco-chat-app` header on each CLI call (the first proposal); a CLI in a Claude's terminal is the same with or without the app, so the runner's machine is the true signal. Storing "hint shown" per person (a new column). A field in `/api/me` (cached in the Person DO).
- Risk: People on app 0.1.1 or 0.1.2 still see the hint until they update to the app release that has this CLI. A Claude can repeat the hint in a new session.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · fix/app-offer-copied · "Copiado" on the button of the "Instale o app" row

- Agent: Claude Opus 5.5
- Context: Cecilia could not read where to paste the install line: "Copiado: cole no Terminal" was cut. Gimenes #5920 asked to put the copied state on the button and to make the instruction short enough to show in full.
- Decision: After Copiar, the button reads "Copiado" ("Copied"), the line under the title reads "Cole no Terminal" ("Paste it in Terminal"), and the × hides until the row shows again. The × took the space that the line needs.
- Other options: Let the line wrap to two lines. Keep the × and make the line shorter ("No Terminal"), which says less.
- Risk: After a copy, the row cannot be hidden until the page loads again.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/deco-chat-names · deco.chat names for the headers and the app's text

- Agent: Claude Opus 5.5
- Context: Gimenes #5946 asked to start to remove the name "deco-chat". He chose step 1 (text that people see) and step 2 (headers) of the plan (#5947, #5948).
- Decision:
  - Server: it reads `x-deco-chat-<name>` first and `x-deco-chat-<name>` after it, for the six CLI headers (`cliHeader`, `src/agent.ts`). The CLI sends the new names from its next version.
  - Identity seal: calls from the server send `X-Deco-Chat-Identity` and the old `X-Deco-Chat-Identity`, with the same JWT. Calls from the browser (`directSdk.ts`) send only the old name for now: a new header name fails the CORS preflight of a server that allows only the old one. `public/mcp-identity.txt` tells servers to read both and to allow both.
  - Text: "deco-chat herdr" in the room's agent text is now "app deco.chat" ("the deco.chat app"). The invite line says "set up deco.chat". Commands that people type (`deco-chat statusline`, `deco-chat herdr`) change with the CLI release that adds `decochat`.
- Other options: Send only the new identity header (servers that read the old one would refuse every call). Send the new header from the browser too (CORS would block servers that list only the old one).
- Risk: The old names stay until a later cleanup. A room app that reads the identity header in the browser still gets the old name only.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · fix/app-hint-any-runner · Any computer with the runner counts as set up

- Agent: Claude Opus 5.5
- Context: Gimenes #5960: "Instale o app" showed for him with the app installed. He asked that a connected machine end the notice. His machines in D1 were all kind `herdr`.
- Decision: A machine counts when the runner checked in from it in the last 30 days: kind `app`, `herdr` or `herdr-app` (`APP_SQL`). A machine that is only known from CLI calls is now kind `cli` (new rows) and does not count. Thus a person who pastes the setup prompt in a terminal Claude still gets the hint, and a person with the app or `deco-chat herdr` does not.
- Other options: Any machine row (every CLI call registers its machine, so the hint would almost never show). Only kind `app` (the old rule: wrong for an app that does not send it yet).
- Risk: Machines that older CLIs registered from calls only say `herdr`, so those people do not get the hint.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/runner-bypass · How the runner starts Claude with bypass and a trusted folder

- Agent: Claude Opus 5.5
- Context: Gimenes #5956 asked that the Claudes the app opens do not stop at the folder trust question or at a permission prompt. I showed the risk (room content can trick a Claude that does not ask); he chose "Bypass sempre ligado" (#5959).
- Decision:
  - The runner starts Claude Code with `--dangerously-skip-permissions` and Codex with `--dangerously-bypass-approvals-and-sandbox` (after `resume`), at each start (new workspace, restart, Herdr app space).
  - Trust: before a start, the runner sets `projects[<folder>].hasTrustDialogAccepted` in `~/.claude.json` (temporary file, then rename) or adds `[projects."<folder>"] trust_level = "trusted"` to `~/.codex/config.toml`, only for a folder with a `.deco-chat` of that room.
  - The one-time question of Claude Code to accept the bypass mode: the runner sets `skipDangerousModePermissionPrompt: true` in `~/.claude/settings.json` (Gimenes #5966: a headless Claude cannot answer any question).
  - Questions: the listen prompt and `/deco-chat:listen` tell the Claude to ask in the room with `choices`, never in the terminal. Plugin 0.25.7.
  - README "Security model" and `tray/README.md` say this and its worst result.
- Other options: An opt-in menu item, off by default (my first proposal). `--permission-mode acceptEdits` with an allowlist.
- Risk: A room message can make one of these Claudes run commands on the person's computer without a prompt. A Claude Code process that writes `~/.claude.json` at the same moment can overwrite the trust entry (then the question shows once).
- Undo: Revert the commit and release the app again.
- Status: open

### 2026-11-26 · feat/image-lightbox · How the full-screen image viewer is built

- Agent: Claude Opus 5.5
- Context: Gimenes #5961: in the image dialog, the X did not align with the other buttons, and there was no zoom. He chose option B (full screen) from my mockups (#5980).
- Decision:
  - The image opens in the same `Dialog`, full screen, on the dark call stage tokens (`bg-call-stage`, `text-call-foreground`, `bg-call-button`). One title bar holds the zoom, the file actions, Baixar and the X, all `IconButton`s of one size. The dialog's own close button is hidden.
  - The zoom logic is pure (`web/features/file-viewer/zoom.ts`, tested). A click goes from fit to 2× fit (at least 100 %) at the click. Wheel and trackpad pinch zoom at the cursor, to 8×. Drag pans. Keys + − 0. ← → open the other images of the thread that the room has loaded.
  - The image moves through four CSS custom properties that a Svelte action sets (`zoomStyle.ts`). The style policy allowed this only for the holo card. I added this one file and its four properties to that allowlist (`ZOOM_SOURCE`, `ZOOM_PROPERTIES`).
  - Icons: `minus`, `plus` and `expand-01` from the sprite. The zoom icons of Untitled UI need a download of `@untitledui/icons`.
  - On a phone, the zoom buttons are hidden, and a tap zooms. There is no two-finger pinch yet.
- Other options: A larger dialog (option A). A zoom library (a new dependency).
- Risk: The style allowlist is a little wider. Images of a thread that the room did not load are not in ← →.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · viktor/thread-context-menu · Thread row menu: link, mark done, reopen

- Agent: claude-opus-5-5
- Context: Viktor asked for a right-click menu on the sidebar's thread rows with two items: copy the thread's link, and "settle" the thread, because the automatic done detection misses some threads. He did not say which command to use, what happens to the open tasks, the words, or how the menu is built.
- Decision:
  - "Marcar como feita" / "Mark as done" (the words the app already uses) sends `epic.status` `done`, the status pill's command. `Book.setEpicStatus` closes every open task too, like the exact "Mark as done" message and the router. A done thread shows "Reabrir thread" / "Reopen thread" in place of it, which sends `epic.status` `doing`. Reopening does not open the tasks again.
  - `epic.status` gets an optional `via: "menu"`, so the `epic_status` event says `via: "menu"` instead of `"app"`. "Copiar link da thread" has no event: the browser has no analytics path of its own.
  - No "Desfazer" (Undo) after "Marcar como feita" (docs/design.md, Feedback 5). The status pill, which does the same thing, has none, and "Reabrir thread" in the Done tab undoes it. The row leaves the list without the `slide` animation, as with the status pill.
  - A new component, `ThreadMenu`, built from the studio `DropdownMenu` and opened at the pointer, like `RoomMenu`. The row uses `roomMenuTrigger` (right-click, a 500 ms long press, Shift+F10). `RoomMenu` is bound to the app navigation controller and to rooms, so it cannot show a thread. The studio `ContextMenu` was not used: its trigger must wrap the row, which already has a tooltip trigger, and its long press waits 700 ms.
  - The menu has no scroll lock (`preventScroll={false}`). With the lock, bits-ui turns off the pointer on the page, and the finger that ends a long press in the phone's drawer lands on the drawer's backdrop and closes the drawer.
  - The room's notice (`RoomScene`) moves from `z-30` to `z-50`, so that it shows above the phone's drawer and its backdrop.
- Other options: `epic.done` (keeps the open tasks, has no event). A new "settle" command (a second concept for done). Undo with a 5 s delay (needs an action in the room's notice). The studio `ContextMenu`.
- Risk: low
- Undo: Revert the commit. Old clients do not send `via`, and the server ignores a missing one.
- Status: open

### 2026-11-26 · fix/image-open-flash · How the image viewer opens without a flash

- Agent: Claude Opus 5.5
- Context: Gimenes #6014: on a phone, a tap on an image showed the dialog, then nothing, then the dialog again. He asked for adversarial reviews and simpler logic with the same UI. Three reviews and a frame probe found three causes: the loading dialog of `RoomScene` before the viewer chunk loads, the image gate of #5629 in `FileViewer` (it closed the dialog again on ←/→ and on later opens), and a first fit that animated from the image's own size.
- Decision:
  - Remove the image gate (`decoded`, `waited`, the 700 ms timer, the `new Image()` probe). Since #550 the stage has a fixed full-screen size, so the reason for the gate is gone. The dialog opens when the file's kind is known.
  - The zoom transition starts only two frames after the image loads. The zoom reset reads a primitive id, so a store update (a room message) does not reset the zoom.
  - A press (`pointerdown`) on a chat image or file loads the viewer chunk. The loading dialog shows only after 400 ms or on an error.
- Other options: Load the viewer chunk when the room opens (a fetch on every room visit, against "only on a view intent"). Draw the loading dialog as the dark stage (the swap still animates two dialogs).
- Risk: On a slow network, the dark stage is empty until the image loads. A viewer chunk that takes more than 400 ms still shows the loading dialog first.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/phone-topbar-b · The phone top bar in one line, with ⋮

- Agent: Claude Opus 5.5
- Context: Gimenes picked option B of the mockup (#6016, #6030, #6032, #6052): one line, a WhatsApp-like subtitle, the search and ⋮ at the end, "Iniciar chamada" in ⋮, and the room's logo in a thread too. He did not say how to count online people and agents, what a DM's subtitle is, or where the phone call button goes.
- Decision:
  - "N online" counts the other members that are online, not you. Agents count the room's agents that listen now (`presence.agents` with `listening`).
  - With nobody online and no agent, the subtitle lists the first names of the other members (5, then "e mais N"). A DM's subtitle is "online" only while the person is online.
  - ⋮ shows "Iniciar chamada" only while the room has no call (the old `callIdle` rule). The call button under the bar on phones is removed. With a call on, the call's panel and stage keep their controls.
  - The menu is the studio `DropdownMenu` (like the message menu), with a new Untitled UI icon `dots-vertical`.
- Other options: Count yourself in "online". Keep the avatars at the bar's end. Keep the call button under the bar.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · epics-delta · A resume sends only the threads that changed

- Agent: Claude Opus 5.5
- Context: Gimenes OK'd (#6066, #6079) sending only the changed epics on the "epics" resume (342 resumes of ~207 KB on 26/11). He did not say how the Book knows what the app has.
- Decision:
  - The Book keeps, in meta (`eh:<eh>`, the newest 20, list in `eh:kept`), the hash of each thread for every epics list it sent (a state or a live push). No schema change and nothing per client.
  - Live `epics`/`epicsPatch` pushes now carry `eh`, so the app keeps a hash that names its list (before, a push cleared it and the next resume got every thread).
  - Only an app that sends `ed=1` gets the delta (`epics` = changed ones, `epicsOrder` = all ids). An old app, or an `eh` the Book forgot, gets every thread as before.
- Other options: The app sends a hash per thread (long URLs, and the app would have to hash exactly as the Book). An `updated_at` per thread (a DO schema change; threads are built from several tables).
- Risk: medium (wire protocol). Old apps are unchanged; a bad merge falls back to the room's own threads and no eh.
- Undo: Revert the commit.
- Status: open

### 2026-11-26 · feat/phone-drawer-b · The phone drawer has only the threads and the pinned items

- Agent: Claude Opus 5.5
- Context: Gimenes approved the mockup `apps/phone-drawer-b.html` (#6117, #6123): Apps and Agents in ⋮, no strip under the bar in the sheet, and a drawer with only Mine · Open · Done, the threads and Fixados. He did not say what happens to the pinned items in the phone's Arquivos pane, or to rename and the account menu, which were in the drawer's top row.
- Decision:
  - The phone's Arquivos pane no longer shows Fixados. The drawer shows them, under the threads, like the desktop sidebar.
  - The room's chat is the first row of each tab (`data-room-title`, the home's 72px row shape), with the room's mark and what waits on you.
  - Rename and the account menu leave the phone drawer. The account is on the home. Rename stays on the desktop sidebar.
  - The ⋮ marks the open pane with the accent background.
- Other options: Keep Fixados in Arquivos too (the same list in two places). Add "Editar sala" to ⋮.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · ui/topbar-desktop · The desktop top bar: search and ⋮, ← in a thread

- Agent: Claude Opus 5.5
- Context: Gimenes asked (#6099, #6113, #6122, #6128; chip B in #6133) for the room's name to stay out of the sidebar's scroll, no ✎, the whole name row clickable with only the pointer, the panes and the call in ⋮ (only the search and ⋮ in the bar), and ← in an epic. He did not say what happens to a running call's button, the counts of the tabs, or the section titles that stuck to the top of the sidebar.
- Decision:
  - With people in the room's call, its green phone (`CallControls`) stays in the bar: it shows that a call is on and joins it with one click. With no call, "Iniciar chamada" is in ⋮.
  - The Doc's tasks ("2/4") and the number of reminders are at the end of their items in ⋮. ⋮ has no count of its own.
  - The room's name bar is `sticky` in the sidebar's scroll. The sticky section titles (Fixados) stick under it (`--sidebar-sticky-top`).
- Other options: The green phone in ⋮ too. A count on ⋮. A separate scroll area under the name.
- Risk: low

### 2026-11-26 · fix/runner-no-automode-prompt · The runner's Claude starts with auto mode off

- Agent: Claude Opus 5.5
- Context: After a restart, the room's Claude stopped at Claude Code's one-time question "Make auto mode your default permission mode?" and waited for an answer that nobody could give (Gimenes #6125: business users cannot open a terminal). The Claude Code docs have no setting that hides this question.
- Decision: The runner starts each Claude with `--settings '{"permissions":{"disableAutoMode":"disable"}}'` (a documented setting), only for that session. Tested on 2026-11-26 in the same account: the start with it did not ask, and the same start without it stopped at the question. The runner never answers the question for the person.
- Other options: Write the setting into `~/.claude/settings.json` (changes the person's own Claude too). Make the runner press "No" when it sees the question (the runner never answers a permission prompt). Answer it once by hand (each new machine asks again).
- Risk: low. In these sessions, shift+tab no longer offers auto mode; they run in bypass mode.
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/home-new-bottom-sheet · The phone home's + opens a sheet from the bottom

- Agent: Claude Opus 5.5
- Context: Gimenes picked option A of the mockup (#6146, #6161): the phone home's + opens a drawer from the bottom, not the 320px popover. He did not say how it closes or how big the rows are.
- Decision:
  - `NewMessage` gets `sheet`: the same panel in the studio `Sheet` (side bottom, up to 85% of the screen, the list does not scroll inside its own box). Only the phone home passes it; the desktop DM list keeps the popover.
  - It closes with a tap on the handle, a tap outside, or Esc. No drag to close yet (the room's drag handle belongs to RoomLayout).
  - Rows are 56px with 40px faces, and "Nova sala" has a round icon tile, like the Chats list.
- Other options: Full screen like WhatsApp. A drag gesture now.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/book-change-log · The change log has one row for each thing, written by triggers

- Agent: Claude Opus 5.5
- Context: Gimenes approved the change log in the room's DO (#6148, #6170). The plan in thread 2d8bcbba said "prune the log at 7 days" and "the 9 write paths". It did not say how the log is written or what the first consumer is.
- Decision:
  - One row for each thing (`UNIQUE (kind, ref)`): a change deletes the thing's row and inserts a new `rev`. The log is never longer than the room's things, so there is no pruning, and an old `rev` still finds every change after it.
  - SQLite triggers write the log (messages, acks, epics, tasks, files, pins, reminders, polls, votes, decisions, and the doc keys of meta). A new write path cannot forget it.
  - The trigger deletes, then inserts. Inside a trigger, the outer statement's conflict policy replaces the trigger's own, so `INSERT OR REPLACE` aborted under an upsert of meta.
  - The first consumer is the resume: with `rev`, the Book takes the changed messages from the log, not from the `edited` and `deleted` clocks. That also brings reactions back, which no clock records. The web app sends `rev` back.
- Other options: An append log pruned at 7 days (a stale cursor needs a full state). Writes from each write path (one forgotten path loses changes). A server-only PR with no consumer (nothing proves it).
- Risk: medium (a DO schema change: a new table and triggers). An app without `rev` resumes as before. A wrong `rev` falls back to the clocks.
- Undo: Revert the commit. The table and the triggers stay in each DO, with no reader; drop them in a later migration if needed.

### 2026-11-27 · feat/edit-room-single · One "Editar sala…" item, and the color in the edit dialog

- Agent: Claude Opus 5.5
- Context: Gimenes asked to remove Cor, Ícone and Renomear from the room menu and keep one "edit room" item that opens the dialog (#6162, #6163, "Já implementa e sobe" #6166).
- Decision:
  - `RoomMenu` has Marcar como lido · Editar sala… · Mover ▸ · Copiar link · Arquivar · Sair da sala. A DM has no Editar sala.
  - The edit dialog has the icon, then the color (no color + 6 dots, a click applies it at once, like the icon), then the name and Salvar.
  - "Editar sala…" works on any room. The rename goes through the open room's socket, so a room that is not open is opened first, and the dialog opens when the path arrives (`controller.askRename` / `syncPath`).
  - `tintDot` and `tintName` moved to `app-navigation/tints.ts`.
- Other options: Save the color with the name on Salvar. Allow renaming a room that is not open through a new API.
- Risk: low
- Undo: Revert the commit.

### 2026-11-27 · feat/runner-herdr-core · The app's runner uses herdr-core, an installed hc first, and moves the old herdr Claudes

- Agent: Claude Opus 5.5
- Context: Gimenes asked to migrate to herdr-core, with an `hc` in the app for people who do not have one (#6147). He did not say how the old herdr Claudes move, which `hc` wins, or what ↗ does with no window.
- Decision:
  - A new runner mode, `deco-chat herdr --core`: one terminal `vb-<room>` for each room that is on, in the room's folder, started with `--rm` so that its name is free when its Claude exits. A Claude in a terminal in that folder is adopted. `deco-chat watch` (the app) uses this mode when an `hc` starts, and then it does not start `herdr server`. `deco-chat herdr` with no flag stays the terminal mode, for the herdr plugin's tab.
  - An installed `hc` comes first (the Herdr app talks to it), else the app's `hc`. `watch` finds it in the usual folders, because an app opened from Finder has a short PATH, and gives it to the runner in `DECO_CHAT_HC`.
  - A room whose Claude still runs in a herdr pane of the terminal mode is not opened twice. When that Claude is free, it gets `/exit`, and its conversation opens again in herdr-core with `--resume`. If no herdr client is there (the app no longer ships herdr), a room whose old Claude session still runs (`~/.claude/sessions`) is left alone until that Claude ends.
  - The agent starts through the person's login shell (`$SHELL -ilc`), for their PATH.
  - The runner calls `hc` without the `HC_*` variables. With them, `hc send` marked the text as from another terminal, and Claude refused an `/exit` marked that way.
  - ↗ in core mode opens the Herdr app when it is installed. Else it answers with `hc attach vb-<room>`.
  - The app ships `hc` in place of herdr. Its LICENSE and THIRD-PARTY-NOTICES come from the same archive.
- Other options: Make `--core` the default of `deco-chat herdr` (the herdr plugin's tab would then open a second Claude for each room). Ship both herdr and `hc`. Leave the old herdr Claudes running (two Claudes in a room).
- Risk: medium. The first pass after the update closes free Claudes of the old mode and opens them again in herdr-core. A busy one is left until it is free.
- Undo: Revert the commit and release the app again. The Claudes in herdr-core keep running; the terminal mode then opens new ones in herdr.
- Status: open

## 2026-11-27 · fix/runner-herdr-app-spaces

- **Decision:** In herdr-core mode, when the Herdr app is open, the runner opens a room's Claude with `herdr-app do space.new` (a space with the room's name), not with `hc run`. A `vb-<room>` terminal with no pane moves into a space when its Claude is free (`/exit`, then `--resume`).
- **Options:** (a) a space of the app when the app is open; (b) always `hc run`, and the person attaches with `hc attach`; (c) always `hc run`, then `terminal.keep` to give it a pane.
- **Why:** Gimenes wants to see all the room Claudes in the Herdr app (#6208). A terminal from `hc run` has no pane in the app. Option (c) gives a pane in the shown space, not a space for the room.
- **Reviewer can change:** use `terminal.keep` instead of a restart, if a space for each room is not necessary.

## 2026-11-27 · feat/mobile-drawer

- **Decision:** One phone drawer: `web/lib/studio/drawer.ts` (timing, curve, drag math, `dragToClose`, `drawerPanel`), `DrawerHandle` (atom), and `Drawer` + `DrawerContent` (molecule, on bits-ui Dialog). The four bits-ui Sheets on phones use it. The room drawer keeps its own controller (history entry, `inert`, the slide that swaps to the doc sheet), but it takes its timing, its panel shape and its grab bar from the same files.
- **Options:** (a) a new drawer on bits-ui Dialog, and the room drawer shares the engine; (b) move the room drawer onto bits-ui Dialog too; (c) add drag to `SheetContent`.
- **Why:** New components, because no existing one has a drag to close or a side-independent drag (the room's drag works only from the top). Option (b) would rewrite the room's history and `inert` logic and its seeked slide, with a large risk for a small gain. Option (c) changes the desktop sheets too.
- **Reviewer can change:** move the room drawer onto `DrawerContent` later, if its controller can live with a dialog.

## 2026-11-27 · feat/drawer-one-flow

- **Decision:** The threads drawer of the room is a `Drawer` (portal, bits-ui dialog) like the four other phone drawers. One engine (`createDrawerMotion`) seeks paused CSS keyframes from one progress value, and one gesture binder serves the panel, the grab bar and the scrim. `geometry.ts` and `controller.ts` lose the side sheet: its drag, its scrim, its Escape, its swap with the doc pane and `bindHandle`. The doc pane stays a pane.
- **Options:** (a) the room's engine (seeked keyframes) for every drawer, with bits-ui only for focus and Escape; (b) a separate state machine file; (c) no bits-ui, with focus and Escape by hand.
- **Why:** Gimenes approved (a) (#6228) after three proposals (#6221). Seeked keyframes keep the look in the stylesheet (no inline style, no Web Animations). bits-ui keeps the focus trap and the layered Escape. A separate state machine adds a file for five states that fit in the engine.
- **Reviewer can change:** add history entries to the four other drawers (Back closes them) through the same `onOpenChange`.

## 2026-11-27 · fix/topbar-obvious

- **Decision:** Gui decided (#6295) that the Doc and Pessoas are always visible in the top bar. My choices: on desktop they are buttons with their text (`tab` variant, pressed when open), and the call is a phone icon in the bar too. ⋮ keeps Arquivos, Apps, Decisões and Lembretes. On phones, the Doc and Pessoas are icons before the search, and the call stays in ⋮, because the phone bar has little space. The rule is in `AGENTS.md` (rule 14) and in "Obvious before clean" in `docs/design.md`, with a DOM test.
- **Options:** (a) Doc and Pessoas visible, the rest in ⋮; (b) all the panes visible as tabs (the bar before #565); (c) a side rail with all the panes (Valls's T3 idea, #6297).
- **Why:** (a) is the smallest change that does what Gui asked. (b) gives back the long row of tabs that #565 removed. (c) is a larger redesign that Gui and Gimenes must decide.
- **Reviewer can change:** show more panes as buttons, or move to a side rail.

## 2026-11-27 · feat/agent-kinds

- **Decision:** A new file `shared/agentKinds.ts` holds the agent kinds (`claude`, `codex`, `agy`, `opencode`) and the parser of what a machine reports. The CLI, the server and (later) the app import it.
- **Options:** (a) a new shared file; (b) put it in `src/delivery.ts` next to the machine ids; (c) one copy in the CLI and one in the server.
- **Why:** The CLI, the server and the app need the same list. `src/delivery.ts` is server-only, and two copies can drift.
- **Reviewer can change:** move it into an existing shared file if one fits better.

## 2026-11-27 · feat/agent-personas

- **Decision:** The migration makes each machine's runner kind into a "main" agent. A main agent follows "Ligar Claude" (`members.claude_on`) in a room where it has no switch. An agent that the person adds is off where it has no switch.
- **Options:** (a) main agents follow `members.claude_on`; (b) copy every room into `persona_rooms` once; (c) no row = off for all agents.
- **Why:** (a) keeps what each person has today without a bulk write to production, and a new room behaves as before. (c) turns off the Claude in every room where the machine switch was never set.
- **Reviewer can change:** run a one-time copy (b) and drop `main`.

- **Decision:** A runner that does not say which agent it runs (all CLIs before step 4) gets each room on when any agent of its machine is on there. A runner that says its kind (`machine.agent`) gets only the agents of that kind.
- **Options:** (a) any agent of the machine; (b) only `claude` agents; (c) close the room for older runners.
- **Why:** an older Codex runner (`--agent codex`) does not say its kind. (b) closes all its rooms.
- **Reviewer can change:** (b) after all runners have step 4.

- **Decision:** The routes are `/api/personas`, not `/api/agents`.
- **Options:** (a) `/api/personas`; (b) `/api/agents` (the user-facing word).
- **Why:** `/api/agents` and `DELETE /api/agents/:id` already list and revoke the connected Claudes (OAuth grants).
- **Reviewer can change:** rename both if the grants move.

## 2026-11-27 · feat/agent-personas-ui

- **Decision:** A new organism `web/features/agents/AgentPersonas.svelte` shows your agents in the "Your agents" popover (`AgentFoot.svelte`). When you have agents, it replaces the machine rows. Cloud sandboxes keep their machine rows.
- **Options:** (a) a new organism inside the popover; (b) more branches in `AgentFoot.svelte`; (c) a new pane.
- **Why:** `AgentFoot.svelte` was already 430 lines with the machine rows. Gimenes asked to keep this popover (#6269).
- **Reviewer can change:** remove the machine rows from `AgentFoot.svelte` when every person has agents.

- **Decision:** In "Adicionar agent", the machine and the agent are lists of option rows, not Select menus. Rename and Remove are in a ⋮ menu on each row. The switch stays visible.
- **Options:** (a) option rows; (b) Select menus inside the popover.
- **Why:** a menu inside a popover inside the phone drawer is three layers. Option rows show each agent's version, and "not installed" or "soon", at once.
- **Reviewer can change:** use Select menus if the list of machines gets long.

## 2026-11-27 · fix/question-other-hang

- **Decision:** When the person picks "Outro…" on their Claude's question, the button has no ✓, and a line under the choices says "Escreva sua resposta na caixa de mensagem e envie. Seu Claude espera por ela." The reply box opens empty, as before.
- **Options:** (a) the line plus no ✓; (b) only a different placeholder in the reply box; (c) send "Outro" as the answer at once and let the Claude ask again.
- **Why:** A person read the filled ✓ as "answered", and their Claude waited until the hook timed out (Gui #6344). (a) says it next to the button that they clicked. (b) is far from the click and easy to miss. (c) costs one more round trip, and the Claude gets no answer.
- **Reviewer can change:** put the hint in the reply box too, or send a typed answer from a field inside the question.

## 2026-11-27 · feat/runner-per-agent

- **Decision:** The main runner starts one child runner for each other agent of its machine. The main runner keeps serving the main agent of its kind with its old files.
- **Options:** (a) child runners started by the main runner; (b) the app (`deco-chat watch --menu`) starts one runner per agent; (c) one runner opens all agents in one loop.
- **Why:** (a) works in every mode (herdr terminal, herdr-core, Herdr app) and needs no change in the app. Keeping the old files for the main agent keeps every open Claude and its conversation. (c) needs a rewrite of the three sync loops.
- **Reviewer can change:** move the start to the app (b) if the herdr tab mode goes away.

## 2026-11-27 · feat/rail-folders

- **Decision:** Rail folders are a new table `rail_folders` (per email) and a new column `members.rail_folder`. `books.folder` is not used: it is the room's project folder, the same for all members. One write, `POST /api/rail`, saves the whole rail (rooms and folders, in order), so a drop that makes, joins or leaves a folder is one request.
- **Options:** (a) the whole rail in one write; (b) one endpoint for each change (create, add, remove, delete, reorder).
- **Why:** (a) keeps the order and the folders always together. The old `POST /api/rooms/order` stays for older tabs.
- **Reviewer can change:** split into small endpoints if a rail gets too big for one write.

- **Decision:** New molecules `RailFolder.svelte`, `FolderMenu.svelte`, `FolderSettings.svelte` and `TintPicker.svelte` (the color swatches, moved out of the room's edit dialog so the folder dialog uses the same). `SortableList` gets a `manual` mode: the rail decides what a drag does from the pointer (the middle of a tile = together, an edge = before or after).
- **Options:** (a) a manual mode on `SortableList`; (b) a second drag component for the rail.
- **Why:** dnd-kit's sort cannot tell "on a room" from "next to a room". (a) keeps one drag component.
- **Reviewer can change:** the 25% / 50% / 25% zones of a tile.

- **Decision:** "Mover ▸ Nova pasta" in the room menu makes a folder with that one room. A folder that a drag leaves with one room dissolves.
- **Options:** (a) allow a one-room folder from the menu; (b) no "Nova pasta" in the menu.
- **Why:** the request asks for "Nova pasta" in the menu. A room needs a folder to go into before another room can join it.
- **Reviewer can change:** dissolve one-room folders always.

### 2026-11-27 · feat/capy-app-icon · The home-screen app icon is a capybara on lime

- Context: The human approved a capybara on the deco lime (`#d0ec1a`) as the home-screen icon. The browser tab keeps `public/favicon.svg` (the deco mark), unchanged.
- Decision: `apple-touch-icon.png` (180), `icon-192.png` and `icon-512.png` are the approved capy PNGs, full bleed. The maskable icons put the capy at 80% size, centered horizontally and resting on the bottom edge (its body leaves the art there), on full lime: `icon-maskable-332.png` (Android launcher) and the new `icon-maskable-512.png` (the desktop manifest's `maskable` entry, which used `icon-512.png` before). `icon-splash-512.png` is the same layout with the lime keyed out to transparent and cut to the 80% safe circle. `og/icon.html` and `og/icon-splash.html` made the old deco-mark icons; they are gone, the PNGs are the source now. The icon URLs did not change (no cache-busting query in the app); Chrome updates an installed app when the icon bytes change, iOS only when the app is added again.
- Other options: Keep `icon-512.png` as the desktop maskable icon (the safe-zone crop would cut the ear and the glasses). A lime disc behind the capy on the splash.
- Risk: low. People who already installed the app may have to add it again to see the new icon.

## 2026-11-27 · feat/rail-call-indicator

- **Decision:** A call that is on shows on the rail and the phone list as a solid green circle with a speaker (`CallBadge.svelte`, `bg-success`, the green of the call's own line and buttons), on the rail inside the tile's top right corner. Every red number on the rail (rooms, folders, DMs, the cube) now sits inside the bottom right corner, with or without a call (Discord's layout, Valls' reference). Both are 16px and reach 2px past the tile (`web/features/rooms/railBadges.ts`), so two tiles in a row (10px apart) never touch. The phone's bigger avatar keeps the red number top right and the speaker off the bottom right. The Book DO writes who is in the call to a new column `books.in_call` (a JSON array of emails, null without a call) only when the people change, and pokes the members (`t: "me"`), like the busy ✻. `/api/me` sends their names.
- **Options:** (a) a D1 column written on a change of people, read with the room list; (b) a new poke kind that carries the call; (c) the rail asks each room's DO.
- **Why:** (a) uses the refresh that the rail already has, and needs no new message or polling. The recorder and changes of tracks write nothing. A new component because no badge had an icon: `PresenceDot` is a dot, `WaitBadge` a number. On a DM's avatar the badge takes the place of the online dot.
- **Reviewer can change:** the lime brand green (the online dot) in place of the success green; a pulse.

### 2026-11-27 · feat/agents-list-sessions · Sessions opened by hand are in "Seus agents nesta sala", with their own switch

- Agent: Claude Opus 5.5
- Context: Gimenes saw "2 ouvindo" and two agents in the @ list, but one row in "Seus agents nesta sala" (#6415, #6444). The list showed only the saved agents (`personas`). A session opened by hand with `/deco-chat:listen` also runs the CLI on a computer and gets a @name, but it was not listed. Gimenes: list every agent with its computer, no matter how it was opened (#6453).
- Decision:
  - `RoomAgent` gets `persona` (the saved agent it is a process of; null = opened by hand).
  - The list adds a row for each of your sessions that listens here, has a computer, and is no saved agent's process: "@claude-3", "Claude Code · bugmac", and a switch. It has no ⋮ (nothing to rename or remove; it ends with its terminal).
  - The switch is the session's own (`agent_rooms.delivery`). Before, a session on a computer always followed the computer's switch, and the server refused its own. Now its own switch wins when it is set. The computer's switch and "all" clear these overrides, so they still turn everything on or off.
- Other options: Show the row without a switch ("segue o computador"). Make each session a saved agent when it starts.
- Risk: medium (delivery rule)
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/agents-hover-actions · Rename and remove of an agent on hover, no ⋮

- Agent: Claude Opus 5.5
- Context: Gimenes asked that no agent row in "Seus agents nesta sala" have a ⋮, and that a pencil and a trash show on hover (#6487).
- Decision: The two icon buttons sit between the name and the switch. They take no space until the row has the pointer or keyboard focus (`group-hover`, `group-has-focus-visible`), so the machine name is not cut at rest. On a device with no hover they always show. The trash removes at once, as the old menu item did. A session opened by hand has neither: it ends with its terminal.
- Other options: Keep the space for the icons at all times (cuts the machine name). Show the icons over the text.
- Risk: low

### 2026-11-27 · fix/question-answer-locally · A Claude's question goes to the room and to the app at the same time

- Agent: Claude Opus 5.5
- Context: Gabriele (Circulei) uses the Claude desktop app. When her Claude asked a question (AskUserQuestion), she could answer only in the room: "ele só aceita se eu respondo no chat". `question.sh` was a PreToolUse hook. Claude Code showed its own question only after the hook ended, which took up to 10 minutes.
- Decision:
  - `question.sh` is a PermissionRequest hook now (matcher `AskUserQuestion`). Claude Code shows its question while this hook runs (tested: it shows in 2 s). The first answer wins.
  - An answer from the room: the hook returns `allow` with `updatedInput.answers`. This is the documented way to answer AskUserQuestion from a hook. Before, the hook returned a `deny` with the answer as the reason.
  - An answer in the terminal or the app: Claude Code does not end the hook (tested). The hook reads the session transcript every 2 s. When the result of the question is there, it closes the question in the room ("foi pro terminal") and exits.
  - `permission.sh` (matcher `.*`) skips AskUserQuestion, so the room never shows "Aprovar / Negar" for a question.
- Other options: Post to the room only when nobody uses the app (no signal for that). A shorter wait in the room before the app asks.
- Risk: low. If Claude Code changes the transcript format, the room question stays open until the wait ends, the same as before.
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · fix/hooks-room-without-git · The question hooks find the room without git

- Agent: Claude Opus 5.5
- Context: Gimenes's agent in deco-blocks-product asked every permission in the terminal (#6490). Its folder (`~/Projects/deco-cms-v8`) has `.deco-chat`, but it is not a git repo. `permission.sh`, `question.sh` and `notify.sh` began with `git rev-parse --show-toplevel || exit 0`, so they never ran in a room folder that the runner made. Gimenes chose the three-step plan (#6514); this is step 1.
- Decision:
  - The hooks use `DECO_CHAT_ROOM` when it is set, else `.deco-chat` or a room link at the git root, else in the current folder. They do not look in parent folders, because the CLI does not either: a hook that finds a room the CLI cannot post to does nothing useful.
  - The runner (terminal mode, `coreArgv`) starts each agent with `DECO_CHAT_ROOM=<room>`. The CLI uses it as the last fallback in `roomHere`.
  - Plugin 0.25.9, CLI 1.7.14. The runner part reaches the app machines with the next tray release.
- Other options: Make every room folder a git repo. Look in parent folders.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/question-current-thread · A terminal stuck at a menu no hook saw asks in the room

- Agent: Claude Opus 5.5
- Context: Step 3 of the plan Gimenes chose (#6508, #6514). Some menus never reach a plugin hook: the Claude in Chrome site question, "Make auto mode your default?". The terminal waits there and nobody sees it. Step 2 (the question goes to the thread where that Claude works) was already in `Book.agentPost` (`askThread`), so it needed no change.
- Decision:
  - The runner (terminal mode, `herdrCoreSync`) reads its own terminal when it has been `blocked` for 20 s. If the foot of the screen is a menu (`1. …`, `2. …`, `cli/menu.ts`) that the hooks do not handle (`HOOKED_MENU`: "Do you want to proceed", AskUserQuestion, a plan), it posts "❓ Seu Claude pergunta no terminal: <question>" with the options as choices.
  - It posts as that Claude (`CLAUDE_CODE_SESSION_ID` = its session), so the server puts it in that Claude's current thread, and only the person can answer.
  - The answer comes back as the option's number key (`hc keys`). When the terminal moves on without it, the room question closes.
  - CLI 1.7.15. It reaches app machines with the next tray release.
- Other options: Answer some menus by itself (always "Allow"). Ask for every blocked screen, also the hooked ones.
- Risk: medium (it types into the agent's terminal, only the option the person picked)
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/deco-chat-names-wave1 · The CLI and hooks accept the deco-chat names (wave 1)

- Agent: Claude Opus 5.5
- Context: Gimenes chose to move the `deco-chat` names to `deco-chat` in 4 waves (#6527, #6547, #6556: wave 1, package `@decocms/chat`). Wave 1: both names work and nothing breaks. The server already reads `x-deco-chat-*` and `x-deco-chat-*` (#545).
- Decision:
  - The CLI copies each `DECO_CHAT_<X>` onto `DECO_CHAT_<X>` at start, so the new name wins in every read and every child process (hooks, runner, tray).
  - Home: `~/.deco-chat` when it exists, else `~/.deco-chat`. Nothing creates `~/.deco-chat` yet; wave 2 moves it.
  - A folder's room: `.deco-chat`, else `.deco-chat`, in the CLI (`ROOM_FILES`) and in the hooks. New links still write `.deco-chat` unless `.deco-chat` is there.
  - The hooks take `DECO_CHAT_ROOM` and `DECO_CHAT_HOME` too.
  - `chat.decocms.com` also installs a `deco-chat` command (the same file). The `@decocms/chat` package needs npm Trusted Publishing set up for that name by a person with access to the npm org, so it is not published here.
  - CLI 1.7.16, plugin 0.25.10.
- Other options: Rename everything at once (breaks every installed CLI, hook and linked repo).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/unread-thread-bold · An unread thread has a bold title

- Agent: Claude Opus 5.5
- Context: Valls: a room's notification that is not a mention does not say where in the room it happened; the thread's name can be bolder.
- Decision:
  - The Book keeps, per person and thread, the newest message they saw there (`thread_reads`, in the Book's SQLite). The thread that a tab shows is read (`?t=` on the socket, then the new `thread.open` command), and so is what arrives in it.
  - A person seen for the first time starts with nothing unread: old threads do not all turn bold after the deploy.
  - What counts is the room dot's rule: not your own words, not a quiet line, not a reminder for someone else. An agent's line counts, your own Claude's too.
  - The title is `font-bold` (600): the theme's `font-semibold` is 500, the open row's weight, so it does not show. The read rows keep their color (Valls: no gray-out). On a phone only the title is bold, not the preview.
- Other options: Keep it in the browser (localStorage, like recent threads): not the same on another device. A count or a dot per thread.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · feat/ask-in-user-center · "Seu agent espera você" moves to the user center

- Agent: Claude Opus 5.5
- Context: Gimenes #6602, #6617, #6647: move the "Your agent is waiting for you" card from the top of the chat to the user center, with the answer buttons. The card showed only in the room of the question, and only when the person was in another thread.
- Decision:
  - A new row, `AskRow` (`web/features/user-center/`), reads the `a<msg>` waits of `/api/me` (every room). It shows the oldest question, its room and thread, the options as buttons and "Ver". With more questions the title counts them ("3 agents esperam você"); the next one shows after an answer.
  - A button sends the option as a reply to the question in its thread, as the room's buttons do (`answerAsk`, the same command as the Home's `inbox.answer`), then reads `/api/me` again.
  - It sits after the invites and requests, before "Your agent" and the account, on the home and room sidebars and in the phone's Chats list. The phone's count adds one for it, however many questions wait.
  - The card in `AgentBanners` and `pendingAsk` are removed.
  - New component, because no existing row has buttons that come from data (`Requests` has fixed Aceitar / ×).
- Other options: One row per question. Only "Ver", with no answer buttons (Gimenes chose the buttons).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · JonasJesus42/calls-improvement · The live transcript of a call

- Agent: Claude Opus 5.5
- Context: Jonas approved a live transcript in the thread of the call. Speech must never become an instruction to an agent.
- Decision:
  - A part is one person's turn (`liveCut`, `recorder/container/attribute.ts`), not a fixed time (Jonas, #6682). It starts when a person speaks (the green ring on the stage). It ends when that person is quiet for 1.2 seconds, or when another person speaks and they do not. When nobody speaks, no part records, so silence does not go to Whisper. A turn longer than 2 minutes is cut, so that one file stays a size that Whisper takes. The page records each part with a new audio `MediaRecorder`, so each part is a file of its own.
  - The transcript at the end of the call is the text of the live parts: Whisper gets each minute of speech only one time. If a live part failed, the container transcribes all the audio again in parts of 5 minutes, as before. Whisper has less context on a short turn, so the final text can be a little less good than on parts of 5 minutes.
  - A line has the kind `transcript`. The server checks for "typed by this person" changed from `kind !== "agent"` to "no kind" (`agentRead`, `roleWake`), so a new kind never counts as an instruction.
  - The chat finds the person by the first name that the stage shows (`Book.callTranscript`). A name that is not one person of the call (or two people with that first name): @vibe posts the line with the name.
  - The lines are quiet: no unread mark, no wake, no router, no mention mail.
  - The person who spoke can edit or delete their line, as any message of theirs. It keeps its kind.
  - The `track()` event `call_transcript` comes from the Worker, because the browser app has no event path.
- Other options: Parts of a fixed 15 seconds (the first version: words cut at the edge, silence paid). Cut the parts from the growing webm with ffmpeg (each cut decodes the file from the start). The person's email on the call tiles (a change to the stage). Lines as @vibe only (not as the person).
- Risk: low (only rooms in `CALL_RECORD_ROOMS`)
- Undo: Revert the commit.
- Status: open

### 2026-11-27 · JonasJesus42/calls-improvement · Call settings: audio cleanups, volume per person, camera, sound test

- Agent: Claude Opus 5.5
- Context: Jonas (#6630, #6644): configure the microphone and its cleanups, adjust the camera, and set the volume of each person past 100%, as on Discord.
- Decision:
  - The three browser cleanups (noise reduction, echo cancellation, automatic gain) are each on by default, with a switch in "Mais opções" › "Tratamento do áudio". A change in a call opens the microphone again with the new constraints (`useMic`), because Chrome does not apply them to a live track.
  - The volume per person is 0% to 200%, from the tile's right-click menu. Up to 100% it is the element's `volume`. Past 100% the voice goes through a Web Audio `GainNode`, and a muted element keeps the remote track alive (Chrome gives Web Audio silence otherwise). No limiter: a voice past 100% can clip, as on Discord.
  - The camera's dialog lists the cameras when there is more than one, and "Espelhar minha imagem na call" mirrors only my own tile, for me. The preview is not mirrored: it shows what the others get.
  - No camera quality option: a higher camera resolution costs SFU bandwidth for each person in the call. Jonas decides.
  - The level meter is my raw microphone's RMS in dB, -50 to 0, on the existing speaking timer (200 ms). "Ouvir meu microfone" plays the track that the call sends, after the cleanups.
- Other options: Always route every voice through Web Audio (one path, but a risk to the voice of every call). `applyConstraints` for the cleanups (Chrome ignores it for these).
- Risk: medium (the microphone path of every call)
- Undo: Revert the commits.
- Status: open

### 2026-11-27 · JonasJesus42/calls-improvement · A switch for the live transcript of a room

- Agent: Claude Opus 5.5
- Context: The task "Filtro de segredo em cada linha, e um jeito de desligar por sala" (thread d8fb8cf2). The secret filter was already on each line (`findSecret` in `Book.callTranscript`). The room had no way to turn the transcript off.
- Decision:
  - The switch is in the ⋮ menu of the call ("Transcrição ao vivo nesta sala"), below the audio settings. It shows only in a room whose calls are recorded.
  - It is one value for the whole room (`call_transcript_off`), and each member can change it, as each member can start a call. It stays until somebody changes it.
  - When it is off, the chat drops the lines (`Book.callTranscript` returns 0). The recorder still sends the audio to Whisper, because the transcript at the end of the call (for Grain) is made of the same parts. So the switch does not change the cost.
- Other options: A switch in the room settings (people look for it during a call, not there). Only the person who started the call can change it. The recorder stops the live parts when it is off (then the end of the call transcribes all the audio again: same cost, more code).
- Risk: low
- Undo: Revert the commit.

### 2026-11-27 · feat/cli-decochat · The CLI moves to @decocms/chat, commands deco-chat and deco-chat

- Agent: Claude Opus 5.5
- Context: PR #544 (Nov 26) moved the CLI to the npm package `@decocms/chat` with the command `decochat`. Then Gimenes chose `deco-chat` (#6547) and asked to update #544 with it and publish (#6702). `@decocms/chat` 1.8.0 was published by hand, and its Trusted Publisher (decocms/chat, publish-cli.yml, npm publish) was set up today; npm validates it at the first publish, before Nov 29.
- Decision:
  - #544 rebased on main (after wave 1, #605). The commands are `deco-chat` and `deco-chat`; `decochat` (only in the hand-published 1.8.0) is not kept.
  - `publish-cli.yml` publishes `@decocms/chat`, then the same build as `chat.decocms.com`, and skips a version that npm already has.
  - The update (`deco-chat update`, the listen notice, the app's "Instalar atualização") installs `@decocms/chat` and removes `chat.decocms.com` first. `setup.sh` and `install.sh` do the same.
  - The CLI sends the `x-deco-chat-*` headers (the server reads both since #545).
  - CLI 1.8.1.
- Other options: Keep `decochat` too.
- Risk: medium (the update removes the old npm package before it installs the new one)
- Undo: Revert the commit; `chat.decocms.com` keeps getting the same build.
- Status: open

### 2026-11-27 · feat/growth-app · Growth numbers for a pinned room app

- Agent: Claude Opus 5.5
- Context: Gimenes asked for deco.chat's growth info, as an app pinned in the room (#6731, #6735). A room app cannot read metrics: the only report tools are the yesterday-only `metrics` markdown, `deco_chat_ai_spend` and `deco_chat_infra`.
- Decision:
  - A new route `GET /api/metrics/growth?room=&days=` and the room app tool `deco_chat_growth`, the same path and the same access check as `deco_chat_infra` (report rooms, members only).
  - Counts only: no e-mail leaves `growthMetrics` (src/reports.ts), unlike `adminOverview`, which lists people.
  - Per São Paulo day for 2 × window days (default 30); the window's funnel counts people (distinct `user`), not events, except visitors, which is the sum of each day's visitors (the visitor id changes every day).
  - The app (apps/growth.html) is a room file, not in the repo, like apps/infra-monitor.html.
- Other options: Snapshot numbers baked into the app; or open the admin MCP's `adminOverview` to the room.
- Risk: low (read-only, same access as the other report apps)
- Undo: Revert the commit and delete apps/growth.html from the room.
- Status: open

### 2026-11-28 · JonasJesus42/transcript-stray · The live transcript drops short parts in another language

- Agent: Claude Opus 5.5
- Context: Jonas (#6760): drop the words that Whisper writes for noise. The local recorder test gave "That's all.", "A bientôt" and "And I'll do that one." in a call in Portuguese.
- Decision:
  - A live part of 3 words or fewer whose language is not the call's is dropped (`strayPart`). The call's language is the one with the most words so far (`callLanguage`), and is known from 4 words on. Before that, nothing is dropped.
  - Not the model's no-speech score: Workers AI gives 0 for each piece with `vad_filter` on (measured).
  - Not a list of phrases ("Tchau, tchau.", "Até a próxima."): a person can say them.
- Other options: Drop every part of 1 or 2 words (loses "Sim."). A list of known phrases.
- Risk: low (only short parts in another language)
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · fix/nested-threads · Threads nest again: a thread starts from the message that asked for it

- Agent: Claude Opus 5.5
- Context: Gui (#6781): "alguem regrediu … o sistema de threads ser em árvore. Isso não é por acaso, e não deve ser mudado sem ser discutido … volte a ter threads nested, onde SEMPRE a origem da thread é a mensagem original." #343 (Nov 23) made every thread start from a message in `main`. A thread from a message inside a thread got a new line in `main`, away from where it was asked.
- Decision: `Book.threadOrigin` returns the message itself, in any thread. Only a thread with no message gets a line in `main`. This holds for "Criar thread", the `epic` command and an agent's `start_thread`. The threads that #343 made stay as they are. `epicsFrom` still finds them through their line.
- Other options: none. Gui asked for this result.
- Risk: low. The sidebar and `epics().parent` already showed sub-threads (the threads from before #343).
- Undo: Revert the commit, and discuss it with Gui first.
- Status: open

### 2026-11-28 · feat/agents-callable · The agents route sends one list of the @names you call here

- Agent: Claude Opus 5.5
- Context: Gimenes (#6809, "Faz o resto"): the agents list, the footer, the @ list and the count each applied their own rule to `personas` and `agents`, and disagreed (2 agents in the list, 1 in the @ list, "2 ouvindo" in the footer).
- Decision: `shared/callable.ts` builds `callable`: one row per @name (your agents with or without a process, your hand sessions while they listen, the room's sandboxes), with one rule: `listening` = the switch is on and a process waits here. `GET /api/books/:id/agents` sends it next to the old fields. The app moves to it in the next PR; `agents` and `personas` stay until every open tab has the new app.
- Other options: compute the rows only in the app. The server copy lets the CLI and future clients read the same rule.
- Risk: low. A new optional field; nothing reads it yet.

### 2026-11-28 · perf/files-patch · A files change sends only the changed files (filesPatch)

- Agent: Claude Opus 5.5
- Context: The `files` socket event was 23.4 MB in one day (245 sends of about 96 KB). The request was a `filesPatch` event for each file change. But uploads already send only the new file (`fileAdd`, Nov 10), and no live change sends `files`. The only sender of `files` is the answer to `files.get`. The app asks for it when it needs all the files and `filesAll` is not true. A resume with a file or pin change sent the short list again and set `filesAll` to false, so the next look at the files asked for all of them again.
- Decision:
  - A resume of an app that sends `fp=1` gets `filesPatch: { changed, removed }` in the `state`, in place of the short list: the files changed after its `rev` (src/bookChanges.ts), plus the pinned files when a pin changed. The app merges it into the list it has and keeps its `filesAll`. More than 200 changed files: the short list, as before.
  - A deleted message's files go out live as `{ t: "filesPatch", changed: [], removed, filesN }`. Before, no event went out and the files stayed in each open list until a reload.
  - `files.get` still answers with the full `files` list. `fileAdd` stays for uploads.
  - The patch is gated by `fp=1`, as `ed=1` gates the epics delta: an old app gets the short list as before.
  - An old tab does not know the live `filesPatch` event. Its socket handler throws "Invalid room event" for that one message and goes on; that tab keeps the deleted files in its list until a reload, as before this change.
- Other options: Send a patch in place of the full answer to `files.get` (the app has no full list to patch on a first open). Send a patch to old apps too (they would miss the new files until a reload).
- Risk: low (a merge bug shows a stale file list; `files.get` still gives the full list)
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · fix/permission-bubble · A permission request reaches the room from any folder where a listen runs

- Agent: Claude Opus 5.5
- Context: Gui (#6816): his Claude Code asked for permissions in the terminal, and the request did not show in the app. Gimenes (#6828): use the same Aprovar mechanism of the user center, fix the plugin. The hooks ran only in a folder linked to a room (`.deco-chat`, `.deco-chat` or a room link). A Claude started with `/deco-chat:listen <room>` in another folder got no room, and the hook stopped without a word. A post that the secret filter refused also stopped it.
- Decision: The CLI fills in `room_id` from the lock of this agent's live `listen --room` when the folder has no link (`cli/listeningRoom.ts`). The three hooks also continue when such a lock exists. If the post is refused, `permission.sh` posts again with the tool name only, still with Aprovar / Negar.
- Other options: post the request to every room that the person listens to (noise), or tell the person in the terminal only (the problem as it was).
- Risk: low. Without a live listen and a link, the hooks stop as before.
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · perf/state-socket · One-shot answer sockets open light

- Agent: Claude Opus 5.5
- Context: Gimenes (#6823, "a, depois b"): find who still gets the full room state over the socket. On 27–28 Nov, 298 sockets in one day got a full `state` with no resume (44 MB, 24 people). Each open with `lite=1` costs about 64 bytes. The sockets that open without `lite` are the peek sockets: the user center answer (`answerAsk`), the Inbox commands (`inbox.ts`) and the task workspace. The first two send one command and close, so the 110 KB state that they get is not used.
- Decision: `answerAsk` and the Inbox commands open with `lite=1`. `ws_state` also records `peek`, so the next report shows how much of the rest comes from the task workspace and how much from the main app's fallback (HTTP room failed, then a socket without `lite`).
- Other options: also move the task workspace to the HTTP snapshot. It uses the state, so that change is bigger; the new `peek` dimension shows first if it is worth it.
- Risk: low. A lite socket takes commands as before; only its first event changes (hello in place of state).
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · feat/agent-mention-chip · @claude in a sent message is the author's agent chip

- Agent: Claude Opus 5.5
- Context: Gimenes: `@claude` that he writes is a chip in the composer. In the sent message it must be the same chip for him, and other people must read "Gimenes's claude" ("claude de Gimenes"). The text stays `@claude`.
- Decision:
  - A mention in a person's message is an agent chip (`agent-mention` node) when its tag is an agent's name (`AGENT_HANDLE`: `claude`, `codex-2`, `agent`) or one of the author's agent names that the room knows. These names come from the agents of the room (`GET /api/books/:id/agents`: `agents` and `callable`) and from `agent_name` of the agents' messages (`roomAgentNames`). The owner is always the author, because names are per person (`src/agentNames.ts`).
  - `AGENT_HANDLE` wins over a member whose first name is the same (a member "Claude Monet"), because the router reads `@claude` as the agent. A known name that is not `AGENT_HANDLE` (`reviewer`) comes after the people.
  - The composer also tints a tag that matches `AGENT_HANDLE`, before the agents data loads, so the composer and the sent message agree.
  - Agents' and @vibe's messages do not get agent chips.
  - The chip is not a link (a click does nothing). Its style is the people mention's style.
- Other options: resolve the owner from the room's presence only (then old messages lose the chip when the agent leaves); open the owner's DM on a click.
- Risk: low. Only the rendering changes; the stored text and the router stay the same.
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · rename-wave-2 · New things get the deco-chat names (wave 2)

- Agent: Claude Opus 5.5
- Context: Gimenes approved wave 2 of the rename (#6527): what setup makes uses the new names, `~/.deco-chat` moves to `~/.deco-chat`, and the plugin is `deco-chat`, with `deco-chat` still working. Wave 1 (#605) made everything read both names.
- Decision:
  - The folder: `cli/home.ts` moves a real `~/.deco-chat` to `~/.deco-chat` with one rename, only when `~/.deco-chat` is missing. Then it links `~/.deco-chat` to it (a junction on Windows). If the rename fails, the CLI keeps the old folder. If the link fails, the folder moves back. Two CLIs at the same time: one rename wins, the other uses the result. An empty folder that an old process makes in the gap is replaced by the link. `install.sh` writes into an old `~/.deco-chat` that is still there, so the CLI moves it on its first run. It also adds `bin/deco-chat` beside `bin/deco-chat`.
  - The plugin: the marketplace keeps its name `deco-chat`, because Claude Code keys each install by `<plugin>@<marketplace>` and documents no move for a marketplace rename. The plugin is `deco-chat@deco-chat` (`claude-plugin/`). The entry `deco-chat` is a stub (`claude-plugin-deco-chat/`): `/deco-chat:listen` and `/deco-chat:setup` point to the new commands, and its only hook installs `deco-chat@deco-chat`. It has no room hooks, so no hook runs twice. I did not use the marketplace `renames` map: with it, `/deco-chat:listen` stops at once, and the CLIs that are already installed still type it.
  - The runner installs `deco-chat@deco-chat`, updates an installed `deco-chat@deco-chat` to the stub, and types `/deco-chat:listen` (else `/deco-chat:listen` when only the old plugin is installed). In Codex, it adds `deco-chat@deco-chat` only when neither plugin is there, because Codex does not get the stub by the runner.
  - The texts say `deco-chat`. Where an agent must type the command, the hooks and the runner use `deco-chat` when the machine has only that command.
  - The runner gives `DECO_CHAT_ROOM` and `DECO_CHAT_HC` to its children. The menu bar app gives `DECO_CHAT_HERDR_DIR` and `DECO_CHAT_TRAY_VERSION` to the CLI that it ships. The CLI still copies each `DECO_CHAT_<X>` onto `DECO_CHAT_<X>`.
  - The CLI writes `.deco-chat` for a new link. A folder that has only `.deco-chat` keeps it. Internal names stay: the herdr plugin id `deco-chat`, the hc label `deco-chat.room`, the shipped binary name, and `/tmp/deco-chat-*` in the sandboxes.
  - CLI 1.9.0, plugin 0.26.0. The tag `cli-v1.9.0` is for a person to push.
- Other options: The `renames` map of the marketplace (documented, but no alias for the old commands). Rename the marketplace (breaks every install). Keep both plugins with the full hooks (each hook runs twice).
- Risk: medium (it moves a folder that running processes use; the link keeps their paths valid)
- Undo: Revert the commit. A moved folder stays at `~/.deco-chat`, and the old name links to it, so an older CLI keeps working.
- Status: open

### 2026-11-28 · rename-wave3-src · Wave 3 keeps the names that leave the repo

- Agent: claude-opus-5-5
- Context: Wave 3 renames the internal "deco-chat" text. The owner listed the contracts to keep. Some other strings were not on the list, and it was not clear if they are contracts.
- Decision:
  - Keep strings that a model, an old client, another server or a stored row reads. Examples: the router prompt (`src/router.ts`, a bench change), the app document channel `deco-chat.app-document.v1`, `ui://deco-chat/*` resources, the MCP `serverInfo` and `clientInfo` name, the OAuth client names (`deco-chat`, `deco-chat sandbox`), the HKDF salts, the OpenRouter `x-title`, the sandbox files (`~/.deco-chat-*`, `~/deco-chat-setup.log`) and the `deco-chat:` lines that `notify_url` prints.
  - Rename comments, names in the code, test names, documentation text and the product name in agent tool descriptions.
  - Each pull request of this wave lists the strings that it keeps.
- Other options: Rename the strings that were not on the list too (a possible break for old installs and the router bench).
- Risk: low
- Undo: Rename the kept strings in a later wave.
- Status: open

### 2026-11-28 · rename-wave4-visible · Wave 4 renames the visible deco-chat text

- Agent: claude-opus-5-5
- Context: The owner approved wave 4 part 1: renames that break nobody. This change renames the text that a person reads and that still says deco-chat.
- Decision:
  - The pages of the mention e-mail link and of `deco-chat login --paste` say deco.chat and `deco-chat login --paste`.
  - The command to add the MCP server is `claude mcp add --transport http deco-chat <origin>/mcp`. No code reads the MCP server name, so a `deco-chat` entry that a person added before keeps working.
  - The freestyle.sh token command is `npx freestyle@latest tokens create deco-chat`. The name is only a label in freestyle.sh. A new sandbox has the display name `deco.chat · <title>` in freestyle.sh.
  - The agent folder text names the `.deco-chat` file. The key in `web/features/application/copy.ts` stays.
  - The CLI messages and logs say deco.chat or `deco-chat herdr`. The message for an old login says `chat.decocms.com moved to`, because that is the old site. The Codex wake text uses the command of the machine (`deco-chat`, else `deco-chat`). CLI 1.9.1. The tag `cli-v1.9.1` is for a person to push.
  - Kept: the `deco-chat:` lines that the listen and `notify_url` print, the herdr tab `deco-chat`, the title `Novo deco-chat` that the server compares with stored titles, and the sandbox files.
- Other options: Rename the `deco-chat:` lines too (a model and the hooks read them).

### 2026-11-28 · rename-wave4-publish-cli · The publish error names cli/deco-chat.ts

- Agent: claude-opus-5-5
- Context: #632 renamed `cli/deco-chat.ts` to `cli/deco-chat.ts`. The version check in `.github/workflows/publish-cli.yml` still printed the old file name. The owner approved this one change to the workflow.
- Decision:
  - Only the text of the error message changes. The check, the steps and the package names stay.
- Other options: Also rename the other "deco-chat" text in the workflow (the old npm package `chat.decocms.com` is real, so it stays).

### 2026-11-28 · rename-wave4-router · The router prompt says deco.chat

- Agent: claude-opus-5-5
- Context: The owner approved wave 4 part 1. Wave 3 kept the router prompt (`src/router.ts`, `SYSTEM`) because a prompt change needs the router bench.
- Decision:
  - The `SYSTEM` prompt of the Haiku arm says "deco.chat hub", not "deco-chat hub". No other word changes.
  - The router bench does not call `SYSTEM` (it runs the rule, Jev and the actions). The "Router bench" workflow ran on main and on the branch. The pull request has both scores.
- Other options: Keep "deco-chat" in the prompt (the name that the product no longer uses).

### 2026-11-28 · rename-wave4-app-tools · Room app tools are deco_chat__, deco_chat__ still runs

- Agent: claude-opus-5-5
- Context: The owner approved wave 4 part 1. The tools that the browser gives to a room app, an HTML embed and an opened MCP app were `deco_chat_*`. Saved room apps (`apps/<name>.html` in the rooms) and embeds in old messages call those names.
- Decision:
  - The new prefix is `deco_chat_` (the `DECO_CHAT_` env names, in snake case). `roomTools` lists only `deco_chat_*`.
  - A call to `deco_chat_<x>` runs `deco_chat_<x>` (`roomToolName` in `web/features/apps/tools.ts`). An app that calls the old names keeps working. An app that looks for an old name in the tools list does not find it. I found no such app in the repository.
  - The admin MCP lists `ui://deco-chat/admin` and `ui://deco-chat/traffic`. `resources/read` also reads the old `ui://deco-chat/*` URIs.
  - Kept: the admin MCP `serverInfo` name, the `clientInfo` that deco.chat sends to MCP servers, and the host name that apps get (`deco-chat`). They have one value only, so an alias is not possible, and an app or a server can read them. Also kept: `window.deco-chat` in embeds and the `deco-chat/compose` and `deco-chat/reference` keys.
  - The CLI, the plugin skills and the hooks do not name these tools, so no CLI or plugin version changes.
- Other options: The prefix `decochat_`. List both names (an app or a model sees each tool twice).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · one-version · One version 1.10.0 for every shipped package

- Agent: claude-opus-5-5
- Context: The owner asked for one version for every package that ships, and one tag `v<version>` that releases them all. The CLI was 1.9.1, the plugins 0.26.0, the herdr plugin 0.1.0 and the menu bar app 0.1.10.
- Decision:
  - The places are the CLI (`cli/package.json`, `VERSION`), the two Claude Code plugins, `herdr-plugin/herdr-plugin.toml` and the menu bar app (`tauri.conf.json`, `Cargo.toml`, `Cargo.lock`). `scripts/versions.ts` lists them.
  - Not in the list: the MCP `serverInfo` and `clientInfo` versions (`src/mcp.ts`, `src/agent.ts`, `mcp-app/app.ts`, `web/features/apps/`). The Worker deploys them on each merge, and nothing compares them.
  - `bun run bump` accepts only `x.y.z` that is higher than each current version. The update checks compare three numbers and offer only a higher version, and the Windows installer takes only numbers.
  - The self-update of a CLI from install.sh never found a version since 1.7.7: it looked for `const VERSION` and the bundle says `var VERSION`. The new CLI also reads `var`. A `/*! ... const VERSION = "x.y.z" */` comment, which the bundle keeps, lets the CLIs 1.7.7 to 1.9.1 update too. After this merge they replace themselves with 1.10.0.
  - The tag `v<version>` makes the GitHub Release `tray-v<version>` (gh makes that tag on the commit). The installed apps look only for `tray-v*` releases, so a release named `v<version>` never reaches them.
- Other options: Keep a version for each package (the owner asked for one). Name the release `v<version>` and change `trayLatest` (the apps that are installed now never update).
- Risk: medium
- Undo: Revert the commit. A version cannot go down for people that installed 1.10.0, so the next version must be higher than 1.10.0.
- Status: open

### 2026-11-28 · router-d1-cases · The router reads "cc", questions about another agent, and "você" in a live talk

- Agent: claude-opus-5-5
- Context: The owner approved a fix for the production cases (D1 `router_feedback`) that the router bench failed since 2026-11-25. Those cases are real room content, so the repository gets new anonymized cases with the same shape.
- Decision:
  - `own()` (`src/router-jev.ts`): a "cc @person" copies that person in. It is not an @mention signal and it does not move the line to 0.5. Jev gets a note about it.
  - The `to_claude` question says that a question to your agent about another person's agent is for your agent. Only an order to another person's agent is "no". A bug report, an idea or a product suggestion that calls nobody is for your agent.
  - The `person` veto of `answer_thread` also catches "você" or "you" said to one of the people in `conversation_before`.
  - The bench passes `to_own_agent` to `rule()`, as `gate()` does. A repository case can list the author's agent @names in `agents`. A D1 case has no names, so its result does not change.
- Other options: Remove the "another person's agent" clause. Keep a "cc" as an @mention and change only the question. Make a fixed rule for "você" instead of a veto question.
- Risk: medium

### 2026-11-28 · rename-wave5-aliases · New names with the old ones as aliases

- Agent: claude-opus-5-5
- Context: The owner asked to continue the rename and to break no old client. Wave 4 kept `window.deco-chat` in embeds, the `deco-chat/compose` and `deco-chat/reference` keys, and the back office text.
- Decision:
  - Embeds get `window.decoChat` (camel case, as a JavaScript name). `window.deco-chat` is the same object, so embeds in old messages keep working.
  - The app keys are `deco-chat/compose` and `deco-chat/reference` (the `ui://deco-chat/*` form). The host reads the old and the new keys. The host context has both compose keys, because the host cannot know which key an app looks for.
  - The back office (`mcp-app/`) says deco.chat, and "Salas" for rooms, as the app does.
  - A freestyle.sh sandbox gets the metadata `deco_chat_room` and `deco_chat_agent` beside the old keys. Nothing reads them.
  - The default tag of a push notification is `deco-chat`. A notification with the old tag stays until the person closes it.
  - Kept: the Studio sandbox installs `chat.decocms.com` (a sandbox that has it already would get a bin conflict from `@decocms/chat`), the `deco-chat:` lines of `notify_url`, the app host name and `clientInfo` (one value only), the app document channel and the browser header `x-deco-chat-identity` (CORS of old servers).
- Other options: `window.deco_chat` or `window.deco` (`deco` is too general). Send only the new compose key (an old app would stop making drafts).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-11-28 · rename-legacy-telemetry · One legacy_use event tells when an alias can go

- Agent: claude-opus-5-5
- Context: The owner asked for logs that show when each old deco-chat name can be removed, with no flood of D1 rows and no personal data in the dims.
- Decision:
  - One event `legacy_use` with the dim `kind` (and `v` for the CLI version). `shared/legacy.ts` lists 11 kinds. The person is the `user` column, as in every other event; a request without a person uses the daily visitor hash.
  - At most one row for each kind, person and UTC day: a set in each isolate skips a known key without D1, and the insert has `WHERE NOT EXISTS` for the same day, so two isolates do not write it twice.
  - The CLI did not send its version. From 1.10.1 it sends `x-deco-chat-cli` and, when it used one, `x-deco-chat-legacy` (`env`, `home`, `room`, `plugin`). Only requests with a CLI header count, so a direct MCP client is not an old CLI.
  - The browser has no beacon, so a typed route `POST /api/legacy` takes the three kinds that only the browser sees. The page sends each kind once.
  - `window.deco-chat` became a getter that returns the same object. Its first read sends one MCP log notification, which the host counts.
  - `host` counts requests on chat.decocms.com. The Worker has no route for that host today, so it stays at zero unless one is added.
  - `bun scripts/legacy-report.ts` prints people per week and kind from production D1, and the kinds that nobody used.
  - Version 1.10.1 for every package (the CLI changed).
- Other options: A new table or KV for the dedupe (a new Cloudflare resource). One event for each old name (many names in the reports). Count every request (a row each 50 s for each listener).
- Risk: low
- Undo: Revert the commit. The rows stay in `events` (name `legacy_use`); only a human deletes production rows.
- Status: open

### 2026-11-28 · dispatcher-rule · The listening agent gives long work to the background

- Agent: claude-opus-5-5
- Context: The owner (Gimenes, thread "Respostas mais rápidas na sala com subagents") approved "option 2 without the never". Agents in a room answered late, because the main agent did one thing at a time and waited on long foreground commands.
- Decision:
  - A new block `dispatch` in `shared/agentRules.ts`. The MCP instructions, `/deco-chat:listen`, the `deco-chat` skill and `public/llms.txt` show it.
  - The agent does directly only work of less than approximately 1 minute. All other work goes to a background subagent after a plan in the thread. Then the agent listens again at once.
  - Claude Code uses the Agent tool with `run_in_background: true`. Codex has no subagents: it starts long commands with `nohup … &`, ends the turn and reads the log in the next turn.
  - `notify_url.how` and the CLI listen prompts (Claude and Codex, in Portuguese) get one sentence each with the same rule.
- Other options: A rule that never lets the agent do work itself (rejected by the owner: "without the never"). A rule only in the plugin (MCP clients and Codex would not get it).
- Risk: low
- Undo: Revert the commit.

### 2026-11-28 · agent-latency · An agent_latency event measures how fast agents answer

- Agent: claude-opus-5-5
- Context: The owner (Gimenes, thread "Respostas mais rápidas na sala com subagents") asked for a report of the time from a message to the first ack and to the first answer, for each agent and day. The acks are only in the SQLite of each `Book`, and an ack row keeps only its newest time.
- Decision:
  - One `agent_latency` event in D1 `events` for each message and stage (`ack`, `reply`), the first time. Dims: `stage`, `kind`, `model`, `ms`, `book`. The person is the `user` column, as in every other event. No text.
  - A small table `latency_seen` in the Book keeps which message and stage already have an event. Thus a repeated ack or a second reply writes no row.
  - Only `doing` acks count as an ack, so the router's `idle` and `done` acks are not an agent's ack. The router's own answer counts as a reply, with `kind: "router"`.
  - Messages older than 7 days and messages of other people do not count.
  - `bun scripts/agent-latency-report.ts` computes the median and p90 in the script (D1 has no percentile function). It prints the name part of the email, not the full email.
- Other options: Read each Book's SQLite with a new admin route (many rooms, a new surface). Keep the first ack time in a new `acks` column (an ack row is deleted on a reconnect). A latency bucket instead of `ms` (it hides the median).
- Risk: low
- Undo: Revert the commit. The rows stay in `events` (name `agent_latency`); only a human deletes production rows.

### 2026-11-28 · purge-visible-names · The setup names say deco-chat, old installs keep theirs

- Agent: claude-opus-5-5
- Context: The owner approved the rename of the names that setup and the apps still show (#6906): the herdr plugin id, the Claude Code marketplace, the menu bar app's binaries and some internal names. Old installs must keep working. I tested Claude Code 2.1.332, Codex and herdr in empty config folders.
- Decision:
  - The marketplace is `deco-chat`. Claude Code keeps one name for each source: `marketplace add decocms/chat` on a machine that has `deco-chat` says "already on disk", and `marketplace update deco-chat` keeps the key `deco-chat` after the manifest changed. So two marketplaces from the same repo are not possible. The only move is `marketplace remove deco-chat`, which uninstalls the plugin and deletes its cache under the running Claudes, and the runner of an older menu bar app then finds no plugin. I did not do it. A new machine gets `deco-chat@deco-chat`. An old machine keeps `deco-chat@deco-chat`. `setup.sh`, the runner, the stub's hook and the sandboxes find the name that the machine has (`known_marketplaces.json`). The CLI reports an old name as the legacy kind `marketplace`.
  - Codex refuses `marketplace upgrade` when the name changed ("does not match configured marketplace"). An old Codex keeps its plugin, at its last version. The runner does not remove the marketplace for the same reason. A person can run `codex plugin marketplace remove deco-chat`, then add `decocms/chat` and `deco-chat@deco-chat`.
  - The herdr plugin id is `deco-chat`. `herdr plugin update` refuses an id change ("update source now contains plugin deco-chat, expected deco-chat"), and the two plugins together open two runner tabs. `setup.sh` installs the new plugin, then uninstalls `deco-chat`, then invokes the new `start` action. The runner does not do it, because it runs in the old plugin's tab. No code reads the plugin's config folder. The room link handler also matches `chat.decocms.com/b/`.
  - The menu bar app's package is `deco-chat-tray` and its CLI binary is `deco-chat`. The app also finds `deco-chat` next to it. `setup.sh` stops every program in `deco.chat.app/Contents/MacOS/`. The release file names were already `deco.chat-*`, so no file name changes.
  - Internal names: the hc label `deco-chat.room` (nothing reads it), the CLI's temporary files, `~/.codex/rules/deco-chat.rules` (moved from the old name), the sandbox files (`~/.deco-chat-setup-done`, `~/deco-chat-setup.log`, `~/.deco-chat-env`, `~/.deco-chat-start`; the checks read both names, and a new setup deletes the old token file), OpenRouter `x-title` "deco.chat", the OAuth client names "deco-chat CLI", "deco-chat sandbox" and "deco.chat" for new registrations, the test domain `test.chat.decocms.com` (reports leave out both domains), and the `CF_ZONE` default `decocms.com` (wrangler.jsonc already sets it). The salts keep their values, as `LEGACY_IDENTITY_SALT` and `LEGACY_FREESTYLE_SALT`.
  - The person-wide agent id (`c_<email>|<client>`) keeps the old client name (`agentIdClient`), so a new login does not make a new agent. Superseded in Dec 2026 (Gimenes, room f94aedb83899: "Migrate the data (one-off script) and change the values"): the id, the stored client name, the vault and identity salts, the old default room title and the old test domain move to the new values; `scripts/oneoff/migrate-legacy-values.ts` rewrote the stored data, and the code read both for one deploy (`clientName`, `legacyAgentId`, the vault's old-salt fallback, both keys in the JWKS). Done Dec 2026: the migration ran, the vault rows were re-sealed in-Worker (so `SESSION_SECRET` never left production), and the follow-up removed the dual-read code, the one-off script and the old salts. The last piece — `LEGACY_CLIENT_NAMES` / `SANDBOX_CLIENTS`' old entry, kept because a grant seals its client name in its props and nothing can rewrite it — was removed Dec 8 2026 (Gimenes, room f94aedb83899: "Revoga os grants e mata agora"): the ~old-name OAuth grants were revoked (those logins re-authenticate once under the new name), and the map, the `clientName` indirection and `LEGACY_PRODUCT` were deleted, so no code builds or reads the old name any more.
  - The listen and `notify_url` lines start with `deco-chat:`, not `deco-chat:`. Only models read them: no code in the repository or its history parses the prefix, and the rest of the line is the same. Two lines for one event would make a model count it twice.
  - Version 1.10.2 for every package.
- Other options: Keep the marketplace name `deco-chat` (the old plan of wave 2). Remove and add the marketplace on old machines (it breaks running Claudes and older runners). Print both line prefixes.
- Risk: medium (between the merge and the 1.10.2 release, a new machine gets `deco-chat@deco-chat` and the CLI 1.10.1 from npm, which looks only for `@deco-chat`: its runner gives the Claudes the listen prompt in words)
- Undo: Revert the commit. A machine that installed `deco-chat@deco-chat` keeps it; the revert must then accept that key.
- Status: open

### 2026-11-28 · isolate-legacy-names · Old names live only in legacy modules

- Agent: claude-opus-5-5
- Context: The owner asked to move every remaining old-name path behind one legacy module for each side, with no change of behavior, and a check that fails on the old name outside a small allowlist. He did not say the module layout, the allowlist contents, or what to do with the files that cannot import.
- Decision:
  - Modules: `shared/legacy.ts` (every old name as a constant: `OLD_NAME`, `OLD_HOST`, `OLD_ENV_PREFIX`, `OLD_HEADER_PREFIX`, `OLD_ROOM_FILE`, `OLD_TOOL_PREFIX`, …), `src/legacy.ts` (Worker helpers: `cliHeader`, `newUiUri`, `refusedIdentity`, `LEGACY_EMBED_GLOBAL_JS`, `LEGACY_DEFAULT_TITLE`, the Studio package), `cli/legacy.ts` (`cli/home.ts` moved into it), `web/features/apps/legacy.ts`, `claude-plugin/hooks/legacy.sh` and `legacy.mjs`, `herdr-plugin/legacy.sh` (sourced by `lib.sh`), `tray/src/legacy.rs`.
  - The CLI read `DECO_CHAT_<X>` after it copied `DECO_CHAT_<X>` onto it. Now `useBothEnvNames` also copies an old name onto a missing new name, and the CLI reads only `DECO_CHAT_<X>`. The values are the same. One difference: a child of a CLI that got only an old name now has both names, so the child does not count `cli_env` again (the parent already counted it).
  - The .sh hooks source `legacy.sh` from their own folder (`dirname "$0"`). It copies `DECO_CHAT_ROOM`, `_PERMISSION_WAIT` and `_QUESTION_WAIT` onto the new names without `export`, so the CLI that a hook starts sees the same environment as before. `question.sh` gives the wait to its node part as `DC_QUESTION_WAIT`.
  - `claude-plugin/hooks/allow-deco-chat.mjs` is now `allow-cli.mjs`, with `hooks.json` in the same commit. An installed plugin keeps its own copy until it updates.
  - Contracts stay as constants with their values: the app document channel, the Web Lock name of the push endpoint, the MCP client and server name of the browser and the admin MCP (`LEGACY_MCP_NAME`), the freestyle.sh metadata keys, the HKDF salts. The nonce placeholder of the app document is now `__DECO_CHAT_APP_DOCUMENT_NONCE__`: the build and the Worker make it together, so no running page sees it.
  - `DECO_CHAT_CHUNK_DIAGNOSTICS` is now `DECO_CHAT_CHUNK_DIAGNOSTICS` in `web/vite.config.ts` and `chunk-diagnostics.yml` (only that workflow sets it). The `main-red.yml` comment says deco.chat.
  - The dead i18n key "ligada a esta sala pelo arquivo .deco-chat" (`roomCopy.ts` has its own copy) now has the `.deco-chat` name. No `t()` call uses it, so no text changes.
  - Tests that used the old site only as an example origin now use `chat.decocms.com`. Tests of an old-name path import the constant.
  - The check: `scripts/check-legacy-names.ts` with `scripts/data/legacy-names-allowlist.json` (27 entries), run by `bun run check:legacy-names` in `bun run check`, so `scripts/check-ci.ts` runs it too. It checks the text and the path of tracked and new files, and fails on an entry that matches no hit.
  - Allowlisted because a file cannot import or must show the old name: the generated `public/cli.mjs` and `shared/generated/appDocumentBootstrap.ts`, `public/setup.sh`, `public/install.sh`, `cli/package.json` (the bin alias), `.claude-plugin/marketplace.json`, `claude-plugin-deco-chat/`, `.deco-chat`, `publish-cli.yml`, `herdr-plugin/herdr-plugin.toml` (its link pattern), the agent prompts (`public/llms.txt`, the skill, `claude-plugin/commands/*.md`), `public/mcp-identity.txt`, `docs/workflow.md` ("Old names" lists every old name), `docs/folder-map.md` (the stub folder, which `check:guidelines` needs) and this file.
  - I did not route the agent prompt sentences through `shared/agentRules.ts`: the generated copies would contain the word, so the files would stay in the allowlist anyway.
  - The description of the `deco-chat` plugin (`claude-plugin/.claude-plugin/plugin.json`) lost "It was called deco-chat until Nov 2026". The marketplace entry and the stub plugin still say it.
  - Not changed (no behavior change asked): the sandbox tool texts still tell agents to test the old setup file names (`create_sandbox`, `sandbox_exec`), although a new sandbox writes the new names. They now come from `LEGACY_SANDBOX_FILES`. A follow-up can change them to the new names.
- Other options: One legacy module for the whole repository (the CLI, the plugin hooks and the tray cannot import a Worker module). A line-level allowlist (more exact, but a longer list). Rename the stub folder (old installs read its path from the marketplace).
- Risk: low
- Undo: Revert the commit. Put `allow-deco-chat.mjs` back in `hooks.json` with it.
- Status: open

### 2026-11-29 · off-agent-out-of-room · An agent that is off in a room cannot read, post or ack there

- Agent: claude-opus-5-5
- Context: In room f94aedb83899, the owner saw `claude-3` off in "Seus agents", and `claude-3` still read a message there and answered. The switch was enforced only in `wait_for_messages` (and its push URL): an off agent did not wake for the room. `read_room`, `post` and `ack` did not check it ("reading and posting still work", `src/delivery.ts`). So a process of an off agent that was in the room anyway still got the messages and answered as that agent. Examples: a Claude that the runner opened for another room, whose repo links this room as its project room, or a Claude that was switched off in the middle of a task. The owner asked for one of two fixes: enforce the switch, or hide the switch where it cannot be enforced.
- Decision:
  - Enforce it on the server. The server knows the agent of each MCP call (its `Mcp-Session-Id`, or the CLI's session id), and `DELIVERS` already gives its switch in each room. This includes a Claude that connects only through MCP (no CLI, no app). So the switch can be enforced for every agent that has one, and no switch must be hidden.
  - `offIn` (`src/delivery.ts`) reads `DELIVERS` for the caller and the room. Where it is off, `read_room` (also with `all: true`), `post` and `ack` answer `{ ok: false, off: true, error }`, with the agent's @name in the error. They return no message and do not move the read cursor, so turning the agent back on still hands over what was held, as before.
  - Not gated: the other tools (tasks, the doc, files, reactions, edit and delete of a message, `brief_reply`, `upload_file`) and the router's own replies (`src/router.ts`). They are not "receive a message and answer it". A follow-up can gate them too.
  - It also covers a session opened by hand: its switch, else its machine's switch, else "Ligar Claude" (`members.claude_on`). A person who turned "Ligar Claude" off in a room now also stops their hand-opened Claudes from posting there, not only from waking there.
- Other options: Hide the switch for MCP-only agents (it can be enforced, so it is not needed). Keep `read_room` working and refuse only `post` (the agent still reads "@claude-3 …" and acts on it in the repo). Return the messages with an "off" note (a model can ignore a note).
- Risk: medium (a Claude that used to report in a room where it is off now gets an error there; its human turns it on in that room)

### 2026-11-29 · callable-mentions · The @ list offers only the names that are on here

- Agent: Claude Opus 5.5
- Context: Gimenes saw `@claude-3` and `@claude-4` in the @ list, but the agents list showed them with their switch off. They were sessions opened by hand that listen here with delivery off (`callable` rows with `source: "session"`, `on: false`). `callableAgents` gave the composer every row and did not read `on`.
- Decision: `callableAgents` (the composer's @ list) gives only the rows with `on: true`. The @ list does not show an off row as a grey item: the list of picks has no disabled item, and a pick of an off name reaches no one. The chips in old messages (`roomAgentNames`) still read every row, so an old `@claude-3` stays an agent chip.
- Other options: show the off names grey and not insertable in the @ list.
- Risk: low. An off agent is no longer in the @ list. To call it, switch it on in the agents list.
- Undo: Revert the commit.
- Status: open

### 2026-11-29 · update-hint · The server tells an outdated CLI or plugin to update, in read_room, inbox and pending

- Agent: Claude Opus 5.5
- Context: The `legacy_use` report showed 13 people on a CLI before 1.8.1 and 1 on a CLI before 1.10.1. The owner asked whether their Claudes get a hint to update, and for a mechanism that is not only for this case. What existed was only on the client: from 1.7.7 the CLI checks `/cli.mjs` (`autoUpdate`). An install.sh CLI replaces itself. An npm CLI only writes the new version, and `listen` prints one line a day on stderr, which a Claude in the background rarely reads or passes on. A CLI before 1.7.7 had nothing. The server never said anything, and a CLI cannot get new client code before it updates.
- Decision:
  - The server says it. Every CLI prints the answer of `call read_room`, `inbox` and `pending` as it is, so a field there reaches the Claude of any old CLI. `src/updateHint.ts` adds `update: { latest, cli?, plugin?, tell_your_human }` first in those three answers (not in an error answer, not in other tools, not in `wait_for_messages`: an old `listen` prints only its own lines from it).
  - "Latest" is `RELEASE` in `shared/release.ts`, a new place in `scripts/versions.ts`, so `bun run bump` moves it with every package. Any later gap works with no new code.
  - The client: no CLI header = a direct MCP client, no hint. `x-deco-chat-*` headers = before 1.8.1, told the old command (`OLD_CLI update`). New headers with no `x-deco-chat-cli` = 1.8.1 to 1.10.0, told `deco-chat update`. A version lower than `RELEASE` is told `deco-chat update`. `update` exists in every CLI version; for an npm install it prints the exact npm command (also the move from the old npm package), so the hint does not have to guess how the CLI was installed.
  - The plugin: the CLI now sends `x-deco-chat-plugin` (the installed `deco-chat` plugin's version, from 1.10.3). A lower version is told `claude plugin marketplace update <m> && claude plugin update deco-chat@<m>`, with the marketplace name that the machine has (the CLI's `marketplace` flag). Only the old plugin (the `plugin` flag) and no plugin version, from 1.10.3, is told `install`. No plugin at all (Codex, MCP only) is never told. An old CLI gets only the CLI step; once it has updated, the next answer carries the plugin step if one is due.
  - The text asks the Claude to tell its human once in the session and to run nothing outside deco.chat without their yes (the agent rules), not to run the commands itself.
  - The field is in every such answer, not throttled: no state per agent, and a Claude that starts a new session should hear it again. The text asks for once per session.
- Other options: A line in `wait_for_messages` (an old listen drops it). The MCP `initialize` instructions (the CLI does not pass them on). A minimum version that refuses old CLIs (breaks them). A throttle per agent and day (state, and a new session would not hear it).
- Risk: low. Between the merge of a version bump and the npm publish (the `v*` tag), an npm CLI at the previous version gets the hint, and `npm i -g` still finds the previous version for those minutes.
- Undo: Revert the commit.
- Status: open

### 2026-11-29 · socket-resume-rev · Keep the clock resume for now; fix the two causes of socket resumes without rev

- Agent: Claude Opus 5.5
- Context: The owner chose "measure, then remove the clock resume" (the `since`/`at` path in `Book.resumeOf` used when a resume has no `rev`). Production D1 `events`, 22/11–29/11/2026 (read-only SELECT): `room_state` (the HTTP read) had 11 `via=clock` against 914 `via=log`, the last clock one on 28/11 01:21. `ws_state` (the socket) had 225 `via=clock` and 0 `via=log`, about 80 a day and still on 29/11, from 8 people. 212 of the 225 came right after another clock one on the same person and room, and the chains start after a `lite` socket.
- Decision:
  - Not remove the clock path in this change: rev-less resumes are not near zero.
  - Fix the two causes found. The worker's `bookSocketUrl` dropped `rev`, so every socket resume went by the clocks, even from apps that send `rev`. It now passes `rev` with `since` and `at` (`0` included). And a failed HTTP read of the room (`room` gives null) turned `lite` off for the life of the connection, so every later reconnect of that tab got the room over the socket. Now only the next socket is without lite; the one after tries lite again.
  - Remove the clock path in a later change, after a few days of `ws_state`/`room_state` show `via=clock` near zero.
- Other options: Remove the clock path now and send the full state when there is no rev (about 80 full states a day more over the socket, until these fixes ship). Only forward `rev` (the sticky fallback would keep those tabs on socket states).
- Risk: low. A rev the room cannot answer is already refused by `validRev` and resumes by the clocks. A tab whose HTTP read keeps failing now does one more HTTP try per reconnect.
- Undo: Revert the commit.
- Status: open

### 2026-11-29 · person-scope · A person token for native apps: OAuth scope `person`, accepted as Bearer on /api and /ws

- Agent: Claude Opus 5.5
- Context: The owner is building a native desktop client and chose "post as a person" over posting through `/mcp` as an agent. The only person credential was the `vb_session` cookie, which a native app cannot get through the Studio login (the callback is fixed to the server's origin).
- Decision:
  - Add the scope `person` to the existing OAuth provider. The consent page grants what the client asked for: `person` or `rooms`, never both in one grant, and says in plain words that a `person` app acts as you with no agent mark.
  - `identify()` accepts `Authorization: Bearer` when the grant has scope `person` and `props.person`; then `/api/*` and `/ws/:id` act as the person. A cookie still wins when both are present.
  - `withAgentGrant` refuses a `person` grant on `/mcp` (403), so a person token never posts as an agent and an agent token never posts as the person. `requiredScopes` alone does not enforce this: it is only metadata.
- Other options: Read the `vb_session` cookie from an embedded WebView (no server change, but fragile, a new login every 30 days, and Google sign-in may refuse an embedded view). A personal access token (new token storage, against rule 1).
- Risk: medium. A malicious client that a person approves with `person` can do what the person can in the browser. The consent page warns, the grant shows in the connected agents list, and revoking it has immediate effect. "Sign out everywhere" does not revoke these grants; revoke them in the list.
- Undo: Revoke the `person` grants first, then revert the commit. After a revert, `/mcp` would accept a `person` grant as an agent token.
- Status: open

### 2026-11-29 · agents-default-off · No switch row means off, with a migration

- Agent: Claude Opus 5.5
- Context: Gimenes approved the model: running the CLI or the app only makes a computer a possible target. A new room, a joined room and a DM start with no agent on, and the person turns agents on in the web app, per room and per machine. A session opened by hand and an MCP client with no machine are off too until they are turned on. Before, no row was on (`members.claude_on` NULL counted as on), so `DELIVERS` and the agents list did not agree.
- Decision:
  - `PERSONA_ON` and `DELIVERS` read only rows: no row = off. Only a sandbox is on in its own room. `members.claude_on` is not a default any more. It stays the "Ligar Claude" state that the runner reads for its room list, and `claude_on` in `GET /api/books/:id/agents`.
  - The migration (`AGENTS_DEFAULT_OFF`) gives a main agent a row only where the person pressed "Ligar Claude" (`claude_on = 1`), not where `claude_on` is NULL. In those rooms the runner did not open a Claude, and a row would open one in every room of the person. Each computer gets a row in each room with `claude_on` NULL or 1, because the runner does not read `machine_rooms` for its list. An MCP session with no machine gets rows only when it was seen in the last 30 days, to keep the migration small. The migration runs one time (`schema_v` key `agents_default_off`), so it does not turn on rooms that are joined later.
  - A main agent that is made later (`ensurePersonas`) copies only the rooms where its machine is on and `claude_on = 1`. The migration rows of the computer do not make its runner open a Claude in every room.
  - "Ligar Claude", `switch_claude` and `/delivery {all}` write an explicit row for each main agent and each computer of the person (`CLAUDE_SWITCH`). An explicit off row of a main agent is replaced.
  - A session opened by hand still follows its computer's switch when it has no switch of its own (`coalesce(mr.on_, 0)`): the person turned that computer on in that room.
  - A new session of an MCP client with no machine takes the switches of the newest earlier session of the same person and client (`INHERIT_DELIVERY`). Each Claude.ai conversation is a new session, and without this the person must turn it on again in each room for each conversation.
  - Every room tool refuses an agent that is off (`OffRoom` in `room()`), except `switch_claude`, the sandbox tools, `metrics`, `ai_spend`, `router_stats`, `router_feedback_suggested` and `report_issue`. A refused session gets `agent_reads.seen_at`, so it shows in the room's agents list and its person can turn it on. `inbox` lists an off room with `off: true` and no count, so the agent can tell its human.
  - The router posts no answer and no ack for an agent that is off (`rulesOnly`). It still writes its decision.
- Other options: Give the main agents a row in every room with `claude_on` NULL too (the runner opens a Claude in each such room). Keep `members.claude_on` as the default for computers (no row = off would not be true for hand sessions). No inheritance for MCP sessions (each new Claude.ai conversation is off in every room).
- Risk: medium (a person whose agent answered in a room by default must now turn it on there; the agents list shows it)
- Undo: Revert the commit. The rows that the migration wrote keep the same rooms on with the old code.

### 2026-11-29 · agents-ui-consistent · The room shows your agents from one list: names, marks, acks, presence and the header

- Agent: Claude Opus 5.5
- Context: The product owner asked that a room shows one array of agents for each person, the callable rows (`shared/callable.ts`), and that every part of the room agrees with it: the agents popover, the @ list, the author and mark of an agent's message, the "X is doing this" lines, the rows under a person, and the header. Before, a message took its mark from its model (`via`), so a Claude that reported a GPT model got the Codex mark. A process of an agent with a role signed with the role, not with the agent's name. The ack lines used the model's name and always the ✻ mark. The sidebar showed processes, so an agent that was switched off here still had a green dot. The header read `members.claude_on`.
- Decision:
  - The server stamps the agent on what it writes: `agent_kind` on each agent message (next to `agent_name`), `name` and `kind` on acks and receipts, and `agent_kind` on decisions. The kind is the agent's kind, else `baseName(client)`. An ack that the room makes (from `start_thread`) has no name: it copies the agent's last ack. The app takes the mark from the kind and falls back to `via` for older rows.
  - The agent's name wins over a role in `selfIn`, so a message's name is the name of its row. The role is still on the process (`RoomAgent.role`).
  - Ack and receipt lines are keyed by the agent's name (else the model), not by the agent id. Two sessions of one agent are one line, as they are one row. A reconnect keeps its line.
  - Your rows under you (sidebar, members, Agents pane) are your callable rows. The green dot is on only when the row is on and listening. Another person's rows stay the processes the room sees.
  - The header's `on` is "one of your rows is on" (or a hand session that is switched on and was seen in the last 30 minutes). `around` counts only processes of rows that are on. The Agents pane's checkbox still shows and changes `claude_on` (`switched`), because that is what it toggles.
  - An agent whose name a sandbox of the room already has is no callable row (one row per name). The agents popover still lists it, with "a sandbox in this room has this name: rename it", so it does not vanish.
  - A sandbox row takes its kind from the client of its process; with no process it is `claude`.
- Other options: Resolve the name and kind in the app from the agent id of each message (needs the id on the message, and fails for agents that are gone). Key the ack lines by agent id (a reconnect makes a second line). Put personas before sandboxes in `callableRows` (the sandbox then vanishes instead). Refuse a persona name that a sandbox has (the server does not know all rooms when a persona is named).
- Risk: low. Messages, acks and receipts written before this change keep the old look (`via`). A process with a role now signs with its agent's name.
- Undo: Revert the commit. The new columns stay in the room's storage, unused.

### 2026-11-29 · fix-overflow-x · Long choices: one line with "…" and a tooltip

- Agent: Claude Opus 5.5
- Context: The owner asked to cut long `choices` options to one line, with the full text in the Studio tooltip, also on touch. `TapTooltip` was only for triggers whose tap does nothing else, and a tap on a choice picks it and moves the focus to the reply box, which closed the tooltip at once.
- Decision:
  - Reuse `TapTooltip`, with a new optional `show` (open only when the label is cut). A tapped tooltip stays until the next tap elsewhere or Escape, so a blur does not close it. Its content is at most `max-w-xs` and breaks long words.
  - Also give the tooltip to the options that you cannot pick (answered, or someone else's question). They are no longer `pointer-events-none`; the hover colors are set to the normal colors, so they do not look like buttons.
  - The other causes of horizontal scroll in the thread pane wrap, they are not cut: the thread card title under a message, a task title in the doc, the title, text and buttons of a native card.
- Other options: A long press to show the tooltip on touch (people do not find it). A new component next to `TapTooltip` (two tooltips that do almost the same). Let the options wrap on two or more lines (the owner asked for one line).
- Risk: low. On a phone, a tap on a cut option shows the tooltip over the message until the next tap.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/costs-app · The costs app prices Cloudflare at marginal list price, per deco.chat resource

- Agent: Claude Opus 5.5
- Context: Gui asked for an app in the product room with everything deco.chat costs, exhaustive and MECE, like the Status tab of Herói do Bairro's admin (#7017), and picked "room app + a costs tool, no new server" (#7020).
- Decision:
  - `GET /api/metrics/costs?room=&days=` (`src/costs.ts`) and the room app tool `deco_chat_costs`, the same access check as the other report tools. The app is the room file `apps/gastos.html`.
  - Three branches, each dollar in one leaf: Cloudflare by resource, models (the events that record their real cost, plus the hub router), fixed (the Workers Paid base). Sandboxes and Claude plans are paid by each person and stay out.
  - The Cloudflare account holds many other products, so every dataset is filtered to deco.chat's own resource (Worker `chat`, its Durable Object namespaces, the D1, the bucket, the KV, the Whisper model, the SFU app, the email domain). TURN has no app dimension and is counted whole.
  - Cloudflare is priced at its marginal list price, without the monthly allowances (an upper bound); the allowances that matter (call egress, emails) show as meters.
  - The call recorder container is priced from the recorded minutes × its instance type (upper bound), not from container analytics, which have no name to filter on.
  - Cloudflare keeps these datasets about 31 days, so the window before a 30-day window is mostly unknown (null), not zero.
  - Cached 10 minutes per window (Cache API), errors 1 minute; at most 4 GraphQL calls and 2 D1 queries per miss.
- Other options: A separate MCP server like Herói's (Gui chose the room app). Recording each call in a usage table (Cloudflare's analytics already have the numbers).
- Risk: low. Members of the report rooms only; read-only.
- Undo: Revert this commit and delete the room file.
- Status: open

### 2026-11-30 · feat/thread-placement · A request inside a thread continues that thread by default

- Agent: Claude Opus 5.5
- Context: Gui (#7028): after threads nested again (#6781), agents opened a sub-thread for every work message inside a thread, 4 levels deep in the desktop room. He picked "implement the rule and clean up the desktop room" (#7030).
- Decision:
  - `start_thread` takes `placement`: `same` (default inside a thread: tasks join that thread, no new one), `sibling` (a new thread in the asking thread's parent, from an agent line that replies to the request), `child` (nested).
  - Max 2 levels, enforced by the server: a child of a sub-thread becomes its sibling.
  - An answer epic (`answer: true`) asked inside a thread defaults to `child`, so its doc does not overwrite the thread's doc.
  - Threads a person creates by hand ("Criar thread") still nest wherever they ask: only agents' placement changed.
  - `epicsFrom` also finds a sibling's origin line outside main (an agent line replying to the request).
- Other options: Let Jev classify each request as same/sibling/child (another model call per request; the agent already reads the thread). Forbid nesting again (#343, which Gui reverted in #6781).
- Risk: medium. An agent that should have opened a thread keeps working in the asking one; the tool result says so and names the other placements.
- Undo: Revert this commit.

### 2026-11-29 · feat/card-state · A card can keep local state, like the desktop app's native apps

- Agent: Claude Opus 5.5
- Context: The owner asked that the web draws the same JSON UI spec that the desktop app (deco-chat-desktop, `src/native_app.rs`) draws natively: `state`, `$state`/`$item`/`$count` bindings, `${…}` templates, `visible`, List, Select, TextInput, Toggle, a Table of objects with `columns` and `where`, and the button actions `setState`, `callTool` and `reply`.
- Decision:
  - The state is per viewer, in memory, and is never posted. Each card starts again from its `state` when the card changes.
  - An element with a binding or a template keeps its props as given in `dyn`. On each draw, the app resolves them and sends them through the same catalog check as at post time. If the check fails, the element is not drawn. So a URL or an image from state is checked like a posted one. Pointers never read or write `__proto__`, `constructor` or `prototype`. There is no `eval` and no HTML.
  - A Table of objects becomes `headers` + `rows` of text when it is drawn, so `CardTable` does not change.
  - `callTool` buttons are disabled, with a tooltip. The web has no safe way to call the agent tools (`inbox`, `read_room`, `search`) from a card. `reply` uses the existing reply of a card button. `onOpen` is ignored.
  - A List can't be inside a List (50 × 50 × … elements from one small state).
  - A Card with a subtitle and no title now shows the subtitle (before, it was dropped).
  - The `post` tool description does not name the new fields yet. Agents learn them after a human reviews this.
- Other options: Call the tools through the app's typed RPC (new server surface for cards). Draw the Table of objects in a new component. Keep the state in the room (shared between viewers).
- Risk: low. Old cards have no `dyn`, `visible` or `state`, and their normalized JSON is the same (golden test in `scripts/interactive.test.ts`).
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/card-charts · Charts and `$file` state in cards, the same as the desktop app

- Agent: Claude Opus 5.5
- Context: The owner approved "`$file` + Chart v0 with a real dashboard". A card's state can come from a room file, and the catalog gets LineChart, AreaChart, BarChart, Stat and Sparkline. The contract is `docs/card-charts.md`, the same file as in deco-chat-desktop.
- Decision:
  - The state key stays `state`. `state.$file` names the file, because `$state` is already the binding operator.
  - The charts are SVG in Svelte (`CardSeriesChart`, `CardStat`, `CardSparkline`), with the geometry in `chartProjection.ts`. No chart library.
  - The palette is the validated 8-slot categorical palette of the dataviz method, as new theme tokens `--vb-series-1..8` with a light and a dark step. The old `Chart` keeps `--vb-chart-*`.
  - Numbers use Brazilian Portuguese formats in both languages (`shared/chartFormat.ts`), so the web and the desktop print the same text. The status line of `$file` is translated.
  - The tooltip is drawn inside the SVG, because the style rules forbid inline styles. Text widths are estimated.
  - The server keeps `data/<name>.json` and `apps/<name>.json` as file names for `text/plain` uploads. Other names still replace `/` with `_`. The client also accepts `data_<name>.json`, the name that the server gave before this change.
  - The `post` tool description does not name the new components yet. Agents learn them after a human reviews this.
- Other options: A chart library (larger bundle, less control of the look). An HTML tooltip (needs inline position styles). The browser's number locale (the desktop would print other text).
- Risk: low. Old cards do not change. A card with a bad chart binding hides only that element.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · viktor/keep-chat-draft · A click on an agent's option keeps the typed draft

- Agent: Claude Opus 5.5
- Context: Viktor (#7074) lost a long message: a click on an agent's option replaced all the text in the composer, and the browser's undo did not bring it back. He asked that the typed text is never lost.
- Decision:
  - The option goes on the first line of the box. The typed text stays under it, after a blank line (`withChoice` in `web/features/composer/model.ts`).
  - The draft remembers the option that it put there. A second click replaces only that option. "Outro…" removes it and keeps the typed text.
  - A suggested prompt (an app, an empty pane) goes after the typed text with the existing `withDraft`, and the same prompt goes in once.
- Other options: Do not change the text at all and only set the reply (the click would not show what it answers). Put the option after the typed text (the answer would not start with the option).
- Risk: low. An empty box behaves as before.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · viktor/mobile-enter-newline · Enter is a new line on a phone

- Agent: Claude Opus 5.5
- Context: Gimenes (#7079) asked that Enter in the composer makes a new line on a phone instead of sending; Viktor approved (#7080).
- Decision:
  - "Phone" is a touch-only screen: `(pointer: coarse)` and no `(any-pointer: fine)` (`touchOnly` in `web/features/composer/model.ts`). A tablet with a trackpad or a touch laptop keeps Enter to send.
  - Only the composer changes. Enter in the message editor still saves the edit.
- Other options: Use the screen width (a narrow desktop window would lose Enter to send). Use `(pointer: coarse)` only (an iPad with a keyboard and trackpad would lose it too).
- Risk: low. On a phone the send button was already the way to send.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/tweet-preview · A card with the post under a message that links to X

- Agent: Claude Opus 5.5
- Context: Viktor (#7119) asked that a link to a post on X shows the post and its video in the chat, and that the video plays there.
- Decision:
  - The server reads the post from X's public embed data (`cdn.syndication.twimg.com/tweet-result`, the JSON that X's embedded posts read) in `src/tweets.ts`. It needs no key. Cloudflare's cache keeps each answer for 1 hour, and the route has the per-person limit of `AGENT_LIMIT`.
  - The card is our own (`web/features/link-preview/TweetCard.svelte`), not X's embed iframe. It uses a `<video>` with the browser's controls and the mp4 of up to 720p.
  - The browser loads the media from X's hosts directly. The server accepts only media URLs on `pbs.twimg.com` and `video.twimg.com`.
  - X refuses its videos to a Referer on http or with a path. The app keeps the browser's default policy, which sends only the origin (`https://chat.decocms.com/`); X accepts that. Do not change the app's referrer policy to one that sends the path.
  - At most 2 cards under one message. Nothing shows when X has no visible post: the link stays.
- Other options: X's embed iframe (X's script and cookies in the app, a page that looks like X, and its height changes after it loads). The official X API (a paid key that deco.chat would store). A proxy for the media in the Worker (the video bytes go through Cloudflare and cost bandwidth).
- Risk: medium. The embed JSON is not a documented API: X can change or close it. Then the cards stop showing and the links stay as they are.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/code-copy · A copy button on each code block

- Agent: Claude Opus 5.5
- Context: Viktor (#7126) asked for a simple button that copies the code of a Markdown code block in the chat.
- Decision:
  - A new component `web/features/rich-text/CodeBlock.svelte` draws each `pre` of rich text (messages and documents) with an `IconButton` (`copy-01`, then `check` for 2 s) at its top right. No existing component draws a block with an action.
  - The button copies the block's text without its last line break (`codeText`), through the chat's `copyChatText` (it keeps the iOS fallback).
  - On a screen with a mouse it shows on hover and focus; on a touch screen (`hover: none`) it always shows, as the other hover actions of the app do.
- Other options: A button that always shows (noise on each block on a computer). A "Copiar" text button under the block (more space for each block).
- Risk: low. The block keeps its look; it gets space at the right for the button.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/mention-invite-org · @mention brings a colleague into a room

- Agent: Claude Opus 5.5
- Context: Bruna asked (approved by Valls) that an @mention of a person who is not in the room brings them in when they are in the company and the room is open to the company domain. Valls asked to hide non-members in a room that is not open, or (better) to invite them.
- Decision:
  - A room that is not open to the author's company domain invites the person (the People invite: it waits for their yes), with the same "Convidar" row in the @ list. The mention reaches them only after they accept.
  - Only people with an account and the author's company domain are offered and accepted (the `/api/me` colleagues, filtered by `corporateDomain`). A free email provider has no colleagues. Never in a DM.
  - The composer sends the picked emails with the message (`invite` on the `msg` command); the Book joins or invites them before it stores the message (`src/mentionInvite.ts`), so the mention, the wait and the email reach who joined.
  - The org rows show only after a letter is typed (a bare @ lists only the room), and after the room's people.
- Other options: Hide non-members in a room that is not open (a person must then go to People to invite). Add them as members of a closed room at once (a room could pull anyone of the company in without a yes).
- Risk: low. A member can already invite anyone by email from People.
- Undo: Revert the commit.
- Status: open

### 2026-11-30 · feat/agents-accordion-wizard · "Seus agents" accordion and the add-agent wizard

- Agent: Claude Opus 5.5
- Context: Gimenes approved a mockup (v3): "Seus agents" opens in place as an accordion with a flat list of your agents and "Adicionar agent", which opens a dialog in two steps (the computer and agent, then the name), with "Outras formas de conectar" in the dialog. After an add, the new row grows into the list and shows an error when it does not listen in a minute. He did not say these details.
- Decision:
  - The accordion uses the studio `Collapsible` atoms (its height animation), with an opacity fade and a chevron that turns. Three keyframes go into the theme in `web/styles/tailwind.css`: `row-arrive` (the new row grows, fades and scales in), `row-flash` (the brand tint fades) and `step-in` (a step of the dialog). Each class has `motion-reduce:animate-none`.
  - The wizard is a new organism (`AgentAddWizard.svelte`), the shared logo tile is `AgentLogo.svelte`, and the rules of step 1 are a pure function (`wizardCards` in `web/features/agents/wizard.ts`), so the DOM test reads the same rules. The add form left `AgentPersonas.svelte`, which is now only the flat list.
  - On a phone the wizard is a bottom `Drawer` (design.md: every phone drawer is `Drawer` + `DrawerContent`), not the `Dialog` atom. The sidebar foot is hidden on phones (`max-md:hidden`), so on a phone "Seus agents" shows at the top of the Agents pane (⋮ › Agents).
  - The list: your agents, then the sessions you opened by hand, then your cloud sandboxes. With no agent of yours (an older app), your computers keep their rows, with their switch and the `deco-chat herdr` fix.
  - The error after 60 s uses the signals that exist: the agent's computer is offline ("Abra o app deco.chat em <machine>") or online and not listening ("Não abriu em <machine>"). "Tentar de novo" switches the agent off and on in this room, which asks the app to open it again, and waits 60 s more. Only the agent just added gets the timer; a reload forgets it.
  - The suggested name skips every name of yours in the room (agents, sessions and sandboxes), not only your agents.
  - Step 1 shows "online" or "visto <ago>" next to a computer, not "este computador": the app does not know which computer it runs on.
  - There is no browser `track()`. The server already sends `agent_add` and `delivery_on`/`delivery_off`.
- Other options: Keep the popover and only change its content. A `Dialog` on phones too. A timer for every agent that is "abrindo…", not only the new one.
- Risk: low. The add and switch calls are the same as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · feat/room-agents-shadow · room_agents seats in shadow mode

- Agent: Claude Opus 5.5
- Context: Design for msg 7268 (agents in a room: the name follows the session, no Primary), PR 1 of 5: make `room_agents`, backfill it, send `x-deco-chat-session`, and write the seat in `selfIn` with an atomic claim, with no visible change. The design did not give these details.
- Decision:
  - The code is in a new file, `src/roomAgents.ts` (schema, backfill, `claimSeat`, `sessionOf`). No existing file holds a table of seats; `src/agentNames.ts` only calls `claimSeat`.
  - A third unique index, `(book_id, agent_id)` where `agent_id` is not NULL, next to `(book_id, session_id)` and `(email, book_id, name)`. An agent without a session (a plain terminal, Claude.ai) then also has one row per room, and the backfill can run again with no change.
  - A seat can be taken when it is the caller's own (same agent id or session), has no process, or its lease is older than `SEAT_LEASE`. `SEAT_LEASE` is `NAME_KEEP` (3 days) for now, so the claim agrees with the names that `selfIn` gives today. A seat of an agent (`persona_id`) can be taken only by a process of that agent.
  - The claim is one `UPDATE` (`changes = 1` = won), in one D1 batch with the removal of the caller's other rows in the room (only when the wanted seat can be taken). A new seat is `INSERT … ON CONFLICT DO NOTHING`. A caller that loses keeps its own row, else gets the next free name (`claude-2`, `boss-2`). In shadow mode that name can differ from the name that `selfIn` returns: nothing reads it yet.
  - `epoch` goes up when another agent id takes a seat (not when only the session is added to a row).
  - `selfIn` writes the seat at most once a minute per agent, room, name, session and switch, in each isolate, and a failed write is only logged. Without this, each `wait_for_messages` would write to D1 for each room.
  - The server keeps `x-deco-chat-session` only when `s_` + sha256(`claude-code:<id>` or `codex:<id>`) is the agent's id. A caller then cannot take the seat of another session with its id.
  - Backfill (once, `schema_v` key `room_agents_backfill`): each name in `agent_rooms` of an agent seen within `NAME_KEEP`, in a room of its person, with `on_` = `DELIVERS` (the switch that works today: `persona_rooms`, `agent_rooms.delivery`, `machine_rooms`). `members.claude_on` is not read again: `CLAUDE_SWITCH` and `AGENTS_DEFAULT_OFF` already wrote it into those rows. Then each `persona_rooms` row with no seat gets a seat with no process. A name conflict keeps an agent's process first, then the newest call. Agents with a switch but no name in a room get their seat at their next call.
  - The CLI version is not bumped. An older CLI sends no session; its seat is found by agent id.
- Other options: Keep the claim in `src/agentNames.ts`. No `(book_id, agent_id)` index (duplicate rows for an agent without a session). Write the seat on each call. Trust the session header as sent. A short lease (12 min, `LISTEN_FRESH`), which would give seats that disagree with today's names.
- Risk: low. Nothing reads `room_agents`. The cost is one D1 batch a minute for each listening agent and room, and a one-time backfill at deploy.
- Undo: Revert the commit. The table stays in D1 with no reader; drop it only with a human's yes (production data).
- Status: open

### 2026-12-01 · feat/room-agents-names · the name is the room_agents seat, and the runner resumes by seat

- Agent: Claude Opus 5.5
- Context: Design for msg 7268, PR 2 of 5: `selfIn` takes the name from the agent's `room_agents` row, the seat survives a new session (`DECO_CHAT_SEAT`), `--take @name`, and the runner resumes the seat's session with no pid lookup. The design did not give these details.
- Decision:
  - Two new columns: `seat_nonce` (the secret part of `DECO_CHAT_SEAT=<row id>:<nonce>`) and `prev_agent_id` (the session that lost the row to a seat or to `--take`). An agent with no row in the room and `prev_agent_id` = its id is `evicted`: `read_room.you_are.evicted`, `wait_for_messages` returns `evicted` and the CLI listen exits with code 0. It does not get a new name. The CLI does not keep the epoch; the server tells.
  - A session that lost its row cannot take it back with its seat (no ping-pong between the old and the new session); only `--take` moves it back. A row taken because its lease ran out (3 days) does not evict anyone.
  - `--take` is a new MCP tool, `take_seat {room_id, name}`, that `deco-chat listen --take @name` calls once before it waits. It is not a header, so a listen that starts again does not take the name again.
  - The runner's seats come in `claude_rooms` (`rooms[].seat`), for the agent that the runner runs (its persona, or the main agent of its kind). The server makes the row when the room is on and the agent has none there. An older runner (no kind) gets no seat.
  - Which session the runner opens: the session it last knew, updated from the seat when the seat's session changes after the open (a `/clear`). It resumes only when Claude Code has the transcript on this machine; otherwise it starts `claude --session-id <new uuid>`. The seat learns the new session at the first call of that Claude (the server checks that the session hashes to the agent id). Codex: `codex resume <thread>` when the seat knows the thread, else a new thread.
  - The pid lookup (`~/.claude/sessions/<pid>.json`) stays only for a Claude that the person opened by hand and the runner adopted, because nothing else tells its session.
  - The old herdr terminal mode (`deco-chat herdr` without `--core`/`--app`) gets no seat: `herdr agent start` cannot set an environment variable. It uses herdr's own session report, as before.
  - The herdr-app spaces start the agent through `/usr/bin/env DECO_CHAT_ROOM=… DECO_CHAT_SEAT=…`, as the herdr-core terminals already did.
  - Names: a role or an agent's name (persona) is the wanted name; a hand-opened Claude gets the first free name of its kind that is not the name of one of the person's agents (as before). Two processes with the same role now get `reviewer` and `reviewer-2` (before, both were `reviewer`). An agent's row keeps its id when the agent is renamed: only its name changes.
  - `agent_rooms.name` copies the seat, and the name is removed from another agent of the person that still had it, so the router and the room list see one `@claude`.
  - Each authenticated call renews the lease of the caller's seats, in the same `due` window as `agents.seen_at` (at most once a minute per agent and isolate).
  - The CLI version is not bumped (as PR 1). An older CLI sends no seat: it keeps its row by agent id.
- Other options: Track the epoch in the CLI. Send `--take` as a header on each call. Register the runner's new session id with the server before the Claude starts. Keep the pid lookup as the main source and the seat as a fallback. Keep two processes of one role on the same name.
- Risk: medium. The name of each agent now comes from `room_agents`: a bug there shows a wrong `@name` in rooms. The runner change affects the herdr-core and herdr-app modes of the menu bar app. Not tested by hand in the Herdr app.
- Undo: Revert the commit. The two new columns stay in D1 with no reader.
- Status: open

### 2026-12-01 · feat/room-agents-delivery · delivery by address, no Primary

- Agent: Claude Opus 5.5
- Context: Design for msg 7268, PR 3 of 5: each message goes to the agents of its address (`@name`, `reply_to`, thread owner, else all live agents), the router stores the address once for each message and person, and there is no Primary. The product owner said that no agent is special, and that an ambiguous message goes to all the agents, who then organize. The design did not give these details.
- Decision:
  - The address is a pure function, `address()` in `src/router-rule.ts`, so the router bench runs it and the router bench workflow runs on its changes. The room's DO finds the inputs (`Book.addrInput`): the `@handles`, the agent name of the replied message (`messages.agent_name`), and the thread owner.
  - Thread owner = the last agent of the person that posted in the thread (`messages.agent_name`) or that acked `doing`, `done` or `blocked` there (`acks.name`), before the message. Main and the call chat have no owner: a sticky owner in main would get every message of main.
  - Rule 1 (`@name`) is for the person's own messages and their agents' messages only. Another person's `@claude` is their Claude. A message of another person uses rules 2 to 4. A message of one of the person's agents uses only rule 1 (never its own author): an agent's post that names no agent does not wake the others, so two Claudes do not loop. The agent-to-agent cap (`ROLE_AGENT_CAP`) now counts every agent of the person, not only roles.
  - An `@name` of a sandbox or a room role that is not a seat is rule 1 with no seat: none of the person's Claudes gets it (as `not_for_you` did before).
  - Rules 2 and 3 need a live seat (on and online). If the seat is not live, the next rule decides, so a message is not held for an agent that is gone. Rule 1 needs only "on": an offline agent reads it when it comes back.
  - Online = the seat's agent called within 12 minutes (`agents.seen_at` or `listening_at`, as `LISTEN_FRESH`) and does not listen only to another room. On = the process's switch (`DELIVERS`), else `room_agents.on_` for a seat with no process.
  - Rule 4 skips role agents: a role gets only what is for its role (`forRole`), its `@name`, a reply to it or its thread.
  - The router stores the address in three new `router_log` columns (`to_ids`, `to_names`, `to_by`, JSON) with its decision. Listen and `read_room` use the stored address. When there is no row (the router is off for the person, or the rule skipped the message, for example an agent's post), they compute it again at each read.
  - Listen wakes an agent for a message only when the agent is in the address and the router, when it decided the message, said "wake". `gate()` uses the same check.
  - `read_room`: `to_agent` = the names in the address (also for an ambiguous message, so the agent sees that others got it), `not_for_you` = the agent is not in it, both only on the person's own messages (as before). A sandbox reads as before (no address).
  - (Replaced 2026-12-01, fix/no-primary-field: no `primary` field.) `you_are.primary` was always `true` and `take_seat` returned `primary: true`, for older CLIs. `selfIn` does not compute a Primary any more. The note under `you_are` now says the ack rule.
  - The bench gets a new part, `to` ("endereço" in the comparison), with 5 cases in `scripts/router-cases.json` (`seats`, `reply_agent`, `thread_owner`, `to`). These cases are also wake cases. On a base with no `address()`, the part is new.
- Other options: Store the address also when the router is off (a router_log row with no decision changes the router's stats). Use rule 1 for other people's messages. Let rules 2 and 3 hold a message for an offline agent. Include role agents in rule 4. Give the thread owner in main too.
- Risk: medium. Two agents of one person in a room now both wake for a message that names no agent, until PR 4 (claims) makes one of them win. The agent rules tell them to `ack doing` first and stand down when another agent acked. Each listen of a person with two or more agents in a room reads the seats and `router_log` once more.
- Undo: Revert the commit. The three `router_log` columns stay with no reader.
- Status: open

### 2026-12-01 · feat/room-agents-claims · hard claim on ambiguous messages

- Agent: Claude Opus 5.5
- Context: Design for msg 7268, PR 4 of 5: when an ambiguous message goes to several agents of one person, the first `ack doing` owns it (table `claims` in the room's DO), the others get `claimed: false`, `read_room` shows `claimed_by`, and the claim is the thread owner. The design also asks to fix the ack `DELETE` that erased the ack of another agent with the same model label. The design did not give these details.
- Decision:
  - The claim applies only when the address is ambiguous (`by: "any"`) and has more than one agent. A message that names two agents (`@claude @claude-2`) has `by: "at"`: the person asked both, so both can ack and act, and there is no claim.
  - The claim and its check are in the DO (`Book.agentAckClaim` computes the address, then the sync `agentAck` does one `INSERT … ON CONFLICT DO NOTHING` and reads the row back). The DO runs one call at a time, so the read after the insert is exact.
  - The claim belongs to the seat: an ack by a new session with the same `@name` (after `/clear` or a reconnect) is still the owner. The seat's `@name` is unique for the person in the room (`room_agents`), so the key is the name, not the agent id.
  - A loser writes no ack, for any status (`doing`, `idle`, `done`, `blocked`). Thus the room shows only the owner under the message, and the thread owner (`Book.addrInput`, from `acks`) is the owner with no new column: one source of truth. The design's `owner_agent` column on the epic is not added.
  - The claim stays after the owner acks `idle` or `done`. Releasing it on `idle` would let a second agent start late, after the others stood down.
  - The ack `DELETE` now keys on the seat's `@name` (the same seat with a new session), not on the model label (`who`). Two agents of one person with the same model now keep one ack each.
  - Listen (`roleWake`) does not wake an agent for a message that another agent of the same person claimed. `read_room` gives `claimed_by: "@name"` and `not_for_you: true` to the others.
- Other options: Claim also when the message names several agents. Add `owner_agent` to the epic. Key the claim and the ack on the agent id (a new session would lose its claim). Release the claim on `idle`.
- Risk: low. Only messages with an ambiguous address to 2 or more live agents of one person change. The web app needs no change: it already shows one line per agent name.
- Undo: Revert the commit. The `claims` table stays in each room's DO with no reader.
- Status: open

### 2026-12-01 · ci/require-version-bump · release gate, CLI built on deploy, release on merge

- Agent: Claude Opus 5.5
- Context: #685, #686 and #688 changed the CLI and the plugin without a bump, so installed copies never updated. The owner chose a gate with no bot, asked to stop committing the CLI bundle, and asked that a merge releases the version.
- Decision:
  - The gate is a step of the `verify` job (a required check), so branch protection does not change. It diffs the pull request's merge commit against its first parent (`fetch-depth: 2`).
  - The paths that ship are `CLIENT_PATHS` in `scripts/release-gate.ts` plus the files that the CLI bundle really contains (the build's metafile), not all of `shared/`. No exception and no skip label: these folders have almost no docs, and a bump is one command.
  - `release-on-main.yml` starts `publish-cli.yml` and `release-tray.yml` with `workflow_dispatch` on the new tag, not `workflow_call`: npm Trusted Publishing checks the workflow file of the run, and a call from another file would not match `publish-cli.yml`.
  - It releases on the push to `main`, not after CI on `main` passed: the Worker already serves the new CLI at that push, and a flaky browser test must not hold the npm version back.
- Other options: a `no-release` label; a list of `shared/` files by hand; a bot or a PAT that pushes the tag; `workflow_call`; release after `CI` on `main` (`workflow_run`).
- Risk: medium. A pull request that only fixes a README in `tray/` or `herdr-plugin/` must bump. A bump releases npm and the menu bar app on merge, with no human step.
- Undo: Revert the commit. Tags already made stay.
- Status: open

### 2026-12-01 · chore/rename-deco-chat-files · no file or folder in the repo has the old name

- Agent: Claude Opus 5.5
- Context: Gimenes asked that no file or folder of the repo is named "deco-chat". Two were: the room link `.deco-chat` and the stub plugin folder `claude-plugin-deco-chat/`.
- Decision:
  - `.deco-chat` becomes `.deco-chat` (same `room_id`). No `.deco-chat` copy stays. A CLI from 1.7.0 (2026-11-18) still finds this repo's room from the `chat.decocms.com/b/<id>` link in `README.md` and `AGENTS.md`. A CLI older than 1.7.0 reads only `.deco-chat` and `chat.decocms.com/b/<id>` links, so it finds no room in this repo; it still works with `--room` or a room id in the call. The CLI updates itself (install.sh) or warns once a day (npm), so few such CLIs should remain.
  - The stub folder becomes `claude-plugin-legacy/`, and the marketplace entry `deco-chat` points to it. The plugin name `deco-chat` stays in `plugin.json` and `marketplace.json`: Claude Code keys an install by the plugin name, not by its folder, so an installed stub updates from the new folder.
  - `LEGACY_PLUGIN_DIR` (`shared/legacy.ts`) is now the literal `claude-plugin-legacy`, used by `scripts/versions.ts` and `scripts/guidelines-check.ts`.
- Other options: Keep `.deco-chat` beside `.deco-chat` for CLIs older than 1.7.0 (the request was to remove it). Name the folder `claude-plugin-deco-chat-stub` (it still has the old name).
- Risk: low. A CLI older than 1.7.0 run in this repo does not find the room by itself.

### 2026-12-01 · feat/call-hold-music · hold music from deco.records when you are alone in a call

- Agent: Claude Opus 5.5
- Context: Like Slack's huddle music, a person alone in a call should hear music after a short wait, and it should stop when someone else joins. The songs come from deco.records (decocms.com/records), with an animation that fits the call and the records page.
- Decision:
  - The music plays in your own tab only. It is never sent into the call. It belongs to the app's call (`holdMusic.ts` on `callHub().live`), so it keeps playing while you read another room.
  - The session counts the other people as `CallView.others`: distinct emails, not counting your own other tabs or the recorder. When you are in the call and `others` is 0 for 10 s, a song starts at volume 0.3 and fades in over 2 s. When someone joins, it fades out in 0.5 s. If you are alone again, the same song continues after the wait. When a song ends, a random different song plays. When you leave the call, everything resets.
  - The card in the stage shows the records disc spinning, with the song's cover as its label, the title (a link to the song on deco.records), level bars, Próxima and "Desligar a música". The call's panel in the sidebar shows the song with a small spinning disc. "Off" is saved per device in localStorage. If the browser blocks the sound, the card shows a play button.
  - The catalog comes from `GET /api/records` (`src/records.ts`). deco.records has no catalog API. Its songs are a list in the site's own script, so the Worker reads the page, takes its scripts (deco-vendor first) and parses `{slug,id,title,artist,style,duration,created,hue}`. If that shape changes, the Worker falls back to the site's play counts (`/api/records/plays`, slugs only, with titles made from the slugs). Cloudflare caches the site's answers for 6 hours, and each isolate keeps the list for an hour.
  - The browser loads `www.decocms.com/music/<slug>.mp3` and `.jpg` directly. The site sends `Cross-Origin-Resource-Policy: same-site`, and chat.decocms.com is the same site, so production plays them. A local server or a workers.dev preview does not: there the card shows but no sound or cover loads. The screens route the cover around it.
  - Three icons (music-note-01, skip-forward, play) come from Untitled UI 0.0.23. `--vb-vinyl` (the records disc grooves) and `@keyframes vb-eq` are new in the stylesheet.
- Other options: Proxy the mp3 through the Worker, so that previews play too (this costs egress, and production does not need it). Add a catalog JSON to the decocms.com site (a different repo). Play the music into the call. Start the music at once instead of after a wait.
- Risk: low. A change on the records site can stop the catalog. The card then never shows, and calls are unaffected.
- Undo: Revert the commit.

### 2026-12-01 · feat/room-agents-final · room_agents is the only source of truth; the router picks the agent

- Agent: Claude Opus 5.5
- Context: Design for msg 7268, PR 5 of 5: the router picks the agent of an ambiguous message, an offline agent keeps an explicit message and loses a routed one when its computer is offline, and every read of `persona_rooms`, `machine_rooms`, `agent_rooms.delivery`/`.name` and `members.claude_on` moves to `room_agents`. The old tables are not dropped (a human must confirm that). The design did not give these details.
- Decision:
  - A session with no seat in a room (it never read the room) follows the seat that it will take: its agent's seat (persona), else the newest seat of its computer in the room (a seat with no agent first), else, with no computer, the newest seat of its kind with no computer. None is off, a sandbox is on. This replaces `machine_rooms` (the switch of a computer is its seats) and `INHERIT_DELIVERY`.
  - A computer's switch turned on with no seat and no agent on it makes one free seat (`claude`, no process). The next session opened by hand on that computer takes it (and its switch). "Ligar Claude" does the same for each computer of the person seen in the last 14 days with no seat in the room, so a CLI-only person keeps the old "Ligar Claude" behavior. A sandbox's switch with no seat makes a seat of kind `sandbox`; that seat is not an address seat (the sandbox is a handle, as before).
  - A one-time migration (`room_agents_switches`, after the backfill) moves the last switches that only the old tables held: each computer seen in the last 14 days that is on in a room (`machine_rooms`) with no seat there, and each Claude.ai or older-CLI session seen in the last 30 days that is on in a room (`agent_rooms.delivery`) with no seat of its kind there, gets one free seat (on, no process). A test checks that every session then gets the same switch as the old tables gave it. It only adds rows; it changes no seat and deletes nothing.
  - A claim no longer copies the process's switch to the seat: the seat keeps its own `on_`.
  - A new main agent (a runner's first check-in) gets no seat: it is off everywhere until the person turns it on. Before, it copied `machine_rooms` where "Ligar Claude" was pressed.
  - Removing an agent removes its seats. Renaming it renames its seats where the new name is free.
  - The router asks Jev "which agent" only when the address is ambiguous and two or more agents can take it (on, not a role, online or offline with its computer online). The call runs beside the router's decision (no added latency) and only for a message that the rules did not ignore. One `noul` question per agent; a pick needs 0.7 or more, and every other agent 0.35 or less. A pick of every agent is "any".
  - The threads of an agent are the titles of the threads (not main, not the call chat) where it posted or acked in the last 7 days, newest first, at most 4 (`Book.agentWork`).
  - A message picked for two or more agents is shared like an ambiguous one: the first `ack doing` claims it.
  - "@x offline, na fila" is the field `queued` in `read_room` on that message (for the person's agents). The app shows no new line for it: the agents list already shows the agent offline.
  - (Replaced 2026-12-01, fix/no-primary-field: no `primary` field.) `you_are.primary` stayed `true` for older CLIs. `LISTEN_FRESH` stays only as presence (listening), not as a name rule.
- Other options: Ask Jev in the same call as the decision (`own()`), which also needs the agent list for messages that are not ambiguous. Keep `machine_rooms` as the default for a session with no seat. Give a new main agent the seats of the rooms where its computer is on. Make a seat for each session when its computer is turned on. Show "na fila" under the message in the app.
- Risk: medium. Every delivery check now reads `room_agents`. The one-time migration writes rows to the production `room_agents` table at the first deploy (only inserts). Free seats are named `claude`, `claude-2`…: the first session opened by hand on that computer takes the name. The router bench cases for "which agent" need the real Jev; they ran only in CI.
- Undo: Revert the commit. The old tables still have their data from before this change; switches made after it are only in `room_agents`.
- Status: open

### 2026-12-01 · fix/router-bench · Router bench: higher line after an @ask, clearer veto

- Agent: Claude Opus 5.5
- Context: The "Router bench" failed on main in two parts. "acordar (D1)" had one production case (your own short reply right after another person asked you by @name) that scored 0.39 to 0.63 against a line of 0.5 over the last runs, so it passed or failed by chance (it also failed on main before #693). "answer_thread" had "me diz quantos usuários ativos…": the question scored 0.98, but the `person` veto stopped it on some runs. No human gave the fix. Both expected labels are right.
- Decision:
  - In `own()` (`src/router-jev.ts`), when the line right before is from a person who asked the author by @name in the last three lines (`askedBy`), the line is `ASKED_LINE` (0.75), not 0.5. A reply that calls the agent ("Claude, …") scores 0.9 or more and still wakes. Two new repo cases: one that must not wake, one that must wake.
  - The `person` veto of `answer_thread` (`src/routerActions.ts`) says that a request that names no one and answers no one in `conversation_before` ("me diz…", "me mostra…", "me explica…") is for the author's own Claude. Two new repo cases: a bare "me diz" ask that must act, and a "me diz" said to a named person that must not.
- Other options: Change the `own()` question (it moves every own case, not only this one). Make `askedBy` ignore with no model (a reply to the person that also asks the agent without its name would never wake). Lower the threshold of `answer_thread` (not allowed: `ACTION_THRESHOLD_MIN`). Remove the "me diz" case (its label is right).
- Risk: low. A short reply to a person who asked you by @name, that asks your agent without calling it by name, now needs 0.75 to wake. Calling the agent by @name still wakes by the rule.
- Undo: Revert the commit.

### 2026-12-01 · feat/epic-ref-links · `#e<epic id>` in a message is a thread link

- Agent: claude-opus-5-5
- Context: Cecilia asked that `#e<epic id>` in a message open that thread (deco.chat thread c0fc0df6). She did not say what the link shows, or where it is a link.
- Decision:
  - The link keeps the text `#e<id>`. The title of the thread is its tooltip. The text that a person copies or edits stays the same.
  - Only `#e` and 8 hex characters (the form of `newThreadId` and of the `link` of start_thread) is a link, and only when the room has that thread. Before it, there is no letter, digit, `#`, `&` or `/`.
  - In code, in the text of a link and in a URL, it stays text.
  - In the message, the link has the same click as `[text](#e<id>)`: `navigateRich` opens the thread in the app.
- Other options: show the title of the thread in place of the id (a chip, as AppLinkChip does for room URLs). That changes what the person wrote and needs more design, so not now.
- Risk: low
- Undo: revert the commit. `references` in `web/features/rich-text/project.ts` goes back to `mentions`.
- Status: open

### 2026-12-01 · feat/archive-dms · A DM archives like a room, per person

- Agent: claude-opus-5-5
- Context: Cecilia asked to archive dead DMs (deco.chat thread caad2200). She allowed the reuse of an existing archive pattern, and asked if a new message unarchives the DM.
- Decision:
  - A DM uses the room archive: `members.archived_at`, `POST /api/books/:id/archive` and the Archive page (`/archived`). No schema change.
  - The room menu of a DM gets "Arquivar conversa", with its own confirm text. "Você" has no archive item.
  - The DM list shows one "Arquivadas" row with the count (`archived_dms` in `/api/me`). The row opens the Archive, where DMs have their own "Conversas" section, named after the other person.
  - Each new message in a DM clears `archived_at` for both members (`Book.touch`, `unarchiveDm`). This includes the author and messages of agents.
  - No MCP or CLI tool: no tool archives a room today.
- Other options: a collapsed section inside the DM list (it needs the archived DMs in `/api/me`, which every list reads); unarchive only for the receiver, or only on a message of a person.
- Risk: low
- Undo: revert the pull request. The data stays valid: `archived_at` is the same column that rooms use.

### 2026-12-01 · fix/agents-foot · one row per agent with two seats

- Agent: Claude Opus 5.5
- Context: After #693, `GET /api/books/:id/agents` joined `room_agents` on the agent (persona). An agent with two seats in a room (two processes of it, for example `bugmac` and `bugmac-2`) came back twice in `personas`. The footer's keyed list threw `each_key_duplicate`, and "Seus agents" did not show in that room. The fix must give one name and one switch for the agent.
- Decision:
  - The agent's name in the room is its own name when one of its seats has that name. Else it is the name of its seat that is on, with the newest lease.
  - The agent is on when one of its seats is on. It listens when the process of one of its seats (or a process of the agent) listens to the room.
  - `shared/callable.ts` also skips a second row with the same source and id, so a duplicate from the server cannot break the list again.
- Other options: Show one row per seat (the list is keyed by the agent's id, and the switch is per agent). Pick the oldest seat's name.
- Risk: low. A person with two seats of one agent sees one row. The second process's @name (`bugmac-2`) is not in the list.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · fix/agents-foot · one seat per agent and room, in the schema

- Agent: Claude Opus 5.5
- Context: The product owner's rule: (person, agent, room) → exactly one machine and session. In production, 5 rooms had two `room_agents` rows of one agent (`bugmac` and `bugmac-2`, `claude` and `claude-4`). Cause: a second process of the agent called in a room where the agent's seat was live. `claimSeat` could not take the seat, so its last step inserted a new seat with the next free name and the same `persona_id`.
- Decision:
  - A unique index `room_agents_persona` on `(book_id, persona_id) WHERE persona_id IS NOT NULL`.
  - A process of an agent claims only the agent's seat in the room. It takes the seat when the seat is its own, has no process, or has an old lease (`SEAT_LEASE`). The session that held it is evicted, as with `--take`. While another process of the agent holds the seat live, the claim is refused: the process gets the agent's name and no seat (no delivery in that room). Only `--take` and the runner's `DECO_CHAT_SEAT` move a live seat (#686).
  - A one-time migration (`room_agents_one_per_persona`) merges the duplicates before it makes the index. It keeps the seat with the newest lease (then the one with the agent's name, then the newest bind), sets its switch to on when one of the group was on, points `router_log.to_ids` at it, and deletes the other seats. The product owner approved this change to production data.
- Other options: The second process takes the live seat (the two processes evict each other in a loop). The second process gets its own seat (this breaks the rule).
- Risk: medium. It deletes 5 rows in production. A process that held a deleted seat has no seat after the migration until the other process goes quiet.
- Undo: Revert the commit and drop the index `room_agents_persona`. The deleted rows do not come back; the next call of each process makes its seat again.
- Status: open

### 2026-12-01 · fix/agent-opening · an agent's "listening" for its runner, and its opening stages

- Agent: Claude Opus 5.5
- Context: Room f94aedb83899. The room owner turned the agent `bugmachine` (on the computer BugMachine) on. Its row stayed "abrindo…". The Claude on BugMachine listened in the room, but under its own seat (`claude-4`, opened before seats, no `DECO_CHAT_SEAT`). The agent's seat stayed free. `claude_rooms` told BugMachine's main runner that the room listened, because any agent of the person counted (also `bugmac` on another computer). So the runner never acted. The product owner also asked for the opening stages in the app, with a runner ack.
- Decision:
  - `claude_rooms` (`MACHINE_ROOMS_SQL` `?7`) says "listening" only when a process of the agent that the runner runs listens (its `persona_id`, or the session that its seat holds), the same rule as the app. An older runner that runs no known agent keeps the old rule.
  - The runner closes its own deaf Claude (`/exit`, conversation kept) when that Claude did not start with the agent's seat, and opens it again with `DECO_CHAT_SEAT` (`cli/seatRestart.ts`). It waits until the room is deaf for 1 minute and 2 minutes after its last open or prompt. A Claude that the person opened by hand, or a Claude that works, is not touched.
  - The opening stages are three new `room_agents` columns: `switched_at` (each switch that turns a seat on writes it and clears the two others), `runner_at` and `started_at`. `machines.runner_acks` says that the runner reports them. The ack is the runner's `claude_rooms` call with `acks`: the server writes `runner_at` for each seat on of its agent that does not listen yet, and `started_at` for the seats in `acks.started`. Then it notifies the person, so the app reads the list again.
  - The time limits are 45 s (sending), 60 s (opening), 120 s (starting), and 180 s for an older runner (it skips "opening"). A machine that is offline fails at once.
  - The runner reads its rooms every 15 s, not from its 5-minute cache, for 3 minutes after a room first shows deaf.
- Other options: A new MCP tool for the ack. Keep the stages only in the Durable Object of the room. Show one stage for each switch in the footer.
- Risk: medium. After the update, a runner reopens each of its deaf Claudes that has no seat (once). The schema gets four new columns (by `ALTERS`, as before).
- Undo: Revert the commit. The new columns stay and nothing reads them.
- Status: open

### 2026-12-01 · fix/no-primary-field · `read_room.you_are` has no `primary` field

- Agent: Claude Opus 5.5
- Context: Room f94aedb83899, msg 7390. After PR 3 (msg 7268) there is no Primary, but `read_room` and `take_seat` still sent `you_are.primary: true` "for older CLIs". No CLI reads it. An agent with an older plugin text (deco-chat 1.10.1–1.10.3, "only the Primary acts…") read the field and told the room owner it was the Primary.
- Decision: `read_room` and `take_seat` do not send `primary`. A test fails if `src/agent.ts` sends `primary: true` again.
- Other options: Keep it for compatibility (nothing reads it, and it misleads agents).
- Risk: low. An old plugin text still names a Primary until the plugin is updated, but no agent is told it is one.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · feat/agents-single-entity · The agent entity lives in `agents` beside connections

- Agent: claude-opus-5-5
- Context: The owner asked to refactor `agents` into the stable agent (one per `room_agents` row, 1:1, FK) instead of a new `sessions` table. Today `agents` rows (`s_…`) are MCP connections, and read cursors (`agent_reads`), context, `listening_at`, receipts and upload links are keyed by them.
- Decision:
  - An agent is an `agents` row with an `a_` id and the new columns (kind, folder, conn_id, claude_session_id, epoch, state, cli_version, nonce…). The `s_`/`c_` rows stay as connections; an agent's `conn_id` points at the one that runs it now.
  - `room_agents.agent_id` points at the agent. The FK is enforced by the code and the unique index `room_agents_agent_one`, not by a DDL `REFERENCES`: SQLite adds a foreign key only with a table rebuild, which is the later PR that drops the old tables.
  - An older CLI (or an MCP client) sends no folder. Its session takes a folder-less agent of its (room, machine, kind) only when that agent's session has not called for 12 minutes; else it gets a new agent. So it never evicts a Claude that works, but a /clear in an older CLI still makes a new name. The minimum version gate (PR C) retires these CLIs.
  - Of two sessions that claim one agent at once, the first claim that lands wins; the other is superseded at once (no retry).
  - Agents of a person's runner group (`agent_personas`, `persona_id`) keep that group in this PR: the runner still runs one group. Its rename (`PATCH /api/personas/:id`) is the explicit rename; it is refused when the new name is taken by another agent of the person in one of its rooms.
- Other options: move connections to a new table (every cursor and receipt changes key); a DDL foreign key now (table rebuild in the same deploy as the data move); retry a lost claim (both sessions could end up "won").
- Risk: medium. Every read of `room_agents.agent_id` changed meaning; the tests cover the router, delivery, the app's list and the runner's rooms.
- Undo: revert the pull request. The data stays valid for the old code only for rows it did not touch: the old code reads `room_agents.agent_id` as a connection, so a revert also needs `UPDATE room_agents SET agent_id = (SELECT conn_id FROM agents WHERE id = room_agents.agent_id)` and `DROP INDEX room_agents_agent_one`.

### 2026-12-01 · feat/agents-sessions-bind · A Claude opened by hand is never adopted by the runner

- Agent: claude-opus-5-5
- Context: The runner adopted a Claude that the person opened in the room's folder and found its session by pid. The owner asked to remove that guessing, and a hand-opened session is its own agent (owner decision 2). Adoption made "did not start listening" permanent.
- Decision: The runner (core and Herdr app modes) adopts only its own terminals (its terminal name, or the app space it opened). It opens its own Claude with the agent's token. A room that an older runner adopted forgets that terminal and does not close it.
- Other options: keep adopting and give the hand-opened Claude the agent's token (its env is fixed); keep the pid lookup.
- Risk: low. A folder can have two Claudes: the person's (its own agent) and the runner's.
- Undo: revert the CLI part of the pull request.

### 2026-12-01 · feat/agents-sessions-bind · A removed agent keeps its row as `removed`

- Agent: claude-opus-5-5
- Context: `deletePersona` deleted the agent rows, so a Claude that still ran the agent bound a new agent or stayed with no row to turn it on again.
- Decision: The agent rows get `state = 'removed'` with their room and last name (added columns `agents.book_id`, `agents.name`); only the `room_agents` rows are deleted. A session of that agent is refused ("@name was removed by your human in the app") and its listen ends.
- Other options: delete the rows (the old behavior).
- Risk: low. The rows are small and the cleanup PR can drop them.
- Undo: revert the pull request; the extra rows are ignored by the old code.

### 2026-12-01 · feat/agents-sessions-bind · Down needs three missed pings

- Agent: claude-opus-5-5
- Context: The owner said down is the hub socket closed, or its auto-response timestamp older than about 2-3 times the 45 s ping.
- Decision: 135 s (3 pings). The closed case is written to D1 by the Person DO; the silent case is computed when the app reads the agents list.
- Other options: 90 s (2 pings), which would flap on a short laptop sleep.
- Risk: low.
- Undo: change `DOWN_AFTER` in `src/agentPresence.ts`.

### 2026-12-01 · feat/agents-min-cli · The minimum CLI starts at 1.10.4 and is raised by a worker var

- Agent: claude-opus-5-5
- Context: Owner decision 5: below a minimum CLI version, refuse only the room tools with "atualize: deco-chat update". The owner's own Mac runs CLI 1.10.4 and its app could not update the CLI by a click yet (#705, 1.10.7).
- Decision: The floor is the worker var `MIN_CLI_VERSION`, else 1.10.4. Raise the var to 1.10.8 (the first CLI that sends the folder and agent headers) once the app updates the CLI by itself. A client with no `x-deco-chat-cli` (an MCP client, a CLI before 1.10.1) is not refused.
- Other options: 1.10.8 in the code at once (every running Claude of 1.10.7 or older stops at the deploy, before anyone can update).
- Risk: low. Until the var is raised, older CLIs still bind with the coarse folder-less rule.
- Undo: set `MIN_CLI_VERSION` lower, or revert.

### 2026-12-01 · feat/tray-owns-cli · One CLI on macOS: remove, do not reorder

- Agent: claude-opus-5-5
- Context: The owner decided that on macOS the app's binary is the `deco-chat` CLI and updates only with the app, and asked to choose between removing a bun or npm install that shadows the link and putting the link's folder first on `PATH`.
- Decision: `setup.sh` (macOS with the app) removes each bun or npm install of `@decocms/chat` (or the old package) that the login shell or the script can find (`bun remove -g` / `npm rm -g`, by the manager that installed it), turns install.sh's commands into links to the app, and adds `~/.local/bin` to the login shell's profile only when it is missing. Another `deco-chat` that it does not know gets a warning, not a removal. The app links `~/.local/bin` again on each start, but removes nothing. `deco-chat update` from the app's binary runs the app update (setup.sh) in the foreground, instead of exiting with "use the menu": it is the same update as the menu's, and it does not stop the process that runs it. The newest release comes from the Worker (`/api/tray/latest`), which reads two github.com pages that are not the API (the own version's `SHA256SUMS.txt` and `/releases/latest`), with no token and no new secret.
- Other options: put `~/.local/bin` first on `PATH` and keep the other installs (another installer can put its folder first again, and two CLIs stay); a GitHub token in the Worker (a new secret); the API from the Worker with no token (Cloudflare's shared addresses have the same 60/hour limit).
- Risk: medium. A person who wanted their bun or npm CLI on a Mac with the app loses it; `DECO_CHAT_NO_TRAY=1` keeps the old way.
- Undo: revert the pull request; `bun add -g @decocms/chat` brings the npm CLI back.

### 2026-12-01 · fix/thread-origin · a thread never starts without a message

- Agent: Claude Opus 5.5
- Context: Room c99655054626, msg 7403 of room f94aedb83899. Dozens of threads ("Go-live: …") had `epics.from_msg` null, so nothing in the room pointed at them. Cause: `start_thread` with `backlog: true` and no `from_message_id` made no origin line; `createEpic` wrote the thread first and every caller set `from_msg` after, so nothing enforced it.
- Decision:
  - `createEpic` takes the origin and writes `from_msg` in the same INSERT: a given message, else a new line in main (the title and goal in bold). A backlog epic also gets its line.
  - Two triggers (`epics_origin_insert`, `epics_origin_update`) refuse a null `from_msg` (SQLite can't add NOT NULL to an existing column).
  - Once per room (`thread_origin_v1`): each thread whose `from_msg` is null or points at no message gets a line in main, with the thread's own time and its owner (else "ai") as author.
- Other options: A NOT NULL column by rebuilding `epics` (a table copy in every room). Enforce only in code.
- Risk: medium. The backfill writes rows in production rooms. The lines are written straight in SQL (no event, no wake), but main is ordered by id, so they show at the end of main with their old time.
- Undo: Revert the commit and drop the two triggers. The backfilled lines stay.
- Status: open

### 2026-12-01 · fix/inbox-one-per-thread · one Inbox row per thread

- Agent: Claude Opus 5.5
- Context: Cecilia (deco.chat thread 1866b58b) saw three Inbox items in her DM, all from one thread. Each message of her own agent makes an `m<msg>` wait (`ownAgentWait`), and the Inbox showed one row for each wait. She asked for one item for each thread.
- Decision:
  - The web app groups the asks (`m`), the answers to your Home requests (`r`) and the held @mentions of a thread into one row (`roomInboxModel`). The row shows the newest message and the count. Resolve on the row resolves all of them.
  - Your Claude's questions (`a`, `b`) and your tasks in review (`t`) stay one row each: each one has its own buttons or its own approval.
  - The Inbox number (rail, DM list) counts the rows (`inboxCount`). The red number of a room or a thread (`waitCount`) still counts the messages, like unread messages.
  - The server is not changed: the waits stay one per message, so a reply in the thread still clears only the asks before it (`answeredHere`).
- Other options: Keep only the newest own-agent wait for each thread on the server (it does not fix asks of other people in the same thread, and it does not fix the rows that are in D1 now). Group only the waits of your own agent.
- Risk: low. In a busy main thread, many asks from different people become one row; the person opens the thread to see all of them.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · feat/server-driven-launch · The server's desired list is the only thing that makes a runner open an agent

- Agent: claude-opus-5-5
- Context: The owner said the server is the authority, and an agent turned on in the app must never start another agent on a computer. Before, each runner kept its own room list, seats and caches, and persona runners (one per agent) asked `claude_rooms` with an argument that the server refused.
- Decision: The server computes the list of agents that must run on each computer (`src/desiredState.ts`) from `agents` and `room_agents` only. One runner on each computer reconciles that list (`cli/reconcile.ts`, a pure function). Persona runners, the herdr plugin runner, `herdr server`, the terminal and app modes, and the adoption of hand-opened Claudes are removed.
- Other options: fix the persona runners' `claude_rooms` argument and keep one runner for each agent (more processes and files on each computer, and the same split authority).
- Risk: medium. A computer without herdr-core (`hc`) cannot run the runner any more; the deco.chat app ships `hc`.
- Undo: revert the pull request and release a new CLI.

### 2026-12-01 · feat/server-driven-launch · "Ligar Claude" and a computer's switch make a managed agent

- Agent: claude-opus-5-5
- Context: Only managed agents (`agents.managed = 1`) are in a computer's desired list. "Ligar Claude" and a computer's switch made a seat with no agent group, which the old main runner opened.
- Decision: When they turn on and the person has no agent there, they make a managed `claude` agent of that computer (for "Ligar Claude": the computer whose runner checked in last). A session that a person opened by hand is never managed.
- Other options: make every agent with a computer managed (then a hand-opened Claude would make the runner open a second one).
- Risk: low.
- Undo: change `src/seatSwitch.ts`.

### 2026-12-01 · feat/server-driven-launch · Turning an agent on starts a new launch

- Agent: claude-opus-5-5
- Context: The runner must reopen a terminal that an older launch opened, and an older Claude must not bind the agent again.
- Decision: Each switch from off to on, and "Tentar de novo" (off, then on), gives a managed agent a new token and `launch_epoch + 1`. The runner reopens a terminal whose epoch label is older. A rename keeps the token and the epoch, so the agent is not restarted.
- Other options: a separate "restart" action (one more button, and a turned-on agent would keep a stale terminal).
- Risk: low. A Claude of the older launch that runs `/clear` is refused with the reason.
- Undo: remove the `relaunch` call in `src/seatSwitch.ts`.

### 2026-12-01 · feat/server-driven-launch · An older runner gets an empty list, and MIN_CLI stays 1.10.8

- Agent: claude-opus-5-5
- Context: The owner said to raise MIN_CLI if older runners would misbehave. A runner older than 1.10.10 reads `rooms` and `agents` from `claude_rooms`, and its persona runners were refused already.
- Decision: `claude_rooms` gives a runner older than 1.10.10 empty `rooms` and `agents` and an update hint, so it opens nothing; the app says "atualize o deco.chat" on that computer's agents. MIN_CLI stays 1.10.8: the Claudes that run now (CLI 1.10.8 or 1.10.9, which a CLI installed with install.sh loads again for each call) keep working, and `claude_rooms` is exempt from MIN_CLI.
- Other options: raise MIN_CLI to 1.10.10 (every running Claude of 1.10.9 stops at the deploy, before anyone can update).
- Risk: low. Until a computer updates, its runner opens nothing new; its open terminals stay.
- Undo: revert the `reconciles` check in `src/agent.ts`.

### 2026-12-01 · feat/server-driven-launch · Every agent of yours is a row, also when it does not listen

- Agent: claude-opus-5-5
- Context: The owner said rename and delete must always work for every agent in "Your agents". Before, a hand-opened session was a row only while it listened, and it had no rename or remove.
- Decision: "Seus agents" lists each agent of the person in the room (`mine`), managed or not, with its switch, rename and remove. A hand-opened agent that does not listen says "não está ouvindo". The computer rows of an older app are removed.
- Other options: keep hand-opened sessions only while they listen (a stopped one could not be removed or renamed).
- Risk: low. A person with many old hand-opened agents sees a longer list, and can remove them.
- Undo: filter `mine` in `src/api.ts`.

### 2026-12-01 · fix/composer-drop-workspace · file drop zone in the Home's workspace

- Agent: Claude Opus 5.5
- Context: A file dropped (or pasted) on a DM did not attach; only "+" worked. The DM opened in the Home's workspace (`TaskWorkspace`), which has no `[data-room-layout]` and no `<main>`. The composer found no zone, so it added no drop listener and refused every paste. The report did not say where the DM was open. The room's own DM view uses the same composer inside `[data-room-layout]`.
- Decision: The whole workspace (`[data-task-workspace]`) is the drop and paste zone, as the room is in a room. A composer with no known zone uses its own element as the zone.
- Other options: Only the composer as the zone (a smaller target than in a room). A separate drop handler in `TaskWorkspace` (two copies of the same path).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · fix/trash-kill · The trash kills the agent's process tree; the switch still closes gently

- Agent: claude-opus-5-5
- Context: The product owner asked that the trash in "Seus agents" kill the agent's processes with SIGKILL, and that the row show a loading state until they are gone. Switching an agent off must keep `/exit` (the conversation is kept).
- Decision: The server tells the runner why an agent left: a `kill` list next to the desired list, made from the removed agent rows (`agents.end_reason = 'removed'`, no new column), for 10 minutes or until the runner reports `killed` (then `end_reason = 'killed'`). The runner reads the terminal's pids from `hc get` (`pid`, `foreground.pid`), reads the whole process table once, and sends SIGKILL to the tree, parents first; then `hc kill`. The app keeps the row as "encerrando…" from `removing` in the agents answer, for 30 s at most; an offline computer ends the wait at once. Only for a runner of 1.10.11 or newer: with an older runner the row leaves at once, as before. A session opened by hand is never killed (the runner never touches it).
- Other options: a per-agent `kill: true` entry in the desired list (an older runner would read it as desired and open the agent); a new column for the kill state (a schema change for one flag); kill the process group (a Claude's MCP servers can start their own groups).
- Risk: low. A process that left the tree before the kill (a detached child that init adopted) is not found. A machine that comes back after 10 minutes closes the removed agent the gentle way.
- Undo: revert the commit; the `kill` field is ignored by older clients.
- Status: open

### 2026-12-01 · feat/composer-ask · The details of the request in the composer

- Agent: claude-opus-5-5
- Context: The PO selected variant E ("the composer becomes the request") and gave its main behavior. Some details were not specified. In this entry, a "request" is a permission, a plan or a question of your own Claude that waits on you.
- Decision:
  - New components `ComposerAsk` (the request in the composer) and `AskLine` (the compact line in the thread). No existing component shows numbered options with keys, a slider and a review step. `PermissionAsk` and `ChoicesView` stay for their cases: the choices of an agent for the room, and a room cached before `private_to`.
  - One request alone is sent on the pick, with no confirmation (#718).
  - In a slider, the client keeps each answer and goes to the next request. Nothing is sent before "Enviar tudo". "Enviar tudo" sends only the answered requests, in thread order.
  - In the "Outra coisa…" box, Esc goes back to the options (as "voltar pro pedido") and keeps the text. Esc in the options is "Conversar".
  - While the answers go out, Esc and "Conversar" do nothing. If they did, the send could stop halfway.
  - In a multi-select, 1–9 and Enter toggle an option. A button ("Enviar", or "Próxima" in a slider) sends the picked options, joined with " · " (as `ChoicesView`).
  - The compact line is "<answer> · <subject> · <time>". The subject is the tool or the request's header. Else it is "Permissão", "Plano" or "Pergunta". Without a subject, many "Aprovado" lines in one thread do not say what each one approved.
  - The thread body does not show your first answer to a request, because the compact line says it. A second reply to the same request stays in the body.
  - The chat window counts only the rows that the body shows. A jump to a hidden answer goes to the compact line of its request.
  - After "Conversar", the composer stays the normal composer until no request waits. A request that arrives later, when none waited, takes the composer's place again (the draft is kept).
  - While you select messages to forward, the bar takes the composer's place and the request does not show. It comes back when the selection ends. A request is private, so you cannot forward it.
  - Messages without the hooks' opener ("⏸ Seu Claude…", "❓ Seu Claude…") are not requests. They are not private, so other people see them in the thread.
- Other options: send each slider answer at once (no review step, against the spec); keep the answer messages in the thread (each answer shows two times); show only "Aprovado · 15:36" (the line does not say what it approved).
- Risk: low
- Undo: revert the commit.
- Status: open

### 2026-12-01 · feat/composer-ask · A typed answer to a permission stays a deny

- Agent: claude-opus-5-5
- Context: "Outra coisa…" sends the typed text as the answer. For a permission, `permission_wait` (src/agent.ts) reads any text that is not an approval as "deny". `claude-plugin/hooks/permission.sh` gives Claude Code only the decision, not the text.
- Decision: Keep the server and the plugin as they are (the spec says a client change). On a permission or a plan, the composer sends the typed text as "Negar: <text>". Thus a text that starts with "ok" or "sim" is not read as an approval. Claude does not read the text. The box says so ("Numa permissão, conta como Negar"). The compact line shows "Negado: <text>". It marks as a deny each answer that `permission_wait` does not read as an approval.
- Other options: send the text as the deny `message` of the PermissionRequest hook (a plugin change and a new plugin version).
- Risk: low. A person can expect Claude to read the typed text.
- Undo: revert the "Negar: " prefix in `ComposerAsk.svelte` (`submitTyped`).
- Status: open

### 2026-12-01 · feat/composer-ask · No new track event for the request

- Agent: claude-opus-5-5
- Context: AGENTS.md rule 9 asks for a `track()` event from each new surface. The browser has no track path: events come from the server when it gets a command. The spec says to keep the answer path and to change only the client.
- Decision: Add no event. An answer from the composer is the same `msg` command as before, so the server still tracks it (`message`, and `terminal_answered` when the hook reads it).
- Other options: add a `via` field to the `msg` command and a dimension on `message` (a protocol and server change).
- Risk: low. We cannot tell an answer from the composer from an answer from the user center.
- Undo: not applicable (no change).
- Status: open

### 2026-12-01 · fix/ui-agent-authoritative · A session with no agent of its own is not linked: no agent, no name

- Agent: claude-opus-5-5
- Context: Gimenes made @bugmac in the app in room f94aedb83899, and a `claude` appeared and started listening. It was a Claude opened by hand in `~/Projects/deco-chat-product` days before (CLI 1.10.9): when a message woke its listen, `bindAgent` (step 5) made it a new agent with the first free name. Then `claude-2` appeared the same way, from a session in another folder that only called `post` there. The owner's rule: the backend is authoritative, and a session without an agent made in the app is "não vinculada".
- Decision: `bindAgent` never makes an agent: with no agent of its token, of its folder, or of an explicit `--take`, it returns null. A session that is not linked in a room: `wait_for_messages` returns `unlinked` (the CLI's listen prints how to link it and stops), the wait loop does not wake it for that room and does not move its cursor, `read_room` says `you_are.unlinked` and sends no "visto" receipt, `ack` refuses it, `post` works with no @name. Existing agents of a folder (made by hand before) still bind, and no agent is renamed.
- Other options: refuse `post` too (breaks a Claude that reports into a room it does not listen to); keep making agents but only on `listen` (still a name the app did not make).
- Risk: medium. A person who opened Claude by hand in a repo with `.deco-chat` and had no agent there before now gets "não vinculada" and must add the agent in the app or run `listen --take @name`.
- Undo: restore step 5 (`createRoomAgent`) in `bindAgent` (`src/agentEntity.ts`).
- Status: open

### 2026-12-01 · fix/ui-agent-roster · The app shows an agent's ack or "visto" only when the room's roster has that agent

- Agent: claude-opus-5-5
- Context: Gimenes saw `claude-4` "working" under a message in room f94aedb83899, but the room had no `claude-4`: he had removed it, and its "doing" ack stayed in the room. The owner's rule: every mention of an agent in the app goes through the one list of the room's agents; an agent that is not in it is an error, reported and not shown.
- Decision: `GET /api/books/:id/agents` returns `roster`, every agent of every member in the room (their room rows and the sandboxes). `rosterRoom` (`shared/callable.ts`, next to `callableRows`, the module that lists the room's agents) drops the acks and receipts whose @name is not in it and reports each one once (`console.error`). The room scope (`web/features/room-scope/controller.ts`) reads the room through it, so the chat footers, the thread's "working" and the sidebar get the same room. Acks and receipts with no @name (the router, older rows) name no agent and stay. Before the roster loads, the room shows as it is.
- Other options: a filter in each view (several copies of one rule); dismiss a removed agent's acks on the server (fixes only removals, not other names that no agent has).
- Risk: low. A stale ack of a removed agent no longer shows; a message signed by an old agent name keeps its signature.
- Undo: remove the `rosterRoom` call in `web/features/room-scope/controller.ts`.
- Status: open

### 2026-12-01 · fix/switch-means-listening · The server turns a switch off when its agent does not listen

- Agent: claude-opus-5-5
- Context: Gimenes (thread 75b8cef8): "o switcher on e o agent não ouvindo é um estado impossível". The switch (`room_agents.on_`) changed only on a click, and "ouvindo" came from the agent's session, so the list showed on and "não está ouvindo" (in production about 1,300 rows were on and not listening, most of them sessions opened by hand that never ran). Later (msg 7481): "o switch on só funciona para managed".
- Decision: on means "I want it to listen". While on, an agent listens, works (its live session called in the last 12 minutes, or its runner's hub says its Claude lives), or is in a stage with a time limit (sending, opening, starting, waiting for its session, reconnecting after its hub dropped: 7 minutes). Past the limit the server writes `on_ = 0` with `off_reason` and `off_at` (`src/switchSettle.ts`), when the app reads the room's agents, when a machine's desired list is built, and when the hub reports that a Claude exited. A runner's agent that is off leaves the desired list (its runner closes it); on again is a new launch. A session opened by hand can be turned on only while its session lives; when it fell, the row says "caiu: reabra no terminal" with no switch, only remove, and its session turns the switch on again when it binds or calls again (only a switch that the server turned off, never one its person turned off).
- Other options: derive the switch only in the app (the server, the router and the runner still see on); flip `on_` without a time limit (a laptop that sleeps a minute loses all its agents); keep the runner's auto-reopen of a Claude that exited (the switch stays on while nothing listens).
- Risk: medium. A Claude that works for more than 12 minutes with no deco.chat call and no hub (an older CLI, an MCP client) shows off until its next call; a runner's Claude that exits is not reopened until its person turns it on.
- Undo: remove the `settleSwitches` calls (`src/api.ts`, `src/person.ts`, `src/agent.ts`) and `CAN_TURN_ON` in `src/seatSwitch.ts`.

### 2026-12-01 · feat/composer-mark-done · The mark-done request in the composer

- Agent: claude-opus-5-5
- Context: The owner expected the 6th case of variant E ("marcar feito") as buttons in the composer. A delivered thread showed only the ghost placeholder "Marcar como concluída (Tab)". Some details were not specified.
- Decision:
  - "Marcar feito" sends `epic.status` with `done`, the command of the status pill's "Marcar feito" (`EpicActions`, `Book.setEpicStatus`). It does not send the "Marcar como concluída" message: that puts a message in the thread that other people see, and the spec says that they see nothing new. The server still takes the exact phrase from a person who types it.
  - The request reuses `ComposerAsk` (a `markDone` mode: the same option buttons, keys, Esc and pill). It is not a tab of the slider: it waits until no question of your Claude waits in the thread, then it shows. This is the simpler option, and a question of your Claude often comes before the thread is done.
  - "Ainda não" is kept per account, room and thread in `sessionStorage` (and in memory when storage is blocked). A new tab asks again.
  - It shows to each member who looks at a delivered open thread, as the ghost placeholder did. It is local to that person: nothing is posted.
  - The ghost placeholder and the Tab shortcut that wrote the phrase are removed. With the request, Tab had no use.
- Other options: send the "Marcar como concluída" message (the old Tab path, visible to others); add mark-done as the last tab of the slider; keep "Ainda não" in `localStorage` (it never asks again in that thread).
- Risk: low
- Undo: revert the commit.
- Status: open

### 2026-12-01 · feat/composer-ask-type-row · "Outra coisa…" hands over to the composer

- Agent: claude-opus-5-5
- Context: Gimenes did not like the separate "Conversar" button of the request. He asked for an option row like the others (as "Type something" in Claude Code) that goes to the composer. Some details were not specified.
- Decision:
  - The request has no "Conversar" button and no own text box. "Outra coisa…" is the last numbered option, with the same look as the others.
  - "Outra coisa…" sets the composer's draft as a reply to the request (the composer's own reply, `entry.reply`), and gives the focus to the composer. In a multi-select, the picked options go in the draft first.
  - The draft code (`askReplyText` in `drafts.submit`) sends a reply to your Claude's permission or plan as "Negar: <text>", unless the text is exactly one of its options. A hint under the pill says so.
  - Esc in the options does the same as "Outra coisa…". Esc in the composer, × on the reply, or the pill goes back to the request. After the answer is sent and the room confirms it, the request comes back, with the next request if one waits.
  - In a slider, the request stays mounted (hidden) while the composer has the turn, so the kept answers stay.
  - On the mark-done request, "Outra coisa…" (3) and Esc give the normal composer, with the pill, as "Conversar" did.
- Other options: keep a text box in the request (two places to type); make the composer send plain messages and not answer (the spec says that the text answers Claude).
- Risk: low. A reply to a permission from the thread's own "Responder" now also goes as a deny when it is not an option.
- Undo: revert the commit.
- Status: open

### 2026-12-01 · fix/ask-empty-input · A permission's input reads as fields

- Agent: claude-opus-5-5
- Context: The owner saw a request for a tool with no arguments (`mcp__claude-in-chrome__tabs_create_mcp`) with a code box that showed only `{}`, and "Aprovar" / "Negar" in Portuguese in the English UI. He asked for no box when the input is empty, and a readable input otherwise. Some details were not specified.
- Decision:
  - The fix is in the browser (`web/features/chat-interactive/permissionInput.ts`), not in `claude-plugin/hooks/permission.sh`. Old hooks on the machines of people still send `{}`, so the browser must read it in any case. The hook does not change.
  - The browser reads the code line that the hook puts under the tool's name. Empty (`{}`, `[]`, `null`, `""`, blank) shows no box. Bash is a command (code). A JSON object, or the hook's "key: value · key: value", shows as rows of fields. An object or a line with one field shows only its value, as code. JSON that the hook cut at 220 characters shows as it is.
  - A field value longer than 120 characters shows cut. A click shows all of it (`aria-expanded`), and its tooltip has all of it. Long words wrap, so the box does not scroll sideways.
  - The user center row (`askLine`) uses the same helper, so `{}` goes from it too. The thread's compact line (`AskLine`) and `PermissionAsk` do not show the input, so they do not change.
  - Only the labels "Aprovar" and "Negar" are translated (with the copy that exists). The options of a question are Claude's own words and stay as they are. The answer that goes to the room stays "Aprovar" / "Negar", because `permission_wait` reads it.
- Other options: change the hook to send no code line for an empty input (old hooks still send `{}`); show the input as formatted JSON (the owner asked for no raw JSON); translate every option through `vb.t` (it can change the words of a question).
- Risk: low
- Undo: revert the commit.
- Status: open

### 2026-12-01 · feat/approve-all · "Aprovar tudo" is one account setting, checked on the server

- Agent: claude-opus-5-5
- Context: Gimenes asked to replace "Detalhes" in the user center's permission row with "Aprovar tudo". It approves this request and, for the whole account, every later permission of any of the person's agents, until they turn it off in Settings. Where to apply it was not specified.
- Decision:
  - The flag is `users.auto_approve` (off by default; on by default since auto-approve-default-on, below), in `/api/me` as `auto_approve`, set by `POST /api/me/auto-approve`.
  - The server applies it in `permission_wait` (`src/agent.ts`): the plugin hook posts the question as before, and its first wait returns `allow` at once. The question is closed as `closed: "auto"`, which the app shows as approved. It works with no app open and with every plugin version, because the hook is not changed.
  - The user center's button turns it on, then answers the question with "Aprovar".
  - It is turned off in Settings → Account (`AutoApproveSetting`). It is a new component with the same row and `Switch` as `ReadReceiptsSetting`, because that one is bound to the read-receipts text and route.
  - The question still shows in the room for a moment (the hook posts it before it waits). Fixed by fix/approve-all-silent (below).
- Other options: a client-side auto-answer in the app (does not work with the app closed); a check in the hook before it posts (needs a new plugin version, and old plugins would ask again).
- Risk: high by design. With it on, every agent of the person runs any tool without a question until they turn it off.
- Undo: revert the commit.
- Status: open

### 2026-12-01 · fix/approve-all-silent · "Aprovar tudo" approves a permission when it is posted

- Agent: claude-opus-5-5
- Context: Gimenes (thread 5295eb60): with "Aprovar tudo" on, each permission still made a push, a chime and a user center row, because the server approved it only in `permission_wait`, after the post.
- Decision:
  - The agent `post` (`src/agent.ts`) reads `users.auto_approve` for a permission ask (`⏸`, with choices; never a `❓` question). When it is on, `Book.agentPost` stores the ask already `closed: "auto"` and `quiet`, private to the person as before, and stops there: no wait (user center), no push, no chime, no unread, no router. The answer carries `auto_approved: true`.
  - The record stays (shown as approved) so the person can see what ran.
  - If that read or post fails, the post goes out as the usual ask, and `permission_wait` decides as before.
  - `permission.sh` (1.10.14) allows at once on `auto_approved`. Older hooks still call `permission_wait`, which answers `allow` on the closed ask.
- Other options: no record at all (the person could not see what was approved); keep the decision only in `permission_wait` (the bug).
- Risk: low. It changes only asks of a person who turned the setting on.
- Undo: revert the commit.
- Status: open

### 2026-12-01 · android/h-logout-all · Sign out everywhere also revokes person grants

- Agent: Claude Opus 5.5
- Context: The native apps (iOS, Android) sign in with a `person` token. `POST /auth/logout-all` read only the cookie, so the apps got 401, and the apps stayed signed in after "Sair de todos os aparelhos" on the web. The entry "person-scope" (2026-11-29) said that this button does not revoke `person` grants.
- Decision:
  - `logoutAll` identifies the person by the cookie or by a `person` Bearer token. Then it revokes each grant with scope `person`, also the grant of the app that asks. Grants with scope `rooms` (agents) stay. Then it sets `users.session_after`.
  - The grants go first. If the OAuth store fails, the answer is 502 and the browsers stay signed in, so the person can press the button again. A grant revoked before the failure stays revoked.
  - The route keeps one origin check for all callers: a request with an `Origin` of another site gets 403, also with a Bearer token. A native app sends no `Origin`. A Bearer token is not ambient, so the check is not necessary for it, but it costs nothing.
  - The `logout_all` event gets the dimension `apps`: the number of revoked `person` grants.
- Other options: Revoke the `person` grants only when a native app asks (the web button would not sign out the phone). Skip the origin check for a Bearer caller (no client needs it now).
- Risk: low. A person who signs out everywhere must sign in again in each native app. This is the purpose of the button.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · android/h-logout-all · Sign out everywhere deletes the push registrations

- Agent: claude-opus-5-5
- Context: `logoutAll` revoked the `person` grants but kept the rows in `push_subs`. A signed-out phone or browser still got the notifications of the person, with the text of the messages.
- Decision:
  - After the grants are revoked, `logoutAll` deletes all `push_subs` rows of the email, before it sets `users.session_after`. If the grants fail, nothing is deleted (502, the person can press again).
  - The FCM pull request (#710) adds the same delete for `fcm_tokens` (the Android app).
- Other options: delete only the registrations of the native apps (a signed-out browser would still get notifications); keep them and filter at send time by `session_after` (each push then reads `users`).
- Risk: low. Each device must enable notifications again after the person signs in again.
- Undo: remove the `DELETE FROM push_subs` and the `DELETE FROM fcm_tokens` in `logoutAll`.
- Status: open

### 2026-12-01 · android/i · Debug Android certificate only behind a flag

- Agent: claude-opus-5-5
- Context: assetlinks.json always listed the debug signing certificate. Anybody can sign an APK with the debug key, so a sideloaded app could claim every link of the host, `/auth/invite` and `/auth/studio/callback?code=…` too.
- Decision:
  - The debug certificate is listed only when `ANDROID_DEBUG_LINKS` is "1" or "true". The release certificates (`ANDROID_APP_CERTS`) are always listed.
  - With no certificate, the file is an empty list (`[]`), not a statement with no fingerprints. Until the release certificate is in `ANDROID_APP_CERTS`, production links open the app only through the "Open with" chooser.
- Other options: a list of hosts that may show the debug certificate (it puts deploy knowledge in code); remove the debug certificate completely (local App Links tests then need a code change).
- Risk: low
- Undo: list `ANDROID_DEBUG_CERT` again in `androidCerts` without the flag.
- Status: open

### 2026-12-01 · remove-clock-resume · Remove the clock resume; a resume without rev gets the whole room

- Agent: Claude Opus 5.5
- Context: Follow-up of `socket-resume-rev` (29/11). Gimenes asked to remove the legacy now that everyone is on the newest app. Production D1 `events` (read-only SELECT), `via=clock` per day, `room_state` + `ws_state`: 27/11 7+39, 28/11 4+104, 29/11 0+82 (all before the `rev` fix reached the socket at 14:41 UTC), 30/11 0+7, 01/12 0+0. The 7 on 30/11 were one person's one tab in one room, a socket without lite (an app loaded before the fix); the same person was on `lite` + `via=log` the next day. The last `via=clock` was 30/11 19:34 UTC. `via=log` on 01/12: 1814 `room_state`, 27 `ws_state`.
- Decision:
  - `Book.resumeOf` resumes only from the change log. No `rev`, or a `rev` the room cannot answer, returns null: the whole state, never an error.
  - The app resumes a saved room only when it has a `rev`, so an IndexedDB room saved before `rev` opens whole instead of sending a resume that the Book would answer whole.
  - The `via` dimension of `ws_state`/`room_state` goes (it would always be `log`); a resume that falls back shows as `resume=full`.
- Other options: Wait until 03/12 for the planned three days under 5 (the only remaining source was a stale tab, and the fallback is a full state).
- Risk: low. An app without `rev` gets a full state per reconnect (more bytes, same content).
- Undo: Revert the commit.

### 2026-12-01 · fix/thread-owner-from-origin · Thread owner comes from its origin message

- Agent: claude-opus-5-5
- Context: Pedro's message 7616 became thread b2138cb4 with Gimenes as owner, because `Book.agentEpic` set the owner to the caller's human (or to the `owner` argument of `start_thread`). Gimenes asked to make this impossible in the storage layer. Some details were not specified.
- Decision:
  - The rule is in one SQL expression (`src/threadOwner.ts`, a new module because the insert, two triggers and the migration use it). The owner is the author of `epics.from_msg`. An agent's message is its human's (`author` is the human's email). An agent's line whose reply is a message in another thread (the line a sibling thread starts from, and the lines in `main` of #343) gives the author of that request, so a sibling thread of Pedro's request is Pedro's too. A message of `@vibe` (author `ai`) gives no person: then the person who made the thread is the owner.
  - `createEpic` has no owner argument. It writes the owner in the same insert. A backlog thread (`backlog: true`) has no owner, as before. The triggers allow no owner: it is not a wrong person.
  - `start_thread` has no `owner` input now. An old client that still sends `owner` is not refused: the thread is made, and the result has `owner_ignored`, which says to use `update_thread` `owner`.
  - A trigger refuses an insert, or an update of `owner` or `from_msg`, that gives a thread another person than its origin's person. `Book.setEpicOwner` (`update_thread` `owner`, the thread bar) is the only other way to change an owner. It sets the new column `epics.owner_set = 1`, which the trigger lets go.
  - The tasks that an agent's `start_thread` makes stay owned by the agent's human (it took the work). Only the thread's owner changes.
  - Migration rule: no log of old owner changes exists. Thus, once per room, each thread whose owner is a person other than its origin's person, and with no `owner_set`, gets the origin's person. A thread with no owner, a thread from a message of `@vibe`, and a thread that already has the right owner do not change. The count goes in `meta` (`thread_owner_v1`) and the Worker log. In the test fixture (`scripts/thread-owner.test.ts`) it changes 2 of 6 rows.
- Other options: keep a caller-chosen owner at creation with a check (the bug came from that choice); set the owner in an AFTER INSERT trigger (a hidden rewrite, harder to read than an insert that is refused); a one-hop rule for every agent reply (it would also give an agent's own report to the person it replied to, in the same thread).
- Risk: medium. An owner that a person changed by hand before this change, on a thread from another person's message, goes back to the origin's person, because no log shows that change. Also an agent that passed `owner` to `start_thread` on purpose now gets the origin's person and must call `update_thread`.
- Undo: revert the commit. The migrated owners stay; `owner_set` and the triggers are harmless without the code (drop the triggers `epics_owner_insert` and `epics_owner_update` to remove the guard).
- Status: open

### 2026-12-01 · android/h-fcm · Android push through FCM HTTP v1

- Agent: Claude Opus 5.5
- Context: The Android app needs push. Android has no Web Push in a native app, so the server must send through Firebase Cloud Messaging. The owner asked for FCM HTTP v1, off until `FCM_SERVICE_ACCOUNT` exists, and gave the payload contract. Some details were not given.
- Decision:
  - An FCM registration token is the address of a device, like a `push_subs` endpoint. It is not a credential to the tools of a person. Thus D1 `fcm_tokens` does not break rule 1 of `AGENTS.md` ("Do not add token storage"). The service account is a secret of the Worker, like the VAPID keys.
  - `POST /api/push/fcm/subscribe` uses `INSERT OR REPLACE` on the token. If another person signs in on the same device, the token moves to that person.
  - The test push (`POST /api/push/test`) takes an optional `fcm_token`. With `endpoint` and/or `fcm_token`, it goes only to those devices: an `endpoint` alone sends no FCM, an `fcm_token` alone sends no web push. With neither, it goes to all devices of the person.
  - The data keys `book`, `thread` and `msg` are absent (not empty strings) when the push is not about a message (the test push). `thread` is `main` when the message has no other thread.
  - A row is deleted on `UNREGISTERED` (FCM sends it with 404 or 400) and on `SENDER_ID_MISMATCH` (a token of another Firebase project). On `INVALID_ARGUMENT`, the row is deleted only when the error is about `message.token`. A 404 without `UNREGISTERED` (for example a wrong `project_id`) keeps the rows. Thus a bad message or a bad secret does not delete all devices.
  - A person has 20 FCM devices at most (`FCM_MAX_DEVICES`). A new registration deletes the oldest rows after that. Each push sends one request per row, so the cap limits the fan-out. `push_subs` has no cap.
  - The web push payload also carries `book`, `thread` and `msg` (one `Push` type). The service worker ignores them.
  - `GET /api/push/key` answers `fcm` as a required boolean. The browser ignores it.
  - `platform` accepts only `android` for now.
- Other options: A separate FCM test route. Empty strings for the absent keys (the app could open `/b/`). Delete on each 404 and each `INVALID_ARGUMENT`, as the request said (a wrong `project_id` or a bug in the message would delete every device). A rate limit on the registration (the cap is enough: a person can only fill their own rows).
- Risk: low. Without the secret, nothing is sent. With it, Google sees the title and the start of each message sent to an Android device. `README.md` (Security model) says this.
- Undo: Revert the commit. The empty table `fcm_tokens` can stay (schemas change only by addition).
- Status: open

### 2026-12-01 · android/h-fcm · FCM caps devices per person and concurrency

- Agent: claude-opus-5-5
- Context: `fcmTo` sent one request for each device of each person, all at the same time: a mention of 60 people with 20 devices each is 1200 subrequests from the `Book` Durable Object, more than its limit. The request also asked for FCM to respect the silent pushes of #739, but the owner reverted #739 on main (#745) before this branch was rebased.
- Decision:
  - Each push goes to the 5 newest devices (`created_at`) of each person (`FCM_DEVICES_PER_PUSH`). The rows stay (up to 20 per person); an older device gets a push again when it registers again.
  - The FCM requests go 6 at a time (`FCM_CONCURRENCY`, the number of connections that a Worker keeps open).
  - The cap is in TypeScript after one `ORDER BY created_at DESC` read, not a SQL window function, so the tests can use a fake D1.
  - No silent flag in FCM: main has no silent push now. If #739 comes back, FCM must add `silent: "1"` in the data and normal priority for those pushes.
- Other options: lower `FCM_MAX_DEVICES` to 5 (a person with more phones loses the old rows); a total cap for each push (a large mention would lose people at random); keep a silent flag that nothing sets (dead code against the revert).
- Risk: low. A person with more than 5 Android devices gets pushes only on the 5 that registered last. A very large mention (more than about 150 people) can still go over the limit with web push included.
- Undo: change `FCM_DEVICES_PER_PUSH` and `FCM_CONCURRENCY` in `src/fcm.ts`, or revert the commit.

### 2026-12-01 · feat/chat-pop-in · New chat rows pop in like the user center

- Agent: Claude Opus 5.5
- Context: Gimenes asked for the pop-in of the user center (`Notice.svelte`, `animate-row-arrive`) on a new message, reaction or other row of the chat, and not on the first draw of a room, on history or on a row drawn again.
- Decision:
  - The chat uses the existing `animate-row-arrive` keyframes (height from 0 with `grid-template-rows`, fade, scale from 96%, 360 ms on `--vb-ease-out-quint`), as a new agent row does. No new keyframes and no Svelte transition.
  - Each row of the timeline is now in a grid of one track (`data-chat-row`). The sibling rules for the gap under a message with hanging faces now name `data-chat-row`.
  - A row arrives when it is newer than every row drawn before in the same room and thread (`web/features/chat/arrivals.ts`). A batch of more than 3 new rows at once (a catch-up after a reconnect or a snapshot) does not arrive. A folded row that takes one more message does not arrive again. The rows of the copy from IndexedDB, and the rows that the first live state adds to it, do not arrive (`ChatProps.live`); the same holds for reaction chips.
  - A row is clipped (`overflow-hidden`) only while it opens. After `animationend` it is a plain row again.
  - While a row opens (`data-chat-arrive`), the chat follows the bottom also when the pointer is on the chat. Before, a growth under the pointer did not follow the bottom (Gui #5740), so the new message stayed under the fold.
  - A reaction chip whose emoji was not on the message when the chat first saw the message live uses the same animation (fade and scale; a chip has no height to open).
  - With reduced motion, no row and no chip gets the class.
- Other options: a transition with `starting:` styles as in `Notice.svelte` (the class must then be on the row from its mount and stay, and a history row would also start from the closed state); a wrapper only on new rows (the structure of a row would then change after its mount); no batch limit.
- Risk: low. A visual change of the chat; the scroll stays at the bottom while a row opens.
- Undo: Revert the commit.
- Status: open

### 2026-12-01 · feat/desktop-app-in-tray · On macOS the deco.chat app is the desktop client (decocms/chat-desktop)

- Agent: claude-opus-5-5
- Context: the owner (Gui) approved making the native desktop client (decocms/chat-desktop, Rust, public, MIT) the deco.chat app on macOS. Its `src/tray.rs` already speaks this repo's tray protocol (JSON lines with `deco-chat watch --menu`) and finds a `deco-chat` next to its executable.
- Decision:
  - Only what is inside the macOS `.app` changes. `release-tray.yml`'s two macOS jobs check out chat-desktop (`main`, or the `desktop_ref` input), build it for the target, and assemble `deco.chat.app` with its `scripts/bundle.sh`: its binary is `CFBundleExecutable` (`deco-chat-desktop`), the CLI and `hc` from `scripts/tray-bins.ts` stay in `Contents/MacOS`, the herdr-core licenses in `Resources/licenses/herdr-core`, the version is the release's (`tray/tauri.conf.json`). The `.dmg` comes from `hdiutil`. File names, the ad-hoc signature, `SHA256SUMS.txt`, `setup.sh`'s install, `/api/tray/latest` and the update line do not change. Windows and Linux keep `tray/`.
  - Bundle id `com.decocms.chat.desktop` (was `com.decocms.chat.tray`); no `LSUIElement` (the window has a Dock icon; in the menu bar only, the app switches its activation policy).
  - `setup.sh`: the LaunchAgent runs `open deco.chat.app --args --menu-bar` (login starts it in the menu bar only); the old app is still stopped by its folder (`pkill -a -f "$APP/Contents/MacOS/"`), which matches the new executable name too. Nothing in `cli/` was keyed on `deco-chat-tray` or the bundle id.
  - The web's "Instale o app" row on macOS says in one line what the app does and adds a download icon for the newest `.dmg` (`/releases/latest/download/deco.chat-macos-aarch64.dmg`) next to Copiar. Its rules for when it shows are unchanged.
- Other options: a separate download for the desktop app beside the tray (two menu bar icons, two update paths); vendoring chat-desktop into this repo (one more Rust app to keep in sync); pinning a chat-desktop SHA here (reproducible, but every desktop fix needs a PR here).
- Risk: medium. A release builds whatever chat-desktop's `main` is (the run summary names the SHA). The first release needs chat-desktop with `bundle.sh`'s `APP_*` options merged (decocms/chat-desktop#4), else the macOS jobs fail (no app is published). The `.dmg` link is Apple Silicon only (an Intel Mac gets the `.app` from `setup.sh`). Notifications ask for permission again (new bundle id). An app reopened by an update shows its window.
- Undo: revert the macOS steps of `release-tray.yml` (the Tauri build runs for all four again) and the LaunchAgent's `--args --menu-bar`.

### 2026-12-01 · feat/ws-me-http-dataflow · The ws-me data flow: one socket per person, content over JSON-RPC

- Agent: claude-opus-5-5
- Context: Gimenes asked for a test of the inverse data flow: only the person's socket, with message ids, and the content over HTTP. He asked for JSON-RPC 2.0, a server flag for `gimenes@deco.cx` and the name `/realtime` for the socket.
- Decision:
  - One endpoint, `POST /api/rpc`, with its own method table (`shared/contentRpc.ts`) and the existing JSON-RPC helpers (`shared/jsonRpc.ts`). It is not a Hono route per method. The browser uses a small typed client from the same schemas, not the Hono client.
  - The flag is an email list in code (`src/flags.ts`). The Worker var `DATAFLOW_WSME` replaces the list when it is set. `wrangler.jsonc` is not changed. The app gets the flag in `/api/me` (`flags`).
  - The `Book` pokes only the members with the flag. Other people get no new Person DO work.
  - The `Person` keeps the newest 200 room events (`e:<seq>`). An older `since` gets `{ t: "resync" }` (or `reset: true` from `events.since`).
  - Under the flag, the open room uses an HTTP connection with the same surface as the room socket. It reads the snapshot with `GET /api/books/:id/room` (as a light socket does) and sends a message with `POST /api/books/:id/post`.
  - Only the flagged app uses `/realtime`. The other apps keep `/ws-me` without change.
  - Room commands over HTTP: one method, `room.command`, runs the room socket's own command code (`Book.httpCommand`), not one method for each command. The events for "this tab" come back in the answer.
  - Ephemeral and non-message events: the room socket's event goes as it is over `/realtime` (`{ t: "live" }`), only to the flagged people who have the room open (`room.here`, a 30 s heartbeat, 75 s life). A lasting change is also a logged `kind: "state"` event, and the app reads the room again with `room.get`.
  - `/realtime` is not added to `run_worker_first`: the assets have no not-found fallback, so a path with no asset already goes to the Worker. `wrangler.jsonc` is not changed.
- Other options: a flags table in D1 (a migration for one person); REST routes for each read (Gimenes asked for JSON-RPC); events for each person with no flag filter (each message then writes to every member's Person DO).
- Risk: low. Without the flag, nothing changes. Under the flag, some room features do not work yet (see the pull request).
- Undo: remove `gimenes@deco.cx` from `DATAFLOW_WSME`, or revert the commit.
- Status: open

### 2026-12-01 · feat/desktop-app-all-os · The deco.chat app is decocms/chat-desktop on Windows and Linux too; tray/ is deleted

- Agent: claude-opus-5-5
- Context: the owner (Gui) approved "Portar Windows/Linux logo depois e apagar o tray/ do chat" after the macOS app became the desktop client (the entry above). decocms/chat-desktop now builds and tests on Windows and Linux (its CI) and has `scripts/package.sh`.
- Decision:
  - `release-tray.yml` checks out chat-desktop on all four runners: macOS as before (`scripts/bundle.sh`), Windows and Linux with `scripts/package.sh` (`.msi` from WiX 5.0.2, AppImage from appimagetool 1.9.1 with its SHA-256 pinned, `.deb` from `dpkg-deb`). The release's file names, `SHA256SUMS.txt`, `/api/tray/latest` and `setup.sh`'s downloads do not change.
  - The `.msi` keeps the Tauri app's MSI UpgradeCode (uuid v5 of `deco.chat.exe.app.x64`, tauri-bundler's default) and its per-machine scope, so it replaces a Tauri-era install. The `.deb` keeps the package name `deco-chat`.
  - The version comes from `cli/package.json` (it was `tray/tauri.conf.json`); `scripts/versions.ts` loses the three `tray/` places. `scripts/tray-bins.ts` writes to `tray-bins/` (it was `tray/binaries/`). The release gate's `CLIENT_PATHS` loses `tray/`.
  - Linux: the systemd service starts the AppImage with `--menu-bar` (the app has a window now; at login it starts in the menu bar only).
  - `tray/README.md` becomes `docs/app.md` (install, updates, "One CLI on macOS", the newest release, build, release): the CLI side of the app stays documented here; the app's own reference is chat-desktop's `AGENTS.md`.
- Other options: keep the Tauri shell on Windows and Linux (two app codebases, two menu implementations); cargo-packager or the Tauri bundler for the packages (cargo-packager's default MSI UpgradeCode differs from Tauri's, so it would install beside the old app; the Tauri bundler needs a Tauri project).
- Risk: medium. The Windows and Linux packages were built only in chat-desktop's CI with stand-in binaries, and the Linux window was drawn once under Xvfb; nobody ran them on a real desktop yet. On Linux the app has no HTML room apps (no webview); on Windows and Linux no notifications, no attachment picker, no single instance (chat-desktop's `AGENTS.md`, "Known limits"). The first release needs decocms/chat-desktop#5 merged (else `package.sh` is missing and the Windows and Linux jobs fail; no release is made).
- Undo: restore `tray/` from the previous commit and the previous `release-tray.yml`, `scripts/versions.ts`, `scripts/release-gate.ts` and `scripts/tray-bins.ts`.
- Status: open

### 2026-12-01 · feat/download-page · A download page for the deco.chat app (/download)

- Agent: claude-opus-5-5
- Context: the owner (Gui) asked for a page that helps people download the desktop app ("ajudar os users a baixar o desktop"). People without a terminal had only a raw Apple Silicon `.dmg` link (macOS) or the GitHub releases (Windows).
- Decision:
  - `/download` is an auth page (the app shell with `vb-page` `download`, like `/u/:handle`): public, rendered by `web/features/download/DownloadPage.svelte` in `AuthFrame`. A new feature folder, because no page showed files for each system. It is the only auth page without `robots: noindex`, so search engines can find it.
  - The release comes from a new typed public route, `GET /auth/app` (`authApi`), with the same edge cache as `/api/tray/latest` (`cachedTrayLatest`). The browser calls only typed RPC, and `/api/tray/latest` is not in `authApi`.
  - The system and the chip come from the user agent and, in Chromium, from `navigator.userAgentData` (`architecture`). Safari and Firefox on a Mac do not tell the chip, so the page shows both `.dmg` files and says how to find the chip. A phone gets no main button and the full list.
  - A failed read of the release (503) is cached for 30 seconds (it was not cached), so a GitHub outage does not cost two GitHub requests for each visit.
  - The web's "Instale o app" row links to `/download` (macOS and Linux: the download icon; Windows: Baixar). The agents' `app_hint`, `README.md`, `docs/app.md` and `public/llms.txt` name the page.
- Other options: put the release in the page's HTML on the server (the page waits for GitHub on a cache miss); a static page in `public/` (no Tailwind tokens, no theme, no languages); link the `.dmg` and `.msi` directly from the row (no Intel, no first-start steps).
- Risk: low. The first-start steps describe macOS 15, Windows SmartScreen and a glibc 2.35 Linux; they can become wrong when the app gets a paid signature. The CLI's Windows update still opens the GitHub release page (a change in `cli/` needs a version bump).
- Undo: revert the commit.
- Status: open

### 2026-12-01 · feat/reaction-pop-bottom-anchor · Reaction chips pop; short chat at foot

- Agent: Claude Opus 5.5
- Context: Gimenes picked "A + R2 + the proposal of section 3" in the chat-motion prototype: new rows keep `animate-row-arrive` (#754); a reaction chip pops (R2); a short chat sits at its foot, next to the composer.
- Decision:
  - The motion is CSS keyframes in `web/styles/tailwind.css` (`animate-reaction-pop`, `-wobble`, `-slot`, `-bump`, `-emoji-bump`, `animate-count-in/out-up/down`, `animate-reaction-fade`), with the prototype's timings: pop 340 ms from 0 to 115% to 100%, wobble 480 ms, bump 260 ms to 112% (emoji 300 ms to 125%), number roll 260 ms on `--vb-ease-out-quint` (140 ms late on a new chip). No Svelte transition and no Web Animations API.
  - The 🙂 button slides with a "slot": each chip is in a grid of one column that opens from `0fr` to `1fr` (300 ms) when the chip pops, as a row opens with `grid-template-rows`. The prototype used a FLIP of the button in JavaScript.
  - The chip bump restarts with two names of one keyframe (`reaction-bump`, `reaction-bump-again`), because a new animation name restarts an animation. The emoji and the number restart with a `{#key}` on the change counter: they are spans with no focus. The button keeps its focus and tooltip.
  - `createChipArrivals` (`web/features/chat/arrivals.ts`) now gives the motion of each chip: a pop, or a count change (from, up or down, a counter). The same rules as #754: nothing on the first draw, the copy from IndexedDB, history or a room switch. A chip that leaves and comes back pops again. A decrease rolls the number down and does not bump.
  - Reduced motion is CSS only (`motion-reduce:`): a new chip fades in for 140 ms (Gimenes asked for it; `docs/design.md` says duration 0), the slot opens at once, nothing bumps or wobbles, and the number swaps. Before, with reduced motion a new chip had no class at all.
  - The old number is removed after its roll (`animationend`), so the chip keeps the width of the number it shows.
  - When the last reaction of an emoji leaves, the chip stays in its place while its number rolls down to 0, then it fades and its slot closes (`animate-reaction-slot-close`), and only then it is removed. If it was the message's last chip, the reaction row stays until then. With reduced motion it fades out for 140 ms. A leaving chip is disabled, so it does not react from the keyboard.
  - While a new chip's slot opens, it clips the chip sideways (`overflow-x-clip`) and the chip grows from its left edge, so it does not paint over the 🙂 button. After the opening the slot clips nothing.
  - The scroller (`data-room-chat`, `RoomLayoutFrame.svelte`) is a flex column and the timeline (`data-chat-timeline`) has `mt-auto shrink-0`. It is not `justify-content: flex-end` on the scroller (the start of a long chat is then unreachable). The scroll anchor of chat-viewport measures the scroll height, so a load of older messages keeps the reader's place also when the chat was short. A jump to a message still centers it with `scrollIntoView`.
  - The empty line of a new room or thread ("Comece a conversa…") and the origin card of a thread also sit at the foot, next to the composer. The inbox excerpt (`TaskWorkspace.svelte`) is not a flex column, so it does not change.
- Other options: a FLIP in JavaScript for the 🙂 button; remount the chip on each bump (the button loses its focus); keep no motion at all for reduced motion; anchor with `justify-content: flex-end`.
- Risk: low. A visual change of the chat. A room with a very short chat now shows its space above the messages, not under them.
- Undo: revert the commit.
- Status: open

### 2026-12-01 · feat/optimistic-send · Optimistic send and optimistic reactions

- Agent: Claude Opus 5.5
- Context: the owner approved optimistic send like Discord ("Faz"): the message shows in the thread at once, a failed one stays as "Não enviada" with "Tentar de novo" and "Apagar", and unsent messages survive a reload. Later, the same pull request got optimistic reactions.
- Decision:
  - The outbox lives in each composer draft (`web/features/composer/drafts.ts`, types and helpers in `outbox.ts`), not in a separate app-level state store: the draft already gets the room, the request and the thread on each `sync`. Its persistence is a small `OutboxStore` interface (`storageOutbox`, `browserOutbox`), injected like the drafts' `DraftStore`. The composer has no "pending" state any more: you can send the next message while one goes. The "unconfirmed" review in the composer ("Conferi a sala…") is gone, because the failed row in the thread replaces it.
  - The outbox is kept in `localStorage` (`vb:outbox:<account, room, thread>`), as the drafts are (`draftStore.ts`), not in IndexedDB. It is small and synchronous, so the rows show on the first draw after a reload. Sign-out clears it.
  - A message that was sending at a reload, or that failed on the connection (`offline`, `disconnected`, `timeout`, no copy in 10 s), is sent again one time when the room's socket becomes live (`sync(..., live)`). It keeps its `client_id`, so the room does not store it twice. After that one automatic retry, only "Tentar de novo" sends it.
  - A text that the room refuses for good (`blocked:` by the secret filter, `invalid command`, `empty message`, `unknown thread`) goes back to the composer with its error when the box is empty, as before: a retry gets the same answer. When you already typed something new, it stays in the thread as "Não enviada". After `idempotency conflict`, "Tentar de novo" uses a new `client_id`.
  - Chat rows are keyed by `client_id` for your own messages (`rowKey`), so the room's copy takes the place of the unsent row in the same DOM element. The row pops in one time (#754 "A"), when it is sent. `arrivals.ts` knows rows by this key.
  - "enviando…" hangs under the row, in the gap, like the faces of who saw it. It takes no height, so nothing moves when the room's copy arrives. While it is sending, the body is at 55% opacity.
  - A typed answer to your Claude's question hides that question while the answer is unsent or failed. "Apagar" brings the question back.
  - Attachments: the files upload before the send, as before, so the unsent row shows them from the uploaded files (the same cards as the room's copy). There is no local preview while a file uploads, because the message is not sent until then.
  - Optimistic reactions (`web/features/chat/optimisticReactions.ts`): one overlay for the tab keeps, for each (room, message, emoji), what you clicked last. The room's `react` command is a toggle, so only one toggle is in flight. When it is answered, another one goes only if you changed your mind (the last click wins). The overlay goes when the room's event agrees, or 10 s after the answer. A refused or lost toggle drops the overlay (the number rolls back) and the chip shakes (`animate-reaction-shake`, CSS only). There is no toast, because the chat has no toast of its own.
- Other options: IndexedDB for the outbox (asynchronous, rows show after the first draw); keep the composer lock and only show the row; a "Editar" action on a refused row; a toast for a failed reaction.
- Risk: medium. A send that went to the room while its answer was lost shows "Não enviada" until the room's copy arrives; "Tentar de novo" is safe because of the `client_id`. A row in a thread that you do not open does not retry by itself; it gets its one automatic retry when you open the thread again. Two tabs on the same thread each write their own outbox to `localStorage`: the last write wins, so after a reload one tab's unsent rows can be missing (the room still has what it got). The live outbox has no cap; only the stored copy keeps the newest 50 per thread.
- Undo: revert the commit.

### 2026-12-01 · feat/realtime-for-all · Realtime flow on for everyone, through an outbox

- Agent: Claude Opus 5.5
- Context: Gimenes asked to turn the realtime data flow on for everyone and deprecate the old routes; one Person call per viewer per event (#753) was too expensive for everyone.

- Decision: the data flow is on for everyone, and the Book sends it through an outbox.
  - `DATAFLOW_WSME` not set = everyone, `off` = nobody (the kill switch), a list = only those people.
  - The Book keeps, per person, the events of the next 150 ms and sends them in one Person call (a JSON array). Message events of one kind merge their ids, a repeated state change goes once, and a live event that carries the whole value (online, receipts, typing and delta per message…) replaces the older one.
  - The open room does not read itself again for a state event that came live in the last 5 s.
  - `room.here` writes `opened_at` and pokes `{t:"me"}` only on the open, not on each heartbeat.
  - The deprecated routes (`/ws/:id`, `/ws-me`) record `legacy_use` (kinds `route_ws_room`, `route_ws_me`) with the client and a hash of the person.
- Other options: a direct socket from the Book to each viewer (that is `/ws/:id` again); a throttle on the streaming in the agent; Workers Analytics Engine for the route counts (no binding yet: a Cloudflare resource change).
- Risk: medium. 150 ms more latency on each event; one wrong coalesce rule loses an intermediate value (only kinds that carry the whole value are coalesced).
- Undo: `DATAFLOW_WSME=off` turns the flow off without a deploy; revert the commit for the outbox.
- Status: open

### 2026-12-01 · herdr-app-spaces · The runner's agents show in the Herdr app through the `herdr.space` label

- Agent: Claude Opus 5.5
- Context: since #717 the runner opens each agent as a bare herdr-core terminal, so the Herdr app does not show it. Gimenes asked to put each agent in a space of the app named after its room, with the smallest mechanism that works.

- Decision: when `herdr-app ls` answers (the app is installed and open), the runner gives each of its terminals with no space the label `herdr.space=<id>` (`cli/appSpace.ts`). A new terminal gets it at `hc run`. A running terminal gets it with `hc label`, so its Claude goes on.
  - The space: the space with the room's name, else the space that holds the room's folder, else a new id. The app makes a new space for an id that it does not know. The runner then names it after the room (`space.rename`).
  - A terminal that already has a space is left where it is.
  - herdr-core still owns the terminal. The labels, the terminal name and the reconcile do not change. Without the app, nothing changes.
- Other options: bring back the old app mode (`herdr-app do space.new` starts the agent, so the app owns the start); `space.new` with no program and then the label (an extra shell tab in each space); `terminal.keep` (it puts the pane in the space that is shown, not in the room's space).
- Risk: low. The app adds core keep to a terminal that it shows. When the person closes the space or the tab in the app, its Claude ends, and the next pass opens it again.
- Undo: revert the commit.

### 2026-12-01 · feat/shared-replica · Replica storage is scoped by account

- Agent: claude-opus-5-5
- Context: The plan named the shared `ReplicaStorage` interface as `load(roomId)`, `save(roomId, room)`, `drop`, `keep(roomIds)`, `clear`. The browser cache (`web/features/room-cache/store.ts`) also takes the account, so that another account on the same browser never reads a room. The browser behavior must not change.
- Decision: `ReplicaStorage` keeps the account: `load(account, roomId)`, `save(account, room)` (the room id is `room.id`), `drop(roomId)`, `keep(account, roomIds)`, `clear()`. `RoomCache` is now a name for `ReplicaStorage`. The CLI file adapter uses the same rows (`{ id, account, room, savedAt }`).
- Other options: Account-free signatures with one storage for each account. Rejected: the browser has one IndexedDB for all accounts, and a change there is a behavior change.
- Risk: low
- Undo: Bind the account in a wrapper and remove the parameter from the interface.
- Status: open

### 2026-12-01 · feat/shared-replica · No fake-indexeddb package for tests

- Agent: claude-opus-5-5
- Context: The replica contract test must run against the IndexedDB adapter, and Bun has no IndexedDB.
- Decision: Move the small in-memory IndexedDB of `scripts/room-cache.test.ts` to `scripts/fake-indexeddb.ts` and use it in both tests. Do not add the `fake-indexeddb` package.
- Other options: The `fake-indexeddb` package. Rejected: it uses too much memory in the test runs, and the fake covers what the adapter uses.
- Risk: low
- Undo: Add `fake-indexeddb` and pass its `indexedDB` to `createRoomCache` in the tests.
- Status: open

### 2026-12-02 · pwa-theme-bar · Title bar color follows the body background

- Agent: claude-opus-5-5
- Context: The owner asked that the title bar of the installed app (PWA) follow the dark mode. `<meta name="theme-color">` was a fixed `#ffffff`.
- Decision:
  - `web/index.html` has two `theme-color` metas, one for each system scheme (`--vb-background`: `#fefdfb` and `#101010`). Its inline theme script copies the color of an explicit theme into both before the first paint.
  - `web/features/pwa/themeColor.ts` (started in `web/main.ts`, so also on the auth pages) writes the body's computed background (`bg-background` on a phone, `bg-sidebar` on a wide screen) into the metas. It updates on a `data-theme` change, a system scheme change and a breakpoint change. A new module, because no existing one watches the theme for the document head.
  - `apple-mobile-web-app-status-bar-style` stays `default`. `black-translucent` puts the page under the iOS status bar, and only the room's top bar and the drawers pad for `env(safe-area-inset-top)`. The home, the settings and the auth pages do not.
  - The manifests keep the light background (`#fefdfb`): a manifest cannot follow the theme.
- Other options: Hard-coded colors in TypeScript (they can drift from the tokens). `black-translucent` with a top padding on every view (a larger layout change that needs an iPhone to verify).
- Risk: low
- Undo: Revert the commit.

### 2026-12-02 · pwa-title-count · The installed app's title starts with deco.chat

- Agent: claude-opus-5-5
- Context: The owner asked for the Inbox count in the installed app's window title. Chrome shows `document.title` in an installed app's window only when it starts with the manifest's `short_name`. Else, in a single app window, it shows only "deco.chat", so "(3) Room · deco.chat" lost its count.
- Decision:
  - In an installed app (`display-mode` standalone, minimal-ui or window-controls-overlay), the title is "deco.chat (3) · Room" and "deco.chat (3)" on Home. A browser tab keeps "(3) Room · deco.chat".
  - The count is the Inbox's (`me.waits`), as in the browser tab, also on a room. The app icon badge (Badging API) shows the same count. The service worker puts a dot (no number) on the icon when a push comes and no window is open, because the push has no count.
- Other options: The `application-title` meta tag (newer Chrome only). The room's own unread count next to the Inbox's (two numbers are less clear, and the browser tab shows one). A count in the push payload (a server and native-client change).
- Risk: low
- Undo: Remove the `installed` argument of `tabTitle` and the badge effect in `AppShell.svelte`.
- Status: open

### 2026-12-02 · fix/room-summary-language · Refuse a room summary in a foreign script

- Agent: claude-fable-5-2
- Context: The classify pass (`Book.classifyRoom`, `MODEL_CLASSIFY`) stored a Markdown document in Chinese as the summary of a room in Portuguese. The Book stored the model's `summary` field with no check.
- Decision:
  - `src/roomSummary.ts` checks the answer. The Book refuses an answer that is a document (headings, a list, a code block, more than two lines) or that is in a script the room's doc and messages do not use.
  - The Book asks the model one more time after a refused answer, and tells it why. After a second refused answer it stores no summary. It clears the stored summary only if that one fails the same check.
  - The check compares scripts (Latin, Han, Cyrillic and others), not languages. It does not catch English in a room in Portuguese. The prompt has the rule for that.
  - The same check applies to the title. A folder in a foreign script is stored only if the room's people already use it.
  - The model did not change.
- Other options: A language detector (a dependency or one more model call for each pass). A different model for `MODEL_CLASSIFY` (a human decides a model change). Strip the Markdown marks and store the text (the text stays in the wrong language). A migration that clears the bad summaries (a change of production data, which a human decides).
- Risk: low. A refused answer costs one more call of the cheap model. A room that mixes scripts keeps both.
- Undo: Revert the commit.
- Status: open

### 2026-12-02 · web-off-legacy-ws · The web app stops opening /ws/:id and /ws-me (peek, call, fallbacks)

- Agent: claude-opus-5-5
- Context: Issue #794 removes `/ws/:id` and `/ws-me` later. In the first day after #764, the current web app still opened `/ws/:id` for the open room (25 people), the Home's look (19) and the call (4), and `/ws-me` (14).
- Decision:
  - The first room after a reload: when localStorage keeps no answer of `/api/me`, the data flow is on (it was off). The open room picks its path when it starts, and moves to the other path when the first `/api/me` says so (`createSwitchingRoomConnection`).
  - The Home's look (task workspace): `room.get` and `room.here` with a new `peek` param. It gets the live events, is not online and reads nothing. A look never replaces the room that the same person has open in a tab (the Book keeps one `room.here` per person).
  - The Inbox's actions and the user center's answers: one `room.command`. They go back to the `?peek=1` socket only when `/api/rpc` answers 404 (the kill switch), so the kill switch still works.
  - The call: the `Book` sends the `call` event live to the people in the call and to who was in it before the change, wherever they are in the app. The app sends the `call.*` commands with `room.command`, one after the other. A new method `call.get` reads the call every 30 seconds (only when the person is in the call, and never over a newer live event) and after a gap. On `pagehide`, the app sends `call.leave` with `keepalive`.
  - `room.get` makes a DM on its first open (`openDm`), as `/ws/:id` did. Only for the app, not for a CLI hub's grant.
- Other options: A peek flag on `room.get` only (no live events: typing and streaming would not show). A separate `call.here` presence for the call (more server state). Keep the call socket (the route can then not go).
- Risk: medium. The call's presence now depends on the beats when the `call.leave` of a closing page is lost: a ghost can stay up to 150 seconds.
- Undo: Revert the commit. The server still accepts the old routes.

### 2026-12-01 · feat/thread-title-on-ack · Thread title from an ack: MODEL_CLASSIFY, async

- Agent: Claude Opus 5.5
- Context: Cecilia asked that the thread an `ack` opens (`Book.workThread`) gets a name in the convention `Objeto: problema` (3-7 words), made by the cheap model path that @vibe uses for titles, with the cut text as the fallback. Thread: https://chat.decocms.com/b/f94aedb83899#eb3db77b5.
- Decision:
  - The model is `MODEL_CLASSIFY` with reasoning off (`this.model(..., true)`), the call that names an untitled room in `classify`. Jev (`MODEL_JUDGE`) cannot write text. `MODEL_FAST` (Haiku) costs more for a short title. No new model and no new variable.
  - The ack returns at once with the cut text as the title. The model call runs after it (`ctx.waitUntil`, timeout 10 s). It renames the thread only while the thread still has the cut text and `start_thread` did not take it yet (`auto:<id>`). A title that an agent or a person gave always wins. It also changes the `# <title>` line of the thread's doc when the doc still starts with the cut text.
  - Without `OPENROUTER_API_KEY` or `MODEL_CLASSIFY` (tests, local without keys) there is no call: the cut text stays.
  - Each call sends a `thread_title` event; only a successful one carries its cost.
- Other options: `MODEL_FAST` (Haiku); wait for the model before the ack returns (the ack gets slower); only the convention in the agent rules, with no model call.
- Risk: low. One cheap model call for each thread that an ack opens.
- Undo: revert the commit.
- Status: open

### 2026-12-02 · fix/inbox-dupes · resolved Inbox items stay gone; Pra você is one row per thread

- Agent: Claude Opus 5.5
- Context: Valls (2/12): "o inbox ta bugado pra mim, muita mensagem volta pra cá, e muitos itens da mesma thread". After the one-row-per-thread change above, resolved items still came back, and a thread still showed several rows.
- Decision:
  - A task in review you clear (✓, or marking the room read) is no longer written again by the room's next board change while it is still in review (`src/reviewWaits.ts`, meta `review_dismissed`). Its next round of review waits again.
  - `/api/waits/resolve` and `resolve-many` answer after the `{t:"me"}` poke that marks `/api/me`'s cached copy stale. Before, the app read `/api/me` right after the answer, got the cached waits and showed the rows again.
  - A message ref sent with `thread` (the app always sends it for a thread's row) also clears that thread's older asks, answers and held @mentions on the server (`src/resolveWaits.ts`). The waits list is capped at 60, so the app never had the older ones. An ask's ✓ also clears its held @mention.
  - The app removes what the server cleared from its own copy before it drops the hidden keys (`pruneResolved`).
  - Pra você folds a thread's tasks in review and the thread ready to close into the thread's row (`homeInboxThreadRows`). Your Claude's questions (a/b) stay one row each. ✓ on the row clears the folded tasks in review too. The thread itself is still closed with Concluir (Tarefas tab, or the row when it is all that is left). The rail's Inbox number counts the same rows.
  - The open item keeps the message it opened on (`openedFocus`): the thread's row moves to its newest message, and following it scrolled the open thread back down (França).
- Other options: Remove the 60-row cap on waits (larger `/api/me` for everyone). Fold your Claude's questions too (they need their own buttons now).
- Risk: medium. A ✓ on a thread's row now also clears older asks of that thread that the person never saw in the list. The row said "N mensagens" for the thread, so that matches what was shown.
- Undo: Revert the commit. The `review_dismissed` meta key can stay.
- Status: open

### 2026-12-02 · cli/hc-notice · watch says how to get hc; the runner is internal

- Agent: Claude Opus 5.5
- Context: without herdr-core, `deco-chat watch` died with a terse line, and `deco-chat herdr` read as a command for people (Gimenes).
- Decision: one `findHc()` (DECO_CHAT_HC → PATH → $DECO_CHAT_HERDR_DIR/hc) for watch and the runner. No hc: a short notice with `curl -fsSL https://releases.herdr.dev/core/install.sh | sh`, says the Herdr app ships hc, exit 1. Nothing is installed. `deco-chat herdr` is internal: out of the docs; watch sets DECO_CHAT_RUNNER=1, and without it the runner prints "interno: use `deco-chat watch`" and goes on. CLI 1.10.36.
- Other options: install hc for the person (refused: no auto-install); exit when run by hand (watch spawns it the same way).
- Risk: low.
- Undo: revert the commit.
- Status: open

### 2026-12-02 · perf/message-lookups · An id index per message array

- Agent: Claude Opus 5.5
- Context: `threadFrom` and `messageById` scanned all the messages of the room for each rendered message, on each room change (O(n²)).
- Decision: one id → position map per array, in a `WeakMap` (`lineById`, `shared/replica/privacy.ts`). Each hit is checked. A miss rebuilds the map only when the length of the array changed.
- Other options: a cache per room object (stale when a caller changes an array in place, as some tests do); an index that the replica keeps up to date (a larger change in the store).
- Risk: low. If a caller writes a new id over another id at the same position and the length does not change, a lookup of the new id misses until the length changes. No caller does this now.
- Undo: revert the commit. `messageById` goes back to `find`.
- Status: open

### 2026-12-02 · perf/thread-workers-index · The sidebar's thread workers read one index per room snapshot

- Agent: Claude Opus 5.5
- Context: A local CPU profile of a room with the size of deco-chat-product (556 threads, 400 messages, 298 acks) showed three costs on each room event. The sidebar asked `threadWorkers` for each thread, and each call scanned all the threads, messages and acks. `roomMessages` compared each origin with each message. Each mounted message wrote all the threads of the room as JSON for its rich-text key.
- Decision: `threadWorkers` builds one index per room snapshot in its existing memo: threads by id, messages by thread, acks by message, and the last agent message of each thread. `roomMessages` uses an id set. The rich-text key writes the threads once per `epics` array (a `WeakMap`). The results do not change: 31,480 thread checks on 3000 random rooms gave the same workers as the old code.
- Other options: a cache of the `roomMessages` list per room (a caller gives the list on in a room object, so a shared list could be changed by another caller); one busy set from the "doing" acks (a larger change to the rules of `threadWorkers`).
- Risk: low. The rich-text key now trusts that `room.epics` is not changed in place, as the identity check in `render` already did.
- Undo: revert the commit.
- Status: open

### 2026-12-02 · fix/single-tilde-strike · Only `~~text~~` strikes text in an agent's message

- Agent: Claude Opus 5.5
- Context: An agent wrote "~US$9,7k ... (~US$6,7k", with `~` as "about". Marked's GFM rule also takes one `~` as strikethrough, so all the text between the two signs showed struck (França, room f94aedb83899, msg 8347). França asked to keep strikethrough in rich text.
- Decision: in agent Markdown and in documents, only `~~text~~` strikes text (a `del` tokenizer that refuses a single `~`). A person's message already works this way (`shared/inlineMarks.ts`).
- Other options: keep the single `~` with the flanking rules of cmark-gfm (GitHub). That needs a new tokenizer, and "about" signs next to punctuation can still pair.
- Risk: low. An agent that writes `~text~` to strike text now shows the tildes.
- Undo: revert the commit.
- Status: open

### 2026-12-02 · fix/resume-keeps-stale-full · A resume keeps in full only what the replica holds

- Agent: Claude Fable 5.2
- Context: A thread with 1 to 5 messages, all older than the newest 400 of its room, opened empty in the browser. The saved room cut its messages but kept it in `full`, the resume sent `full` again without the messages, and the chat does not read older messages of a thread in `full`. Viktor approved the fix on the client (the reducer and the saved room). He did not say what to do with a thread that has no count, or if the server changes.
- Decision:
  - After a resume, the reducer keeps a thread in `full` only when the room has at least `counts[thread]` of its messages with an id not above `countsAt` (`wholeThreads`). A message newer than `countsAt` is not in the count, so it does not replace an older one that is missing.
  - A thread in `full` with no entry in `counts` leaves `full`. The server makes `full` from the keys of `counts`, so this does not happen today. The cost is one read when that thread opens. A thread with no messages was never in `full`, so nothing changes for it.
  - `savedRoom` takes out of `full` the threads that had a message in the cut.
  - The server did not change. A resume still sends `full` for its whole window, and each client checks it against the messages that it has. The rule is in `docs/replica.md` for the native clients.
- Other options: The server sends in a resume's `full` only the threads whose messages it sends (a client that has those messages in memory then reads each small thread again when it opens). The server sends the 5 newest messages of each thread in each resume (a larger answer on each reconnect). Check `full` when a saved room is loaded too (the resume that follows each load already does it).
- Risk: low. The worst case is one more read of a thread's older messages.
- Undo: Revert the commit.
- Status: open

### 2026-12-02 · fix/web-idle-reproject · Idle clocks no longer rebuild the room view

- Agent: Claude Opus 5.5
- Context: França said the web app makes the browser lag. In production, on an idle room tab, a task of 300 to 670 ms ran every 10 s. The agent session's clock changes `now` every 10 s, and the account's clock changes `now` up to every 60 s. The room controller called `project()` on each change of these two stores, and `project()` builds the whole room view again.
- Decision:
  - The controller calls `project()` from the agent session only when the agents list (`data`) or the agent status that `project()` shows changes (`web/features/room-scope/controller.ts`, `syncAgent`).
  - The controller calls `project()` from the account state only when `me` changes.
- Other options: Make `project()` cheaper (a message index for `messageById`, acks by message). Stop the clocks when no view needs them.
- Risk: low. `agentQueue` drops a request after 48 h. That drop now waits for the next change of the room, not for the next tick of the clock.
- Undo: Revert the commit.

### 2026-12-02 · feat/favorite-channels · A favorite "canal" is a room

- Agent: claude-opus-5-5
- Context: Pedro asked for a star to favorite a "canal" and pin it in the desktop sidebar, then asked for the star on the Ctrl+K results (#8225). deco.chat has rooms (the rail, as icons only) and threads (the room's sidebar). Threads already have "Fixar no topo" for the whole room.
- Decision:
  - A favorite is a room. The star is per person, in a new column `members.favorite_at` (D1, added by `ALTERS`, as `members.tint`). `POST /api/books/:id/favorite` sets it and sends the `room_favorite` event. `/api/me` sends `favorite_at` for each room.
  - "Favoritos" is the first section of the desktop sidebar, in a room (under the room's name) and on the home (above the Inbox row). The order is the order of the stars.
  - The star is in the sidebar's top row, on each room result of Cmd+K, and on a Favoritos row on hover. It is not in the room's top bar (the top bar names the view, not the room), and not in the room's right-click menu (that menu also opens on phones).
  - New components: `FavoriteStar` and `FavoriteRooms`. No existing component toggles a per-person state of a room or lists rooms by name in the sidebar.
  - New icon `star-01` (Untitled UI 0.0.23). The filled state uses `fill="currentColor"` with `text-warning`.
- Other options: Favorite threads (they already have a pin for the whole room, and the rail is the list that has no names). A list of favorites in KV or in the `Person` Durable Object (the member row already holds the other per-person settings of a room: position, tint, folder).
- Risk: low. A native client that does not know `favorite_at` ignores it.
- Undo: Revert the commit. The column can stay.
- Status: open

### 2026-12-02 · feat/file-preview-render-toggle · Renderizado or Código for Markdown files; HTML always drawn

- Agent: claude-opus-5-5
- Context: A person asked for a "Renderizado | Código" toggle in the file pane that keeps the last choice in the session. The first version gave it to HTML and Markdown. The requester then chose to keep it only for Markdown: an HTML file opens drawn, as before, with no code view. The pane already drew HTML (a frame with `sandbox="allow-scripts"`, under the file's sandbox CSP) and Markdown (`RichContent`), but had no way to see a Markdown file's source.
- Decision:
  - A segmented `ToggleGroup` (`SourceToggle`, in `web/features/file-viewer/`) in the title bar of the beside-chat pane and of the large viewer, only for Markdown. The labels are "Renderizado | Código" in Portuguese and "Preview | Code" in English. It is a small feature component because two title bars use it.
  - HTML gets no toggle and is never shown as source, even when Código was the last choice. The source view shows the Markdown text the viewer already read, so there is no extra read.
  - The choice is a store kept in `sessionStorage` (`deco-chat:file-source-mode`), so it lasts for the tab's session, not for good.
  - Beside the chat, the HTML frame takes the pane's height (`flex-1`), not 70% of the window. The large viewer keeps its height.
  - A switch sends the `track()` event `file_source_mode` with `book` and `mode` (`rendered` or `code`), through a typed route `POST /api/books/:id/file-source` (`FileSourceBody`), as the forward does (`messages_forwarded`, 2026-11-25). Members of the file's room only. The browser sends it only when the mode changes and ignores a failure. No file name or text leaves the browser.
- Other options: a code view for HTML too (the first version; the requester dropped it). `localStorage` (the choice would last after the tab closes; the request said a session is enough). No event (against rule 9). A general client event route (more surface than one toggle needs).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-02 · fix/codex-listener-persistence · Codex listeners persist across rooms

- Agent: GPT-6.2
- Context: The Codex listener exited between turns, and closing one room could terminate the shared queue daemon. The server stored one listener room on a shared session, so activity in another room replaced it.
- Decision: Register listeners through the authenticated local hub, preserve the Codex queue daemon during orphan sweeps, and store a heartbeat per session and room. In the no-socket fallback, back off for one minute after the same message has already been queued.
- Other options: Start a detached listener from each Codex turn (the turn can still kill it); use one heartbeat per session (one room replaces the others); keep checking the unread message every two seconds (redundant MCP calls).
- Risk: Medium. The hub and server must remain compatible with released CLIs. Existing listen requests and legacy presence fields remain supported.
- Undo: Revert the hub registration and use the legacy listener path. The additive heartbeat table can remain.
- Status: open

### 2026-12-02 · fix/codex-runner-binding · Codex menus answered with arrows and enter

- Agent: claude-opus-5-5
- Context: The runner sends a menu from an agent's terminal to the room and types the answer. Claude Code takes the option's number. A Codex menu shows a cursor and asks for Enter, and it was not known if a number alone selects and confirms it.
- Decision: For Codex, move the cursor from the selected option (`menuOf` returns `selected`) with `up` or `down`, then press `enter`. Claude Code keeps the number.
- Other options: Press the number and then `enter`. Rejected because if the number confirms the current menu, `enter` could confirm the default of the next one.
- Risk: low
- Undo: Type `String(i + 1)` for Codex too in `screenAsk`.
- Status: open

### 2026-12-02 · fix/codex-runner-binding · Read unknown Codex terminal screens

- Agent: claude-opus-5-5
- Context: A Codex waiting at a menu before its hooks run was shown as `env` with no status. Herdr ended it after 2 minutes and did not send its menu to the room.
- Decision: When Herdr does not know a terminal is Codex yet, `tend` reads its screen. A trust question uses the trust path, a menu goes to the room after `ASK_AFTER`, and the terminal stays open while the menu shows.
- Other options: Open Codex with `--dangerously-bypass-hook-trust`. Rejected because it runs hooks nobody reviewed and needs a product decision.
- Risk: low
- Undo: Remove the Codex screen and menu handling inside `if (t.agent !== hcApp(d.kind))` in `tend`.
- Status: open

### 2026-12-02 · fix/codex-runner-binding · Report asking while a Codex menu waits

- Agent: claude-opus-5-5
- Context: The runner posts a terminal question to the room after 20 seconds, but the server turns the switch off 120 seconds after startup. A person had only about 100 seconds to answer.
- Decision: While a question from the agent's terminal waits in the room, the runner reports `asking` on each pass, for up to `ASK_HOLD` (10 minutes). The server treats `asking` like `opening` and refreshes `started_at`; an older server drops the unknown state.
- Other options: Extend the `starting` limit for all agents (a real failure would remain on longer); add a new UI stage (the room question already explains the wait).
- Risk: low
- Undo: Report `running` instead of `asking` in `runnerPass`, and remove `asking` from `STATES` in `src/desiredState.ts`.
- Status: open

### 2026-12-02 · fix/codex-runner-binding · Start fresh Codex after a conflict

- Agent: claude-opus-5-5
- Context: The runner resumed a Codex conversation that the shared app-server daemon still held. Codex stopped at "This conversation is open in another app", so nobody saw the screen.
- Decision: When an idle Codex terminal shows that screen, the runner ends it and remembers the conversation (`heldElsewhere`). The next pass opens a new conversation without `resume`.
- Other options: Press `f` to fork (the fork's first prompt is unknown); stop the daemon (this stops the person's Codex windows).
- Risk: low. The agent loses the old context, which remains in Codex history.
- Undo: Remove the `OPEN_ELSEWHERE` block and the `heldElsewhere` check in `sessionFor`.
- Status: open

### 2026-12-02 · perf/chat-first-draw · A computer's chat draws 20 messages at first, not 60

- Agent: claude-opus-5-5
- Context: The human asked to make the room switch faster (#845 thread, "boa atacante"). A local CPU profile of 8 switches between a big room (556 threads, 5700 messages) and a small room showed no single hot spot: a switch builds the whole room again, and the chat's 60 messages were the largest part. With the first draw at 20, the longest frame of a switch went from 150-180 ms to 82-88 ms, and the busy time of the 8 switches from about 1.6 s to about 1.1 s (3 runs of each).
- Decision: The chat on a computer uses the phone's window (`CHAT_WINDOW_DRAW = 20`): it draws 20, then 20 more each time the "Carregando…" line comes into view (the chat is not full, or the person scrolls up). 20 messages fill a 2560 x 1440 chat in the big room. `CHAT_WINDOW` (60) still sets when the chat asks the server for older messages.
- Other options: 30 or 40 (a smaller gain). Draw 20, then the other 40 after the first frame (the same total work, in more steps). Keep the room mounted across switches (the largest gain, but a large change: state can leak from one room into the next).
- Risk: low. On a very tall screen with very short messages, 20 may not fill the chat: it grows on the next frames, as on a phone.
- Undo: Set the computer's size in `web/features/room-scope/controller.ts` back to `CHAT_WINDOW`.
- Status: open

### 2026-12-02 · feat/inbox-ga · The room inbox is the sidebar for everyone

- Agent: claude-opus-5-5
- Context: Gimenes approved GA of the in-room inbox ("GA, remover as flags e lançar pra todo mundo, remover legacy code etc."). Until now it was behind the `sidebarInbox` flag for two people.
- Decision: The flag is gone (`src/flags.ts`, `/api/me` `flags.sidebarInbox`, the `vb:sidebarInbox` cache). Every room sidebar is `InboxList`: chips Pra você · Todas · Done, inline search, and the pinned items behind its pin button. Every DM list is `InboxRow` rows. Deleted: `EpicTree` and its Mine · Open · Done tabs, `ThreadMenu`, the navigation session and model (`web/features/navigation/model.ts`, `session.ts`), the old skeleton sidebar, the old DM rows in `DmNav`, and the room search field in the desktop top bar. A DM keeps its search field in the bar, because a DM has no inbox. The phone keeps the Search pane button in the bar. The deleted tests are the ones for the old list; the inbox tests cover the new one.
- Other options: Keep the old list as a setting (two code paths for one job).
- Risk: medium. People who did not try the inbox lose drag ordering of threads and the tree's thread menu.
- Undo: Revert this PR.
- Status: open

### 2026-12-02 · feat/update-check-every-4h · The quiet update check shows only Install

- Agent: Claude Opus 5.5
- Context: Thales approved an update check without a click in the menu core (`deco-chat watch --menu`): on start and every 4 hours, with the same reads as "Procurar atualizações", to show a newer version and install nothing. He did not say what the line shows during and after a check without a click.
- Decision:
  - The check without a click calls the same `scan` as a click. It changes the line only when a newer version exists: then the line is "Instalar atualização · <version>", as after a click.
  - It does not show "Procurando atualizações…", "Atualizado" or "Não deu para ler a versão nova". A failed read changes nothing, and the next tick reads again (an error that throws goes to stderr).
  - It does nothing while a click's check or an update runs, and it does not replace a failed line (its reason stays until the person clicks).
  - A tick while a check still runs is skipped. The timer is unref'd and stops on "Sair" and "Reabrir".
  - It reads into a copy. An empty read keeps the version read before, and the result is dropped when a click's check or an update scanned meanwhile. If an Install line is no longer true (the CLI was updated outside the menu), the line goes back to "Procurar atualizações" after 30 seconds.
- Other options: Call the click's `check` (the line flickers to "Procurando…" and "Atualizado" every 4 hours, and an offline machine shows a failed line). Replace a failed line with the Install line.
- Risk: low. The worst case is a line that shows a newer version up to 4 hours late, as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-02 · chore/drop-unused-deco-chat-paths · Drop ui_uri and host, keep cli_home

- Agent: Claude Opus 5.5
- Context: The owner asked to remove the three legacy paths with zero `legacy_use` hits in the report (`cli_home`, `ui_uri`, `host`).
- Decision:
  - Removed `ui_uri`: the admin MCP no longer reads `ui://deco-chat/*` (`newUiUri`, `OLD_UI_PREFIX`).
  - Removed `host`: the Worker no longer counts requests on chat.decocms.com. `wrangler.jsonc` has no route for that host, so nothing reached the code. `isOldHost` stays: the reports leave chat.decocms.com referrers out with it. `OWN_HOSTS` keeps chat.decocms.com (SSRF guard and analytics).
  - Kept `cli_home` and the `~/.deco-chat` move (`resolveHome`). Its zero only says that no CLI from 1.10.1 stayed on the old folder after the move. The move itself still runs for every CLI that updates from before wave 2, and the report shows 27 people a week on CLIs before 1.8.1 (`cli_old`). Without it their update would start with an empty `~/.deco-chat` (no login, no agents). The hooks and the herdr plugin also read the `~/.deco-chat` link.
- Other options: Remove `cli_home` too (breaks the update of old CLIs). Remove only its event (keeps the code and loses the signal that the move failed).
- Risk: low. An admin MCP host that cached the old URI from before Nov 2026 gets "Unknown resource" and lists again.
- Undo: Revert the commit.
- Status: open

### 2026-12-02 · feat/collapse-approvals · Fold approved permissions into one row

- Agent: Claude Opus 5.5
- Context: The owner picked design "B": the approved permissions of one agent in a row are one line ("Aprovado 22 · computer ×7 · javascript_tool ×5 · +4"). The owner did not give the details below. Follow-up (Dec 2026): the owner asked for a static line, not an accordion.
- Decision:
  - A new component `web/features/chat/AskRun.svelte` draws the run's line. The line is static: no chevron, no click, and the approvals' own lines are not drawn (owner, follow-up).
  - Only permissions fold. An approved plan, a question, a denied permission, a permission that went to the terminal, a permission that waits in the composer and any message break the run.
  - The line shows the two most used tools (ties in the order they came), then `+N`. On a phone it shows only the first tool and no server label.
- Other options: Fold plans too. Show all the tools. An expandable run (shipped first in #872, removed at the owner's request).
- Risk: low. A run hides only lines that say "Aprovado"; the summary keeps the count, the tools and the time range.
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · fix/sidebar-thread-context-menu · The inbox rows get the thread menu back

- Agent: Claude (Fable 5.2)
- Context: The entry "2026-12-02 · feat/inbox-ga" accepted the loss of the tree's thread menu as a risk. A user reported the missing right-click on a thread as a regression, and the owner asked for the menu back. This entry replaces that part of the risk line. The loss of drag ordering stays.
- Decision:
  - `ThreadMenu` is back, unchanged, in `web/features/room-sidebar/`. It has "Copiar link da thread", then "Marcar como feita" or "Reabrir thread" (`epic.status` with `via: "menu"`).
  - The thread row's button in `InboxRow` has the `roomMenuTrigger` action: a right-click, a 500 ms long press or Shift+F10 opens the menu. `Sidebar` draws the one menu, because it owns the room's mutations. `threadLink` and `threadMenuStatus` are now in `web/features/room-sidebar/model.ts`.
  - The rows of the inline search results do not open the menu.
  - No version bump: the change is only in `web/`, which the release gate does not list (`CLIENT_PATHS`). The deploy ships it.
  - The inbox draws the threads with the changes still in flight over them (`owner.drawn`), as the old tree did. Thus, a thread that the menu marks done reads as done at once.
  - The room's notice says the thread changed also when the answer was lost (a timeout), as before #863. The mutation session returns one result for `ok` and `lost`, and this change does not split it.
- Other options: Draw the menu in `InboxList` (it would need the mutations as a new prop). Add the menu to the search results too. Raise the version.
- Risk: low. On a phone, a long press on a thread row opens the menu and does not open the thread, as before #863.
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · refs-pr3-collisions · Name collisions: full form of a person with no handle, and join only counts

- Agent: Claude Opus 5.5
- Context: The refs plan (approved by Gimenes) adds collision checks for an agent's full form `<agent>-<handle>` on create, rename and handle change, and a check on room join. The plan did not say what the handle is for a person with no `users.handle`, or what a join does with a clash.
- Decision:
  - A person with no `users.handle` is written as their email's local part, folded (`shared/refs/format.ts` ownerHandle). The checks and the full form use the same rule.
  - A join is never refused. `joinRoom` counts the room's clashes and sends `refs_collision` (`at: "join"`). The person wins a clash; the agent's full form is ambiguous (the resolver, a later PR).
  - A name that the room picks (`freeName`) skips a name whose full form clashes. A name that a person typed is refused with 409.
  - Handle change (check 3) is refused as `taken`, the same answer as a handle someone has.
- Other options: Refuse a join. Leave a person with no handle out of the checks.
- Risk: low. The D1 audit (`bun scripts/refs-collision-audit.ts`) found no clash in production on 2026-12-03.
- Undo: Revert the commit.

### 2026-12-03 · chore/desktop-releases-itself · decocms/chat-desktop releases the deco.chat app

- Agent: claude-opus-5-5
- Context: Dex asked that each repo deploys itself: this repo the web, decocms/chat-desktop the app (window and menu bar), with the tray's pipeline moved there. He did not say how the installed apps (1.10.59 and older) find the new releases, where the app's CLI comes from, or how the versions relate. Later he picked "B + A" for the app's CLI: chat-desktop releases an app patch with each new npm CLI (B), and the update hint compares the app's CLI with the CLI of the newest app release (A).
- Decision:
  - `release-tray.yml` and `scripts/tray-bins.ts` are removed. `release-on-main.yml` starts only `publish-cli.yml`. chat-desktop's `.github/workflows/release.yml` builds the same seven files and publishes the GitHub release `v<version>` there (its `Cargo.toml` version).
  - `/api/tray/latest` reads the "Latest" release of both repos (chat-desktop `v*`, this repo's old `tray-v*`) with its `SHA256SUMS.txt`, and answers the higher version with the links of that repo's files. The route, its JSON shape and its cache stay, so installed apps need no change, and the download page reads the same API (only its links to the GitHub release pages change, below). The old check of this deploy's own version (`shared/release.ts`) is removed: this repo makes no app release now.
  - `setup.sh` downloads from the link in `assets`. Without one, it uses this repo's `tray-v` release, as before.
  - The CLI opens `<origin>/download` on Windows, not this repo's `tray-v` release page. This changes `cli/`, so the version goes to 1.10.60.
  - The web's links to the app's releases (the download page, the Windows line of the setup steps) point to chat-desktop or to `/download`.
  - The app takes its CLI from npm (`@decocms/chat`), not from a checkout of this repo.
  - (A) The app's CLI says so with a new header, `x-deco-chat-app` (sent by a compiled CLI: only the app ships one). `/api/tray/latest` adds `cli` (optional field: the CLI inside the newest app release, from chat-desktop's `release.json`). `updateHint` compares an app CLI with that `cli`; when it is unknown, the app's CLI gets no hint. An app CLI before 1.10.60 sends no header and keeps the old rule. `minCli` (the floor) and the runner's `DESIRED_CLI` line are not changed: they are floors that ops set, not "a newer CLI exists".
- Other options: Keep `tray-v` tag names in chat-desktop (the old `setup.sh` regex). Make chat-desktop check out this repo to compile the CLI from source (two repos in one release again). Repeat chat-desktop's releases here (a cross-repo token). For A: a hint that names the app version (the CLI does not know it in every process).
- Risk: medium. A 1.10.59 or older app on Windows opens this repo's release page for the next version, which does not exist (404): those people download the `.msi` once from `/download`. Until chat-desktop's first release, nothing changes for anyone.
- Undo: Revert the commit. chat-desktop's releases then stop reaching the installed apps.
- Status: open

### 2026-12-03 · refs-fullform-order · The full form is `<handle>-<agent>`; the old order still resolves

- Agent: Claude Opus 5.5
- Context: Gimenes asked for `<user_handle>-<agent_name>` (`@gimenes-bugmachine`) so typing a person's handle finds their agents. The `<agent>-<handle>` order shipped hours before, so messages already use it.
- Decision:
  - `agentFullName` builds `<handle>-<agent>`; every output (`full`, `full_name`, `canonicalText`, the @ list) uses it. The collision checks run on the new form.
  - The resolver also reads the old order (`agentOldFullName`) when exactly one agent has it, it is no agent's new full form and no person's tag. Stored text, `to_agent`, `claimed_by` and `you_are.name` are unchanged.
  - The web @ list shows every other person's live agent (the room's roster) by its full form, found by the person's handle and name and by the agent's name; a pick sends its id in `mentions`.
- Other options: Keep the old order. Accept both orders without the ambiguity rule.
- Risk: low. The D1 audit gives the same counts in both orders (347 rooms, 1273 seats: 4 rooms with clashes, 0 person clashes, 9 agent clashes).
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · notif/3-state-badge · Glyphs are icons; tile and phone details

- Agent: Claude Opus 5.5
- Context: Gimenes approved one `StateBadge` (variant A of the badge mock): a pill with a glyph (b `!`, a `?`, m `@`, t `✓`, r `↩`), red for b/a, purple for m/t/r, grey for unread, a ring for e. The mock draws the glyphs as text, and some details were not in it.
- Decision:
  - The glyphs are sprite icons (rule 13): b `alert-circle` (pulses), a `help-circle` (added from Untitled UI, the same path as the package), m `at-sign`, t `check`, r `reverse-left`. A new component, because no existing one draws a state with a glyph and a tier colour (`Count` is one red number).
  - The number is the per-action count of `shared/needsYou.ts` (the same as the tray), shown when it is more than 1. On a tile (16px) the pill shows the number, or the glyph when it is 1; a tile shows no unread and no ring.
  - The phone's chat list shows the badge at the row's end (`ChatRowEnd`), not on the avatar. The room's phone drawer keeps a dot for unread, now grey.
  - An @mention with no wait is no longer its own `@` badge: the row shows its unread number. A held @mention on the Home's phone list counts as `m`.
- Other options: Text glyphs. Show the badge on the phone's avatar too.
- Risk: low. Visual only.
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · notif/7-inbox-rows · The Inbox rows are the room sidebar's; the old dialog goes

- Agent: Claude Opus 5.5
- Context: Gimenes approved "the Inbox is a virtual room": its list uses the room sidebar's `InboxRow`, the phone opens the full thread (no inline reply), and the open item shows the whole thread. Some details were not given.
- Decision:
  - Desktop (`HomeDesk`) and phone (`RoomInbox`) rows render `InboxRow`: the place (thread or room) as the title, "who: text" as the preview, the time, and one `StateBadge` from the row's waits (a mention with no wait shows `@`). The rows' own controls stay beside it: ✓ (Ciente/Concluir) on the desktop, select / Responder / open / resolve on the phone. A task's ✓ moved from the avatar to that button (a button cannot sit inside the row's button).
  - On the phone, Responder and `r` open the thread in its room, as a click does. `inbox.reply` and `inbox.react` had no other caller and are gone.
  - `TaskWorkspace` shows the whole thread (no ±10 cut, no "Ver a conversa inteira na sala" line); older pages load on scroll as in the room.
  - The legacy Inbox dialog (`Inbox.svelte`) had no way to open any more (`HomeProps.oninbox` had no caller), so it is removed with its AppShell wiring and its two DOM tests.
- Other options: Keep the Home's own card. Keep the inline reply on the phone.
- Risk: medium. The rows change look; please take screens of the desktop Home and the phone's `/?inbox`.

### 2026-12-03 · refs-full-form-only · An agent is mentioned only by its full form, by everyone

- Agent: Claude Opus 5.5
- Context: Gimenes: "Vamos de nome longo para todo mundo nos mentions". A bare `@claude` matched the author's agent (or any generic name) and confused people whose room has other people's claudes.
- Decision:
  - `@<handle>-<agent>` is the only way to mention an agent, for its own human too; the unambiguous old `<agent>-<handle>` still resolves. A bare `@claude` is no agent: in resolveRefs and acceptClientRefs, the router's @ step (by id, and by name for rows without refs: `AddrMsg.owner`), `to_own_agent`, read_room's `to_agent` for sandboxes, the composer's @ list and tint, and the chips' text fallback.
  - Stored refs keep their chips. `to_agent`, `claimed_by` and `you_are.name` keep their bytes; `you_are.full_name` is the mention form.
  - Reply and thread-owner wakes are unchanged. An owner's bare `@claude` now goes to whoever the message answers or owns the thread, else every live agent.
- Other options: Keep the short name for its own human.
- Risk: medium. Habits: people who type `@claude` reach all their agents, not one. The rules, SKILL.md and llms.txt say how to write it.
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · refs-cleanup · The first order `<agent>-<handle>` no longer resolves

- Agent: Claude Opus 5.5
- Context: Gimenes approved removing the old order ("Faz tudo, inclusive tirar a ordem antiga"). It was the full form for a few hours only.
- Decision:
  - `agentOldFullName` is gone: resolveRefs, acceptClientRefs, the router's @ step, `to_own_agent`, read_room's `to_agent` and the chips' text fallback read only `<handle>-<agent>`. Stored refs keep their chips (they name the agent by id).
  - `AddrMsg.owner` is required: the @ step by name has no short-name fallback.
  - A hook question of your agent (wait a<msg>) stores its kind (`waits.via`), so the Inbox shows its tile.
- Other options: Keep the old order for messages written in those hours.
- Risk: low. A message from those hours that has no refs and names `@claude-bruna` now reads as text.
- Undo: Revert the commit.
- Status: open

### 2026-12-03 · feat/wait-u-unread · A thread's news is a `u<thread>` wait; details Gimenes did not give

- Agent: Claude Opus 5.5
- Context: Gimenes decided that new messages in a thread that is "for you" are a new wait kind `u` (1 for each thread, red, cleared on read), that the other threads show only a dot, and that the main thread counts only mentions. Some details were not given.
- Decision:
  - `u` counts together with `m`, `r` and an urgent `e` of the same thread (one action, opening or replying, clears them all), so a thread with an ask and news is 1, not 2.
  - The server keeps a copy of who has a `u` in the Book (`unread_waits`), so `readThread` (also every `room.here` heartbeat) writes to D1 only when there is a `u` to clear.
  - The rule's "something waits on you" is read in the same D1 statement as the upsert (the people with any other wait in the thread). A mention is read from `messages.refs` (the new message's refs when they are not stored yet). A message that is a card, an issue or call line, private, or for one person makes no `u`.
  - `u` waits come after the other waits in the capped `waits` list (60 rows), are not in the digest e-mail nor the MCP `pending` list, and are not a card on the Home desk. In the Inbox they join the thread's row like an answer (`reply`).
  - The glyph is `message-circle-01`. The dot of a thread that is not for you is `bg-muted-foreground` (it is not a number).
- Other options: Count `u` as its own action (+1). Read who has a wait in a separate query. Show `u` rows as their own Inbox cards.
- Risk: medium. One more D1 statement for each thread message (one batched upsert for all its readers).
- Undo: Revert the commit. Old `u` rows can be deleted with `DELETE FROM waits WHERE ref LIKE 'u%'`.
- Status: open

### 2026-12-04 · feat/search-open-pasted-link · A pasted room link is the search's one result

- Agent: Claude Fable 5.2
- Context: A link to a room or a thread of deco.chat, pasted in the search dialog (Cmd+K), was searched as text and showed "Nada nas conversas." The request was to open the place. It did not say what the row shows, what the other results do, or where the link is read.
- Decision:
  - A query that is only a link to a room of this app (on `APP_ORIGINS` or on the page's origin, with or without `https://`) gives one row, "Link", selected. Enter opens it with the same `navigate` as the other rows. The rooms are not searched for that text, so the empty text and the "some rooms" line do not show.
  - The link is read by the code that exists: `appLink` (`shared/inline/urls.ts`) says that the origin and the path are a room of the app, and `applicationRoute` (the router) reads the thread, the message, the file, the doc and the app. `shared/inline/urls.ts` did not change: it is in the CLI bundle, and a change there needs a version bump.
  - The row shows the room's name when the room is in your list, and the thread's title only when one of your waits has it. No request is made for a title. A room that is not in your list shows "Abrir este link" and the path, and still opens: the room's own access flow answers.
  - No new `track()` event: the row is a result of the search dialog, not a new surface.
- Other options: Show the link's row above the text results (the text search of a URL finds nothing and can show the error line). Ask the server for the room and thread titles (a new request for each paste). Accept a path without a host, `/b/<id>` (not asked).
- Risk: low. Text that is exactly a link to a room is no longer searched as text.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · feat/palette-recent-places · The search dialog starts with your last places

- Agent: Claude Fable 5.2
- Context: The request was for the search dialog (Cmd+K), with nothing typed, to list the last three threads on screen first, so that Cmd+K and Enter goes back to the place before, and again goes forward. A place is a thread of a room, a room's main, or a DM. The request did not say where the list is kept, where the titles come from, or what happens to a room that is not yours any more.
- Decision:
  - The list is in `web/features/navigation/recent.ts`, next to where you were in each room (`createRoomVisits`), in its own `localStorage` key for each account (`vb.places.<email>`), ten places. `enter` writes it, and `enter` is called from the one function that puts a thread on screen (`flushTarget` in `application/services.ts`). Thus each path counts: the rail, the sidebar, a link, search, back and forward. A suggestion's preview and the old call chat are not places, as for `last`.
  - The dialog reads the list when it opens and keeps the first three without the place on screen. They are the group "Recentes", before the rooms that the empty dialog lists, and the first one is selected. Text in the field takes the group away. A pasted link stays the one row.
  - A place keeps the room's title and the thread's title as they were when you were there. The row shows the room's name from `/api/me` when it has the room, else the kept one. It shows the kept thread title, "sala principal" for a room's main, nothing for a DM's main, and "Thread" for a thread with no title. No request is made for a title.
  - A room that is not in your list any more is not left out. It can be an archived room that you still read, and the room's own access flow answers when you open it.
  - Sign-out removes the list from the device (`forgetPlaces`), with the drafts, because it keeps titles. An expired session does not remove it.
  - No new `track()` event: the rows are results of the search dialog, not a new surface.
- Other options: Keep only ids and read the titles from the saved rooms in IndexedDB when the dialog opens (an async read on each Cmd+K). Make the list from `vb.visits` (it keeps one thread for each room, so two threads of one room cannot alternate). Leave out a room that `/api/me` does not list (this breaks the back and forth with an archived room). Keep the list on the server, for each account on all devices (not asked: the request is about this screen).
- Risk: low. A thread or a room that changed its name shows the old one until you open it again, for a room only when `/api/me` does not list it.
- Undo: Revert the commit. The `vb.places.<email>` keys stay in the browsers and nothing reads them.

### 2026-12-04 · fix/message-reference-links · A room message is `#m<id>`, never a bare `#<id>`

- Agent: Claude Fable 5.2
- Context: Agents named room messages as a bare `#1324`. It reads as a GitHub pull request and it is not a link. The owner approved three parts: the server stops writing that form, the agent rules forbid it, and the room links a bare `#m<id>`. The owner's hard condition: a bare `#<number>` is never a message link. Some details were not given.
- Decision:
  - `read_room` writes the replied message as `↩ in reply to #m<id>:` (it was `#<id>`), and the router cites a message as `#m<message id>`. The router's source line is shown in the room, so it is now a link there.
  - `untrusted` and `withQuote` moved from `src/book.ts` to the new `src/replyQuote.ts`. The text is the same but for the id. A test can import the new file (`src/book.ts` needs the Workers runtime).
  - A bare `#m<digits>` (1 to 15 digits) is a link also when the message is not in the loaded room. The room holds only a part of its messages, and the click loads the message, as `[text](#m<id>)` does. `#e<id>` is different: the room has all its threads, so an unknown id stays text.
  - The tooltip is the native `title`, as on `#e<id>`: the author and the first 120 characters of the text. It is read from the loaded room when the link is drawn (`messageHint`), not in the projection, so a new message does not project every mounted message again. It also shows on `[text](#m<id>)` links that have no title of their own. A deleted message and a message that is not loaded give no tooltip.
  - The `links-and-replies` rules are now also in `claude-plugin/commands/listen.md` (a new region, written by `scripts/agent-prompts.ts`).
  - No new `track()` event: the link is the existing message link.
- Other options: Link a bare `#m<id>` only when the message is loaded (most old messages would stay text). Put the tooltip in the projection (the session's key would need every message). Draw a chip with the avatar, as for a pasted link (a request for each link).
- Risk: low. Text such as `#m2` that is not a message id becomes a link that opens nothing. A bare `#123` is unchanged: a test asserts it.

### 2026-12-04 · feat/sidebar-thread-digit-shortcuts · Digits open the first rows of the room's inbox

- Agent: Claude Fable 5.2
- Context: The request: in a room, the first threads of the sidebar get a number, and Cmd+1 to Cmd+8 open them, in the order that the list shows now (it changes with Pra você, Todas and Done). It did not say where the number goes, when it shows, what a browser tab does, or what the search does.
- Decision:
  - The order is `view.rows` of `InboxList`, the list that the rows are drawn from (the open chip's rows, in `inboxOrder`). A row that fades out has no digit. Fewer than 8 rows: only those rows have a digit, and a higher digit does nothing (the key is not taken).
  - "Fixados" has no digit. It is a different block with pinned messages, files and apps, not thread rows. A pinned thread has its digit by its place in the list.
  - The inline search (`/`) has no digit and the keys do nothing there: its results are a different list, and its field has the focus.
  - The digit always shows (not only while the key is down). The request says that the rows have a number. A hint that comes and goes with ⌘ would blink on each ⌘C or ⌘Tab. It is a 16 px `kbd` on the corner of the avatar, in the look of the search dialog's `kbd`, so the title line keeps its time and the preview line its badge. The row's tooltip has a line with the keys ("Atalho: ⌘1, ⌃1"), and the row has `aria-keyshortcuts`.
  - Keys: ⌘1 to ⌘8 on a Mac, Ctrl+1 to Ctrl+8 elsewhere, by the physical key (`event.code`), without Shift or Alt. A browser tab keeps these keys for its own tabs and the page does not get them: they work in the installed app (PWA window, deco.chat app). On a Mac, ⌃1 to ⌃8 is a second binding, for a browser tab. Chrome and Safari do not use it, it types nothing in a field, and the app has no other shortcut on it. Outside a Mac there is no second binding: Alt with a digit changes tabs in Chrome and Firefox on Linux.
  - Computer only: the hint is `max-md:hidden` and the handler stops on `MOBILE_QUERY`. It also stops under an open dialog (the search dialog, a settings dialog) and when another handler took the key.
  - It works with the focus in the composer. The composer's shortcuts do not use a digit without Shift (⌘⇧9 is the quote).
  - No new `track()` event: the shortcut opens a thread as a click on its row does. It is not a new surface.
  - The key test (`digitRow`) is in `inbox.ts` with the rest of the inbox's pure code. The app has no shortcut registry: ⌘K and ⌥⌘B each have their own listener.
- Other options: Show the digit only while ⌘ is down. Put the digit at the end of the title line (it moves the time). Number the pinned items first. Use Alt with a digit as the second binding (on a Mac it types a character in the composer).
- Risk: low. On a Mac with the system shortcut "Switch to Desktop N" turned on (off by default), macOS takes ⌃ with a digit and the second binding does nothing. The menu of the deco.chat app (decocms/chat-desktop) was not checked for ⌘ with a digit.
- Undo: Revert the commit.

### 2026-12-04 · notif-unread-1 · "Unread for you" lives in the Book (`thread_reads.ping_id`); details the plan did not fix

- Agent: Claude Opus 5.5
- Context: Gimenes approved the plan "notificação = não lido": the room's `thread_reads` is the truth of what is unread for you (`ping_id`), and D1's `u<conversation>` row is its projection, written only when it changes. Some details of the implementation were not in the plan.
- Decision:
  - `ping_id` is written in the same pass as the old `unreadWaits` (after the room knows its members and the message's refs), not in the message insert. The upsert changes a row only when the person did not read past that message (`last_id < ping_id`), so a read that came first still wins.
  - The room writes its `u` rows to D1 through one queue (`Book.unreadD1`), in its own order. So a delete never runs before the insert that it reads, and `waits.last_id` (`DELETE … WHERE last_id <= upto`) also keeps a late delete from taking a newer row.
  - A task in review, your agent's question (`a`) or its block (`b`) that arrives sets `ping_id` to the newest message of the conversation, without the `last_id` condition, and not for a person who looks at it now. The `u` row's text is that action's text.
  - "Marcar como lida" on a room no longer dismisses the tasks in review (they stay, in "Pra fazer").
- Other options: Write `ping_id` in the insert (the members and refs are not known there without a D1 read). Make D1 writes order-free with `last_id` alone (a late insert after a delete can still leave a row; the open of the room corrects it).
- Risk: medium. If the Book and D1 disagree, the open of the room (`reconcileUnread`) deletes the extra `u` rows; a missing row comes back at the next change.
- Undo: Revert the commit, then run `DELETE FROM waits WHERE ref LIKE 'u%'` (the old code does not clear `u` rows of main, DMs or agents).
- Status: open

### 2026-12-04 · feat/sidebar-draft-indicator · An unsent draft marks its thread's row

- Agent: Claude Fable 5.2
- Context: The request: a thread in the sidebar with a draft written in its composer but not sent turns orange or yellow and shows an icon, so that a person finds their place. It did not say what the row shows, what a draft is, or what the open thread and the main thread do.
- Decision:
  - The row shows the draft in place of the last message, as WhatsApp does: the `pencil-01` icon and "Rascunho: <text>" ("Draft:"). Only the pencil and the label have the warning color. The title, the time, the badge and the progress bar do not change. The warning color is also the color of a stale thread's ring and of a status bar, but those are a ring and a bar: the pencil and the word are what say "draft". The row has no new background.
  - A draft is typed text (not only spaces), an app's quote, or a file in the composer. A reply with no text is not a draft. A draft with no text shows the name of its first quote or file.
  - The row of the open thread does not show its draft. Its composer is on screen with the text, and the row would change on each key.
  - The main thread has no row. On a computer the room's name is its entry, so the name shows the pencil (with the label "Rascunho não enviado") when the main thread has a draft and is not open. The phone's drawer has no entry for the main thread, so it shows nothing there. The narrow rail and the DM list show nothing.
  - A draft does not change the order of the rows or the "Pra você" chip.
  - The source is the composer's own draft store (`createComposerDrafts`, `localStorage`), with one new read: `unsent(account, room)`. An open composer answers for its thread, and the browser's copy answers for the others, so the marks are right after a reload. The sidebar reads it again on the store's `changes`. There is no second store and no server change.
  - `inbox.ts` did not change: the row gets the draft from `InboxList` as a prop.
  - No new `track()` event: the mark is a state of an existing row, not a new surface.
- Other options: Tint the whole row (it reads as a selected or hovered row, and as the stale color). Add the pencil next to the badge and keep the last message (the line has no space at 256 px, and the draft text is what helps a person find their place). Mark the open thread too. Sort the threads with a draft first (another pull request changes the order). Keep the drafts on the server for all devices (not asked).
- Risk: low. A draft typed in another tab of the same browser shows after the next change of a draft in this tab or a reload, because the store sends no event between tabs. Files are kept only in memory, so a draft with only files is not marked after a reload.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · fix/sidebar-digit-hint-hover · The inbox row's digit hint shows only on hover

- Agent: Claude Fable 5.2
- Context: The owner's feedback on the digits of the room's inbox: the keys are good, but the rows must not get permanent UI. At most, a row shows the Command key and its number while the pointer is on it. This entry replaces the "The digit always shows" item of the entry `2026-12-04 · feat/sidebar-thread-digit-shortcuts`. The feedback did not say where the hint goes, how it is written outside a Mac, or what keyboard focus does.
- Decision:
  - The hint stays on the corner of the avatar, in a box out of the flow (`absolute`, `pointer-events-none`). It is `opacity-0` at rest and `group-hover/row:opacity-100`, with no transition. Thus the row does not move and the time and the badge are not covered.
  - The text is the modifier and the digit: "⌘3" on a Mac and "Ctrl+3" elsewhere, as the search's "⌘K" and "Ctrl+K" (`shortcut.ts`). The ⌘ is the key's character in a `kbd`, as there, not an icon of the sprite.
  - Keyboard focus on a row does not show the hint. The hint is not a control, and the row's tooltip (it opens on focus too) has the line with the keys.
  - An open row menu does not show the hint by itself, although the row has the hover background then. Only the pointer on the row shows it.
  - A touch screen shows no hint: Tailwind applies `hover` only where the device can hover, and the hint is `max-md:hidden`.
  - The keys, the tooltip's line and `aria-keyshortcuts` do not change.
- Other options: Remove the hint and keep only the tooltip's line (the feedback permits a hint on hover, and it teaches the keys faster than a tooltip with a delay). Show the hint while the modifier is down (it blinks on each ⌘C). Put the hint at the end of the title line (it covers or moves the time).
- Risk: low. Outside a Mac, "Ctrl+3" is wider than the old digit and covers more of the avatar while the pointer is on the row.

### 2026-12-04 · notif-unread-2 · The number is the unread conversations; the badge has three states

- Agent: Claude Opus 5.5
- Context: The plan (PR 2) said that the number counts only `u` (1 for each conversation), that `m` leaves the number, and that the badge has three states (red number, bold, nothing). Some details were not given.
- Decision:
  - The badge shows the number also when it is 1 (no glyph for 1). Its tooltip and label say "Não lida pra você" / "{n} conversas não lidas pra você". The grey dot, the ring of a thread of yours and the unread pill are gone: a row is bold through its own `strong`.
  - The "Pra você" chip reads a mention from `refs.people`, as the server does. A message without `refs` (older than refs) still reads its `@handle` text.
  - The bold rule is one function, `unreadLine` in `shared/threadForYou.ts`, that the room and the replica both use. Because the replica is in the CLI bundle, the version goes up (1.10.63).
  - "Marcar como lida" on a room also hides, at once, every conversation of that room that has a number (from `counts`), not only the listed waits.
- Other options: A glyph for 1 (the plan says no glyph). Keep the regex for mentions (it differs from the server's rule).
- Risk: medium. The meaning of `/api/me` `counts` changes for the native clients (see the pull request).
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · notif-unread-3 · "Pra fazer" is a chip of the Inbox

- Agent: Claude Opus 5.5
- Context: The plan (PR 3) asked for a "Pra fazer" list in the Inbox with no number on the tray: a task in review (`t`), a question of your Claude (`a`, `b`) and a thread of yours that is ready or called about (`e`). It also said that the composer's "Marcar a thread como feita?" goes (D2).
- Decision:
  - "Pra fazer" is a chip after "Tudo" in the existing Inbox (`RoomInbox.svelte`), with its count inside the chip like the other chips. The rule is one function, `inboxToDo` in `roomInboxModel.ts`. No new list, route or store.
  - A task in review and a question of your Claude get "✓ Feito" in the row: the same `resolveLater` as "Resolver" (with Desfazer). A thread keeps "Marcar como feita".
  - The composer does not show the mark-done request any more. The now unused code in `ComposerAsk.svelte` goes in the cleanup pull request.
  - `track()`: the browser has no event path (see the entries above), so the server's `wait_resolved` event gets `kind` (the ref's letter). "✓ Feito" on `t`, `a` or `b` is the use of "Pra fazer".
- Other options: A separate page for "Pra fazer" (more UI). A number on the tray for it (the plan says no).
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · notif-unread-4 · Cleanup after "notification = unread"

- Agent: Claude Opus 5.5
- Context: The plan (PR 4) removes what the unread number made dead: `r` (the answer to a Home request), `ownAgentWait`, the badge's priority, `unread_waits`, and old `r` and agent `m` rows in D1.
- Decision:
  - `routedReply` and its `routed` table go. The Home's ask box still sends `routed: true`; the room ignores it. The answer in that conversation is unread for you (`u`) when the conversation is yours.
  - `ownAgentWait` goes: your agent's line is unread for you (`u`) in any conversation (PR 1).
  - The `ONCE` step `waits_notif_unread` deletes every `r` row and the `m` rows whose author is the person (the ones `ownAgentWait` made). The `m` of a mention or an ask stays: MCP `pending` and the e-mail still read it (D3).
  - The Book drops `unread_waits` after it moves its rows to `ping_id = -1`, in the same step. A rollback makes the table again, empty (the rollback in PR 1 deletes the `u` rows).
  - The composer's mark-done mode and its helpers (`offersMarkDone`, `threadLaunched`, "Ainda não" in the tab's session) go.
  - `withoutHidden` stays: the overlay hides a `u` wait when you write in its thread (`answeredBy`), and the counts must drop with it.
- Other options: Keep `routed` for a later use (nothing reads it).
- Risk: low.
- Undo: Revert the commit. The deleted `r` and agent `m` rows do not come back.
- Status: open

### 2026-12-04 · notif-unread-5 · The push and the app icon follow the red number

- Agent: Claude Opus 5.5
- Context: The plan (PR 5) asked that the app icon show the red number and that a push goes only when a conversation becomes unread for you, with one tag for each conversation.
- Decision:
  - The icon's number is `appBadgeCount` (`totalNeedsYou(countsOf(me))`), the same number as the tray and the window's title. Before, it was the length of the waits list.
  - `Book.pingUnread` sends the push to the people whose row changed (the `RETURNING` of the upsert), and only to them. A conversation that is already unread for you does not push again. Who looks at the conversation gets no change, so no push.
  - A message's push has the title it had (`notificationTitle`). Your agent's question and its block keep their titles ("❓ Seu agent pergunta", "⏸ …"), and push only when they make the conversation unread.
  - The pushes of `queueMentions` and `saveWaits` go (a mention pushes through its unread change; an ask `m` is not in the number). A task that arrives in review makes the conversation unread but does not push, as before. A call's push stays.
  - The tag is `vb-<room>-<conversation>`, so the device keeps one notification for each conversation. The 20 s limit for each person and room stays.
- Other options: A push for a task in review (it did not push before; a new push is a new feature).
- Risk: medium. Fewer pushes: a second message in a conversation that you did not read does not push.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · room-presence-lines · Presence lines: one per event, stops wait

- Agent: Claude Opus 5.5
- Context: Cecilia asked for a small system line in a room's chat when a person joins and when a person's agent starts or stops listening. Review asked for one line per event, never several events in one sentence.
- Decision:
  - Each event is its own @vibe message in main with tag `presence` and `quiet` (as the call line): no unread, no wake, no push. `read_room` marks it `presence: true`.
  - A stop waits 5 min (`OFF_GRACE`, the Book alarm) because the CLI hub reports a stop each time a listener exits to wake its Claude. A start of the same agent in that time cancels it, so an on, off, on flap shows the start once.
  - The text is in the room's language, as the call line. The agent's `@` is the full-width `＠`, so that the line mentions no agent.
  - Not in a DM. A listener that only goes stale (no stop from the hub) gets no "stopped" line.
- Other options: Draw the line in the app from structured data (each viewer's language). Fold events close together into one line (the first version; review rejected it).
- Risk: low.
- Undo: Revert the commit. The lines already posted stay as @vibe messages.
- Status: open

### 2026-12-04 · sidebar-recent-order · Room inbox: the latest message first, no pins

- Agent: Claude Opus 5.5
- Context: Gimenes (#9088) asked that the room sidebar orders threads like WhatsApp: the thread with the latest message on top, also when the message is your own. Until now `inboxOrder` put each thread that waits on you (`need`, which is also each thread with unread news since #932) on top, and only then the latest. A row's time used only the last loaded message, so a stale window from IndexedDB could keep a thread low.
- Decision:
  - All three chips (Pra você · Todas · Done) sort only by the latest interaction, newest first. A thread that waits on you is not pinned: its badge shows that it waits.
  - A row's time is the newest of: its last loaded message (from anyone: you, people, agents), the epic's `last` from the server, the epic's `created`, and your send that the room did not echo yet (`ComposerDrafts.sending`, from the outbox). A thread with no messages sorts by when it was made.
  - The pinned items (the pin button above the list) stay at the top, as before. The main thread is the room's name, not a row, so it does not move. The ⌘-digit hints follow the drawn order, as before (`view.rows`).
  - Not in the search results: they already sort by the same time.
- Other options: Keep the threads that wait on you on top. Sort Done by when it was done.
- Risk: low. Only the order of the rows changes.
- Undo: Revert the commit.

### 2026-12-04 · feat/sent-via · "Sent via": details the request did not give

- Agent: Claude Opus 5.5
- Context: The request fixed the field (`messages.sent_via`), its values and labels, the setting (`users.show_message_via`, `POST /api/me/message-via`) and a cached read in the `Book`. Some details were not given.
- Decision:
  - The `Book` keeps each author's setting for 30 seconds (`SENT_VIA_TTL_MS`, `Book.sentViaFor`). The `{t:"me"}` poke goes only to the `Person`, so no room gets it: after a change, a room can use the old value for 30 seconds. A send without an app reads nothing.
  - The read comes before the repeat check (`byClientId`, `agentRepeat`), so no wait comes between the check and the insert.
  - Each sandbox login (`me.sandbox`) is `studio`: Studio agents and freestyle.sh sandboxes have the same grant.
  - Only the agent tool `post` sends the app. The reminder line of `save_reminder`, `upload_file`, the upload link and the router's answers do not.
  - A post with only a poll (HTTP, or `poll.create`) has no app.
  - The web sends the app from the composer, the composer's asks, the HTTP post (Home), the Inbox answer and the answer to choices and cards. An MCP app's `deco_chat_post` and the call's Meet line do not: the person did not write them.
  - An agent's line shows its model ("via Decochat CLI · Claude Opus 5.5") only when its name above is its `agent_name`. Without it, the name already is the model. A part of the model that names deco.chat is dropped.
  - A message in a group (no name line) has no room for the text: the app goes in the tooltip of its hover time.
  - On a phone (below `md`), the app is its own line under the name and the time, without the dot. Next to the time, an agent's line (app and model) did not fit at 390 px and wrapped under the name with its dot first. On a computer the app stays next to the time, and a line that is too short cuts it with "…" (its tooltip has all of it).
- Other options: Poke each room of the person on a change (a call to each `Book`). Send the app from every `msg` of the web. Show the model on every agent line. Cut the line on a phone too (an agent's line showed only "via Decoch…").
- Risk: low.
- Undo: Revert the commit. The column `messages.sent_via` and `users.show_message_via` stay empty.
- Status: open

### 2026-12-04 · fix-foryou-mentions · "Pra você" reads every message of a thread, from the room open

- Agent: Claude Opus 5.5
- Context: Gimenes (#9090): threads where he was mentioned were not in "Pra você". A room open sends only the newest 5 messages of each thread that is not open (`roomWindow`). The app found "for you" (you wrote, you were mentioned, your agent wrote or reacted) only in the messages that it holds, so an older mention or line of yours was not there. The thread `a8cdeb28` mentions him in #6292 and #6445, and his agent wrote #6253; newer messages came after them.
- Decision:
  - The room open's state has `forYou`: for each open thread that is for you from all its messages, why (`wrote`, `mentioned`, `agent`). `Book.forYouThreads` reads it; SQL keeps only the lines that can count.
  - One reading of a thread's lines (`threadReasons` and `mentionedIn` in `shared/threadForYou.ts`) for the sidebar's rows, `forYouThreads` and the u wait (`unreadWaitTargets`).
  - The app joins `forYou` with what its loaded messages say. A new message after the open still counts from the messages, as before.
- Other options: Send more messages of each thread (a bigger room open). Make only the u wait count (a thread that you already read would leave "Pra você", which is not the rule).
- Risk: low. One more SQL read for each room open, on the messages of open threads only.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · fix/agent-id-display · The app shows every agent name by its id, and removed agents come in `roster_removed`

- Agent: Claude Opus 5.5
- Context: Gimenes renamed an agent (deco.chat room f94aedb83899, thread c9941b41). In one thread, some messages showed the old name and some the new one: the author line read the stored `messages.agent_name`. The approved model: an agent is its id everywhere, and the app maps the id to the current name, so a rename changes every place at once.
- Decision:
  - `rosterRoom` (`shared/callable.ts`) also gives each message's `agent_name` and each ack's and receipt's `name` from the roster by `agent_id`. Acks and receipts now carry `agent_id`, and `inRoster` matches by id first, so a rename keeps an agent's "doing". The stored name is only for rows with no id, or an id the roster does not know.
  - `GET /api/books/:id/agents` adds `roster_removed`: removed agents and the agents of past members, by id, with `removed: true`. The app resolves names with them but never shows them as agents of the room. They are a separate field, not rows of `roster`, because the native clients read `roster` as the live agents.
  - A rename or a removal pokes every member of the room (`pokeRoomAgents`), so every open tab reads the roster again. The inbox's last author and read_room's `agent_name` are read by id on the server.
- Other options: Rewrite `messages.agent_name` on rename (every place that stores a copy, such as replicas and native clients, would still be stale). Put removed rows in `roster` with a flag (an older client would list them as live agents).
- Risk: low. A projection of the room on each draw, which allocates only the rows whose name changed.
- Undo: Revert the commit.

### 2026-12-04 · feat/sent-via-default-on · "Sent via" on by default: how

- Agent: Claude Opus 5.5
- Context: The owner asked to make "Mostrar de onde envio minhas mensagens" (`users.show_message_via`) on by default, also for the people already there. Production's column has `DEFAULT 0`, and SQLite cannot change the default of a column.
- Decision:
  - Each `INSERT INTO users` (`src/index.ts`, `src/auth.ts`, `src/studioAvatar.ts`) sets `show_message_via = 1`. A test in `scripts/sent-via.test.ts` reads `src/` and fails when an insert does not. The `ALTER` says `DEFAULT 1` for a new database.
  - The people already there: a one-time migration in `ONCE` (`users_message_via_on`, `UPDATE users SET show_message_via = 1 WHERE show_message_via IS NOT 1`), marked done in `schema_v`. The owner accepted that a person who turned it off in the ~3 hours of "off by default" gets it on again.
  - Each read is "on unless 0", as `read_receipts`: the `me` answer (`src/services.ts`), the room's cached read (`Book.sentViaFor`, also with no users row) and the web (`AccountPanel`, a `me` without the field).
- Other options: A SQLite trigger that sets 1 after each insert (hidden, one more write). A new column `hide_message_via` (a new migration and two names for one setting).
- Risk: low.
- Undo: Revert the commit. The rows stay 1: to turn the setting off for everyone again, add a new `ONCE` step.
- Status: open

### 2026-12-04 · router-reply-own-agent · A reply to your agent wakes it by rule

- Agent: Claude Opus 5.5
- Context: Gimenes approved the options A1, B1, C1 and D1 (a reply of yours to your agent wakes it by rule; a reply that also @mentions a person stays with Jev; no thread-owner rule; an offline agent with no `resumes` reroutes as before; `recent` is one line per message). He did not say how to pass the facts to `rule()` or where the line format lives.
- Decision:
  - `RuleMsg` gets two booleans that `decideMessage` fills: `reply_own_agent` (from `addr.reply_agent` or `addr.reply_agent_id`) and `tags_people` (`peopleTagged`, the same list that `own()` reads). `rule()` stays free of text parsing, as it is for `to_own_agent`.
  - New `peopleTagged` and `recentLine` in `src/router-jev.ts`, next to `lastSpeaker` and `own()` that read them. `recentLine` collapses each newline (and the spaces around it) to one space. `src/book.ts` routerInput uses it, so the line format and its reader are in one file and the unit test covers both.
- Other options: Pass the text and the name to `rule()` (it would parse text, and `scripts/router-check.ts` would need text for each case). Keep the line format inline in `src/book.ts` (the test could not use the same code).
- Risk: low. A reply of yours to your agent now wakes it with no model. `recent` changes only for messages with newlines.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · fix/link-never-misses · Every message is linked in addMessage, with every name an agent had

- Agent: Claude Opus 5.5
- Context: After PR A (names by id), a plain `@tag` that linkText did not turn into a link still showed the old name or no chip: old full forms, the author's own short `@claude`, tags right after markdown (`**@ana**`), removed and sandbox agents, and writers that skipped linkText (live cards, thread origins, reminders, call transcripts, @vibe's posts, an accepted suggestion). Approved by Gimenes (deco.chat room f94aedb83899, thread c9941b41).
- Decision:
  - D1 `agent_names` (agent_id, book_id, owner, name): every name an agent had in a room. Seeded once from `room_agents`, written on rename (old and new).
  - linkText links the current and past full forms of every agent of the room (removed and sandbox agents too), and the author's own short `@<agent>`. A current name wins over another agent's old one; a person wins over an agent, as before.
  - `addMessage` runs linkText (`linkNow`) on every message, from the room as the Book last read it. The writers with no linkText of their own read it fresh just before (`linkContext`).
  - The tag grammar (`shared/refs/parse.ts`) also takes a tag after `*`, `~`, `"`, `'`, `“`, `|`, `>`, `[`, and after `_` when it opens italic. Never after a letter or digit, and never a mention link's own label.
- This changes one earlier rule: a person's bare `@revisor` to their own agent is now that agent (browser case `e` updated), as the approved plan says.
- Other options: Make `addMessage` async (more than 20 callers, many in sync paths).
- Risk: medium. If the Book has not read the room yet when a writer with no linkText posts, that message stays plain (the next read fixes later posts, and the backfill job fixes old ones).
- Undo: Revert the commit. The table can stay.
- Status: open

### 2026-12-04 · fix/display-current-names · Text that shows a mention reads it under the current name

- Agent: Claude Opus 5.5
- Context: A mention link's label is the name at the time it was posted. The readers that turned a link into plain words or kept it as markdown without the room's names showed that label after a rename (Gimenes, deco.chat room f94aedb83899, thread c9941b41).
- Decision: The reply quote (`quotes`, `withQuote`, `humanSince`), `books.last_text`, search snippets and read_room read each link through the room's names by id (`Book.namesNow`/`roomNames`, from the room as linkText last read it; removed and sandbox agents included). On the web, the reply snippet and a copy go through `copiedText`, which sets each link's label to the roster's current full form (`relabelLinks`). `scripts/message-text-check.ts` fails when one of these reads loses its names (`DISPLAY`). Push and e-mail keep the name at send time.
- Other options: Rewrite the stored labels on rename (every room's messages, and replicas that already hold them).
- Risk: low. If the Book has not read the room yet, a quote or last_text shows the stored label, as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · agent-rename-aware · A renamed agent is told once, by session

- Agent: Claude Opus 5.5
- Context: After a rename (`claude-2` to `claude`), an agent kept its old name from its context and left its own messages to "the other agent". The server also compared names: messages decided or claimed before the rename became `not_for_you` (Gimenes #9182, deco.chat room f94aedb83899, thread fcbe53e7). Gimenes approved the fix with the recommended options; he did not say where to keep the last name that an agent saw.
- Decision:
  - `read_room` (`not_for_you`, `claimed_by`) and the listen wake (`roleWake`, `shared/roles.ts` `wakes`) compare agent ids, not names. A claim from before ids (no `agent_id`) still goes by name. `to_agent` and `claimed_by` show the current names of those ids.
  - The last name that a session saw is a new column, `agent_reads.name_seen` (one `ALTER`, per connection and room). `read_room` gives `you_are.renamed_from` and a note when it differs from the current name, then writes the current name. `wait_for_messages` in one room returns a `renamed_from` entry (with `new_messages: 0`, so an older CLI still says the room) until that read. The rename route also calls `pokeListeners`.
  - A session that never read the room has no `name_seen`, so it gets no notice (a new session has no old name in its context).
- Other options: Use `agent_names` (it has every name, but no "seen" mark). Keep the mark in the Book's meta (the listen check would need a call to the Durable Object on each wait). A column on `room_agents` (one mark for each agent: a new session would be told about a rename it never saw).
- Risk: low. A failed `ALTER` makes `read_room` fail; the `ALTER` is the same kind as the others in `src/index.ts`.
- Undo: Revert the commit. The column can stay.

### 2026-12-04 · router-agent-to-agent · Agent posts: same rules, loop limit five

- Agent: claude-opus-5-5
- Context: Gimenes approved (#9195, #9197, #9200) that a post of a person's agent goes through the same routing as the person's message, that `from_your_human` covers the person's agents, and that the router stops after five agent posts in a row. He did not say how some cases behave.
- Decision:
  - An agent's post wakes another agent of its person only by the rule: an @name or a reply to that agent. It does not go to Jev, and the thread owner and "all agents" steps of `address()` do not apply to it. Otherwise each status post of an agent can wake the agent that owns the thread, which is the loop that the limit tries to stop.
  - A reply of an agent to its own post gets a `wake` row in `router_log` with an empty address: no agent wakes. A check for this case needs one more branch.
  - The count of agent posts reads the six messages before the post in its thread (the query that `recent` already uses). Each message that is not an agent post starts the count again: a person, @vibe and call speech.
  - The limit also applies to agents of other people that mention you.
  - `from_your_human` is `author === your human && kind !== "transcript" && agentKindOf(via) !== "router"`: speech in a call stays data, and so does the router's answer (posted as the person's agent with via "roteador · …", but written from room content). `not_for_you`, `to_agent` and `unread_from_your_human` still cover only the person's own messages. The agent rules tell an agent that a post of another agent of its human is for it only when it mentions it or replies to it.
- Other options: let agent posts with no @ go to Jev (cost, and Jev reads them as the person's requests); a new table for the count (not necessary).
- Risk: medium
- Undo: revert the pull request.
- Status: open

### 2026-12-05 · fix/presence-line-restarts · Start line only for an agent that was gone

- Agent: Claude Opus 5.5
- Context: In a busy room, agents posted "começou a ouvir" every 15 to 30 minutes. A Claude leaves `listen` to work on a message (or on the stalled-task nudge) and listens again after the work. Its Claude still lives, so the CLI hub sends no stop (the hub watches the Claude's pid, not the `listen` process). After 12 min without a heartbeat (`LISTEN_FRESH`), `markListening` saw each return as a new start and posted the line, with no stop to cancel. Also, `roleWake` read a presence line as a message with no address ("any"), so it woke every agent of a person with two or more agents in the room.
- Decision:
  - `markListening` still pokes the room's Pessoas after a gap of `LISTEN_FRESH`. It posts the start line only when the agent was gone (`startLine`, `shared/presenceLine.ts`): it has no heartbeat row in the room (it never listened there, or the hub's stop deleted the row), or its last heartbeat is 2 hours old or older (`GONE_AFTER`). A stop that is still in its 5-min grace cancels the start, as before.
  - 2 hours, not the 5-min stop grace: the gaps are work cycles of 15 to 30 min and more, and a short window does not hide them. The real "gone" signal is the stop (the Claude exited). `GONE_AFTER` is only the fallback for a machine that died without a stop.
  - `roleWake` skips presence lines.
  - The join line stays as it is: it is posted once, when a new member row is added.
  - The entry "Presence lines: one per event, stops wait" (2026-12-04) says that the hub reports a stop each time a listener exits. That is not correct when the hub finds the Claude process: the stop comes only when the Claude exits.
- Other options: Use the 5-min grace as the window (does not stop the 15 to 30 min cycles). Keep a state in the Book of the agents whose start line shows (needs a migration of the rooms' state, and still needs a fallback for a missing stop). Remove the start line.
- Risk: low. An agent that does not listen for less than 2 hours and comes back with no stop gets no line.
- Undo: Revert the commit.
- Status: open

### 2026-12-05 · feat/vibe-posts-off · @vibe posts nothing in rooms

- Agent: Claude Opus 5.5
- Context: The product owner asked to remove the @vibe bot, because it talks by itself in the room. He selected "no @vibe message in any room, reminders included". Then he kept one exception: the line that says somebody asked to join the room. After that he asked that calls still post in the room (the summary with the recording link, the recorder's notices and the transcript lines whose speaker is nobody in the call), but not as @vibe. He did not say how to switch it off, what to do with the work that only feeds the posts, what the reminder tools do now, or how a call's line shows.
- Decision:
  - One constant in code, `VIBE_POSTS = false` (`src/vibePosts.ts`). It is not a Wrangler variable or a Cloudflare setting. `VIBE_POSTS_ALWAYS` holds the kinds that post also while it is off: only `join_request`.
  - `Book.vibeSay(kind, …)` is the one writer of @vibe messages (author `ai`). Each @vibe post goes through it with its kind: presence lines, stale thread nudges, answer nudges, reminder files, the `report_issue` echo, the router's "I marked this thread as done", `vibePost` and the join request.
  - The call's own lines are not @vibe's: `Book.callNote` writes them, also while the switch is off. They are the recording's summary (with its model call), the recorder's time notice and failure notice, and a transcript line whose speaker is not one person of the call. They keep the author `ai`, with the tag `recorder` (`CALL_NOTE_TAG`, `shared/call.ts`). The web shows them with a phone and the name "Call" (`Message.svelte`, `messageAuthor`), and a reply quotes them as "Call". `read_room` gives `from: "call"`. A notification is titled "Call · <room>". A new author was simpler to show, but each check of `author === "ai"` (not a person: no unread for the author, no mention, the router skips it, the thread owner, the stale nudges, the room's "talked about" count) would then take it as a person. The tag `call` was also possible, but `call` already means the call's line in main (`CallLine`): no unread wait, and a different view. That would change the summary's unread and its view.
  - A test fails if an `addMessage(…, "ai", …)` is added outside `vibeSay` and `callNote`.
  - The sweeps that only post do not run while it is off: `fireReminders`, `nudgeStale`, `nudgeUnanswered`, `presenceLine` (no stop is held for later), and the `report_issue` echo in `src/agent.ts` (its D1 member read and the room call).
  - Reminders: the rows stay as they are and set no alarm. All reminders pause, also the old `set_reminder` rows that post as their owner, because the owner said "reminders included". When the switch is on again, a run late by more than 1 hour (`REMINDER_LATE_MS`) is skipped and only the next run is set. Thus the missed runs do not post at once. This also applies to an alarm that comes late for another cause.
  - `save_reminder` still saves the file and reads its schedule. Its result has `paused: true` and a note that tells the agent to tell its human. It does not post its "next run" line. `list_reminders` has the same note. The Lembretes tab does not change (no UI change in this pull request).
  - The agent rules (housekeeper block) say that @vibe does not post now, except the join line, and that reminders are paused.
  - Not changed: `pending`, `vibe_notes` and `doc_notes` grading, the join requests in Pessoas (from D1 `access_requests`, not from the line), the `report_issue` event, push and mail for other messages, and the old @vibe messages. The first message of a thread that nobody made (`Book.threadOrigin`, for example the guide room's chapters) still has the author `ai`: it is the thread's start, not a post.
- Other options: A Wrangler variable (a deploy configuration change, needs a human). Delete the @vibe code (harder to undo). Gate only `addMessage` (every caller expects a message back). Make `save_reminder` refuse (an agent would retry, and the reminder is lost when posts are on again). Keep the old `set_reminder` rows running (they are reminders too).
- Risk: medium. People who depend on reminders or the stale nudges lose them without a notice in the UI. The room's last line on the home and in the inbox, room search, and the native clients still read the author `ai` as @vibe for a call's line, because they do not read the tag.
- Undo: Set `VIBE_POSTS` to `true` in `src/vibePosts.ts`, change the housekeeper block in `shared/agentRules.ts` back and run `bun scripts/agent-prompts.ts`. To keep one kind on, add it to `VIBE_POSTS_ALWAYS`. To show a call's lines as @vibe again, remove `isCallNote` from `messageAuthor`, `Message.svelte`, `notificationFrom` and `read_room`.
- Status: open

### 2026-12-06 · fix/codex-hooks-stable-trust · Codex runs the hooks from its user hooks file

- Agent: claude-opus-5-5
- Context: Codex trusts plugin hooks by the hash of the plugin's contents. Each release asked for a review again, and until then every deco-chat hook failed ("plugin contents changed; hook approval required").
- Decision:
  - `claude-plugin/.codex-plugin/plugin.json` gives Codex an empty `hooks` object. Codex reads `.codex-plugin` before `.claude-plugin`, so it loads no plugin hooks. Claude Code does not read that file. `bun run bump` writes its version.
  - The CLI writes the hooks into `~/.codex/hooks.json` as `deco-chat hook <name>`. It writes them when the runner sets up Codex, and on each CLI run when Codex has the plugin in its cache. It keeps the person's hooks at their positions and adds its own at the end of each event. It never writes trust into `config.toml`.
  - `deco-chat hook <name>` runs the script of the newest plugin copy in the Codex cache, else in the Claude Code cache. It does not ship its own copy of the scripts. Without a copy it does nothing.
  - The command names a hook (`permission`, `question`), not an event: `PermissionRequest` has two hooks.
  - Codex gets no `Notification` hook: Codex has no such event.
- Other options: Ship the scripts inside the CLI (more code, two copies of the scripts). Write `trusted_hash` into `config.toml` (it bypasses the review). Put the empty `hooks` in `.claude-plugin/plugin.json` (Claude Code reads that field too).
- Risk: medium. A person who has the plugin in Codex but never runs the CLI gets no hooks until the CLI runs once. Codex asks to review the six hooks once after the change.
- Undo: Delete `claude-plugin/.codex-plugin/`, `cli/codexHooks.ts` and its calls in `cli/deco-chat.ts`. Remove the `deco-chat hook` entries from `~/.codex/hooks.json`.
- Status: open

### 2026-12-06 · fix/agent-opening-client-name · The foot names the client it opens

- Agent: claude-opus-5-5
- Context: The room's "Seu agent" foot said "Abrindo o Claude Code…" also when it opened a Codex agent. The panel "Agents" also said "Claude Code no seu computador".
- Decision:
  - The foot reads the kind of the rows that are on and not listening yet (`callableOf`, `kind`). When they all have one known kind, it shows its name ("Abrindo o Codex…"). Else it shows "Abrindo seu agent…" / "Opening your agent…".
  - The neutral text says "seu agent", as the other Portuguese text in this panel, not "o agente".
  - `local`, `localHelp` and `openingHelp` say "agent" instead of "Claude Code": they are for all your agents, not for one kind.
- Other options: Use the kind of the first agent only (wrong when two kinds open). Read the online state of each row too (more code; a mixed list only gives the neutral text).
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-04 · feat/favorite-channels · Stars wait for the room list

- Agent: gpt-6.2-sol
- Context: A star could disappear between the write response and the new room list. Stars set close together could show in room-list order.
- Decision: The browser keeps each change until the room list confirms it. The browser uses the next time for a new star. The server assigns a time greater than the last star for that person and keeps the time of a repeated star. The search results use a grid so that a room link and its star have separate cells.
- Other options: Load the room list before drawing the change. That would delay the star until the network answers.
- Risk: low.
- Undo: Revert this commit.

### 2026-12-06 · feat/doc-nudges · The epic document is the living summary, and the room document has dashboards

- Agent: claude-opus-5-5
- Context: Some people found the epic documents not useful. The default rules told the agent to write the document only for a question. A work epic kept the seed: a goal and an empty "Contexto" and "Decisões". The `update_doc` description said "keep what's there", so agents appended. The owner also wants each room document to show the live operational dashboards of the product.
- Decision:
  - `epicDocSeed` (`src/book.ts`) and the web fallback write only the title and the goal. The empty "Contexto" and "Decisões" sections are gone. Old documents keep them.
  - `answer-in-doc` (it goes with each `read_room` as `how_to_answer`) says that the document of each epic, a question or work, is the living summary: the result or current state first, then decisions, then open questions. A report, a research, a plan or a text is the deliverable in the document. The agent rewrites it after each turn that changes the result. No empty sections, no repeat of the chat.
  - Under the title, each epic document has a `**Agora:**` paragraph (`**Now:**` in English): 2-4 lines about what is done now and what waits on whom. The agent rewrites it after each turn that changes something. It is a bold paragraph, not a `##` heading, so that the `## Tarefas` placement does not change.
  - The document is for people who follow the work. Agent notes, logs, long technical dumps and scratch text stay out of it.
  - `request-loop`, step 5 of `listen.md` and the `update_doc` description say the same in one line.
  - `doc-apps` and `new-room` say that the room document starts with what the product is and its operational dashboards (room apps). When there is none, the agent proposes 1-3 and makes them after its human agrees. The apps get no tokens and make no server calls into the tools of a person (rule 1).
  - The "Claude is writing" placeholder (`DocumentPreview.svelte`) also knows the new seed.
- Other options: A new rule block for the living document (one more block on each turn; `answer-in-doc` already goes with each read). Keep the empty sections and only change the text (the empty template stays the first thing that people see).
- Risk: low. Agents rewrite documents more often. `doc-history` keeps each version.
- Undo: Revert the commit, then run `bun scripts/agent-prompts.ts`.
- Status: open

### 2026-12-07 · fix/mention-render-edit-autocomplete · Plain @tags of members are chips; the editor has the @ list

- Agent: Claude Opus 5.5
- Context: Cecilia (deco.chat room f94aedb83899, thread 9e8ac7f6): in a sent message, `@pamela` and `@camudo` were plain text and `@valls` was a chip. The server links a member only when the member has a `users.uid`, so the stored text had one link and two plain tags. The web reads a message with a link as "exact" (PR 3) and showed only its links as chips. The server reads all three as mentions and notifies them. She also asked for the composer's @ list in the editor of a sent message.
- Decision:
  - A message with links and no stored refs shows a plain `@tag` that names a member as a chip, by the same rule as the server (`mentionWho`). A message with stored refs is still read only by its refs. `@vibe` is not a chip in a message with links. Agents are still chips only by link or refs.
  - The editor of a sent message shows the composer's @ list (`mentionPicks`) with the same rows (`MentionOptions.svelte`, taken out of `ComposerForm.svelte`, so that both use one component). A pick inserts the plain `@handle`, because the editor is a plain textarea that shows mention links as `@names`. The server links it on save, as before, now with the author (as `addMessage` does), so the author's short `@<agent>` links too. The editor has no "Convidar" rows (an edit does not bring people into the room) and no purple tint.
  - An edit notifies the people that it adds (Cecilia decided this): `changeMessage` reads who the text mentioned before and after (`refsOf`). Each person who is new (and is not the author) gets the conversation unread with a push, also when they had read past the message (`pingUnread` with `action`), and the mention mail (`mail_q`, sent only if they have not read it by then). A person who was mentioned before gets nothing again. An `@room` that the edit adds counts as a mention of each member.
  - An agent that an edit adds is not woken. A listener reads only messages newer than its cursor, and the edited message is older. Wake by edit needs a change in the delivery to agents.
- Other options: Give a uid to each member that has none (a data fix, not product code). Use `ChatField` in the editor (chips while you edit, but a larger change). Notify again everyone that the edited text mentions.
- Risk: low. A plain tag that names a member was already a mention for the server; only the web view changes. An edit that adds a person now sends them a push and can send a mail.
- Undo: Revert the commit.
- Status: open

### 2026-12-07 · chore/purge-deco-chat · The old product name is purged

- Agent: claude-opus-5-5
- Context: Gimenes, deco.chat thread "Tirar o nome deco-chat do código" (2026-12-07): "remove everything, even old aliases". The repository still accepted the old name in the CLI, the plugins, the scripts, the Worker and the browser.
- Decision:
  - Every alias is removed: the old command and npm package, the stub plugin and its marketplace entry, the old marketplace name, `~/.deco-chat`, the `.deco-chat` room file and the old room link, `DECO_CHAT_<X>`, the `x-deco-chat-*` headers and `X-Deco-Chat-Identity`, the `deco_chat_<x>` room tools, the old app keys and `window.deco-chat`. The legacy modules of the CLI, the browser and the plugins are deleted.
  - `publish-cli.yml` no longer publishes the old npm package.
  - The server keeps its generic update notice. An old CLI or plugin is told to update.
  - The old name stays only in stored production data: the HKDF salts, the old OAuth client names and agent-id client part, the default title of old rooms, and the e-mail domain of old test people. `check:legacy-names` keeps it out of everything else.
  - `legacy_use` now counts only the deprecated routes.
  - Use at purge time (`bun scripts/legacy-report.ts`, week 2026-W49, people): `plugin_alias` 26, `marketplace` 18, `cli_room_file` 13, `app_tool` 11, `header` and `cli_old` pre-1.8.1 3, `cli_env` 1.
- Other options: Wait until the report shows no use for some weeks (the plan in `docs/workflow.md`). The human chose to purge now.
- Risk: medium. Old installs, old room files, old embeds and apps in saved messages and MCP servers that read only the old identity header stop working until they update.
- Undo: Revert the commit.
- Status: open

### 2026-12-07 · feat/webhook-server · Incoming webhooks are bots that post the way agents post

- Agent: claude-sonnet-5-5
- Context: Jonas and Gimenes decided on a Discord-style incoming webhook for each thread (room f94aedb83899, thread 891040c5). The first version posted by its own path (`hookPost`, `agent_kind: "webhook"`, no agent row). Gimenes' review: the webhook is not a bot, so it needs special cases; make the hook a bot that reuses post and react.
- Decision:
  - Making a hook makes a real agent: `agents` + `room_agents`, kind `webhook`, no machine, switch off, @name = the webhook name as a slug. No change in `createRoomAgent` (its `machine` was nullable); `addAgent` is not used because it needs a machine and a machine kind. `WEBHOOK_KIND` is in `shared/webhookBot.ts`, outside `AGENT_KINDS` (and outside the CLI bundle).
  - The owner of each webhook bot is a synthetic email of its own, `hook-<hookId>@webhook.invalid` (`webhookBotEmail`, `shared/webhookBot.ts`; Jonas and Gimenes, replacing the first design that used the creator's email; Gimenes: one per hook and no special rules). Gimenes suggested a `decocms.com` domain; the codebase already has the convention for a non-person identity, the call recorder at `call-recorder.invalid` (`shared/call.ts`), and a real domain could receive mail or be signed in as. `.invalid` cannot. The creator stays in `thread_hooks.created_by`, for audit and for who may manage.
  - What keeps it from being a person: it is in no room's `members`, so the people list, the agents pane (a person's own agents, joined to members), mention mail, the digest, push, DMs and the agent wake never reach it. No guard was added for this. Mechanisms keyed on an email (unique (email, room, name), the streak, `gone`) work on it unchanged.
  - `from_your_human`: no rule. The line is under no human's email, so it is never theirs (the creator's agents included), and the router skips it for everyone. The `agent_kind !== "webhook"` rule in `src/book.ts` and `cli/replicaRead.ts` is removed. No file the CLI ships changes, so no version bump.
  - The agent streak (`agentStreak`: 6 in a row in 10 minutes, two authors) and the router's `AGENT_RUN` count a hook's lines as one more agent's, and the streak pause also applies to a webhook's own post. Gimenes decided this is a feature: a flood of automated lines with no person speaking pauses the agents in that thread until a person writes. No exemption for webhooks.
  - `thread_hooks` only links hook -> thread -> bot (`agent_id` FK) and keeps the sealed token, its SHA-256, `created_by`, `created_at`, `last_used_at`, `revoked_at`, the display `name` and the picture version.
  - The post goes through `Book.agentPost` with the bot's `agent_id`, `agentName` and `agentKind`. `hookPost` is gone. agentPost got one argument, `quiet`: the line is stored quiet (no unread, push, mail, wake) and nothing after the insert runs (busy mark, stats, events, classify wake). Mentions stay inert (zero-width space on each `@`).
  - Revoke = the bot leaves the room (`removeAgent` as its owner, soft delete) and the hook is marked revoked. A bot removed in the agents pane kills the hook (404). A deleted thread is 410.
  - Lifecycle: the hook lives with its bot. The bot is owned by no person, so a creator who leaves the room takes nothing with them: the hook keeps working until a member revokes it. Any member sees, renames, rotates and revokes every hook of the thread (like Discord's channel webhooks). We accept both.
  - The name and the picture: `PATCH .../hooks/:hookId {name}` and `PUT|DELETE .../hooks/:hookId/avatar`. The picture is PNG, JPEG or WebP (no SVG; the first bytes must match), up to 256 KB, stored in R2 `hook-avatars/<room>/<agent_id>` (the room icon's pattern) and served to members at `/api/books/:id/hook-avatar/:agent_id`, revalidated (`no-cache`) because a line carries the `agent_id` and not the picture's version. No external URL is ever fetched. The line needs no new field: `agent_id`, `agent_name` and `agent_kind` are enough.
  - Same as before: D1 for the lookup; `AGENT_LIMIT` with key `hook:<id>`; 16 KB; `findSecret`; 404 with one body; `Referrer-Policy: no-referrer`; at most 10 hooks for a thread; `vibe` and `ai` are reserved.
  - Token storage: the token is stored reversibly (sealed), an exception to AGENTS.md rule 1 ("Do not add token storage"). Jonas (the human owner) decided on 2026-12-07 that merging does not need Guilherme's OK, and Jonas and Gimenes approved keeping the URL visible to members, like Discord. Guilherme's review is welcome after the merge. The fallback stays: if he objects, drop `enc`/`iv` and show the URL once at create and rotate (hash only).
  - The token is in the URL, so Workers logs (observability is on) will show it. The `Authorization: Bearer` form on `POST /hooks/<id>` avoids that; the token is the last part of the path.
- Other options: Keep `hookPost` (a second write path, and `from_your_human` and the badge special-cased). The creator's email as the bot's owner (first design: needed a `from_your_human` rule in the CLI too). Only a hash of the token (a lost URL could not be seen again). Revoke a hook when its creator leaves (needs a hook into `removeMember`).
- Risk: medium. The sealed token in D1 is a secret a D1 leak shows (it needs `SESSION_SECRET` too). The public route takes writes from any caller that has a token. The bot's owner is in `agents` and `room_agents` but in no `members`: code that assumes an agent's owner is a member sees an absent member (refs mark the bot `gone`, which only affects `@` links, and mentions are inert).
- Undo: Revert the commit. Drop the table `thread_hooks`; its bots stay as removed rows.
- Status: accepted (the sealed token: Jonas and Gimenes, 2026-12-07; Guilherme's review welcome after the merge)

### 2026-12-07 · feat/webhook-ui · Webhooks open from the thread's menu, in a dialog

- Agent: claude-sonnet-5-5
- Context: Per-thread incoming webhooks need a place in the UI. There is no thread settings pane. The panes (`paneIcons.ts`) belong to the room, and the epic bar holds only the status pill (a test says so).
- Decision:
  - A "Webhooks" item in the thread row's menu (`ThreadMenu`, a secondary action) opens `HooksDialog` (`web/features/hooks/`), a `TitledDialog`. It reuses `PaneEmpty`, `ConfirmDialog`, `Field`, `Input`, `Button`, `IconButton`, `Badge` and `Alert`. The dialog title does the job of `PaneHeader`.
  - "Novo webhook" makes the webhook at once with the name "Webhook" ("Webhook 2"… when taken in the thread) and opens its card (Discord's flow); there is no upfront form. The default face is one `HookAvatar` tile (the link icon on the primary color), used in the dialog and as the chat's fallback.
  - A webhook message uses the bot's picture (`/api/books/<room>/hook-avatar/<agent_id>`), else the default `HookAvatar` tile (the link icon on the primary color), and a muted "Webhook" badge (same style as "transcrição"). The sprite has no robot icon, and an icon must come from the sprite.
  - The marker is `isWebhook()` in `web/features/chat/model.ts`: `agent_kind === "webhook"` (the schema field is `agent_kind`). One line to change.
  - The calls are in `web/features/hooks/api.ts` through the typed Hono client and the shared `Hook` schema. Only the avatar upload sends raw bytes (with its own content-type). `fake.ts` stands in for the server in tests and screens.
  - The webhook's bot is left out of the typed `@` forms (`rosterAgents`) and of the composer's candidate lists (`room-scope/controller.ts`, `TaskWorkspace.svelte`): it cannot be called. The agents pane needs no change: the server's `mine` list drops kinds outside `AGENT_KINDS`.
  - The thread menu exists only for threads (epics), so the room's main thread has no webhooks in this change.
- Other options: A new `DocumentPane` "webhooks" (touches the pane list, the geometry, the router and the toolbar for each pane view, and it is room-level, not thread-level). A button in the epic bar (breaks the "only the status pill" rule that a test keeps).
- Risk: low. The menu entry is easy to miss, and it is not on the main thread.
- Undo: Revert the commit.
- Status: open

### 2026-12-07 · fix/pinned-app-popover · The live pin window goes to body

- Agent: claude-opus-5-5
- Context: The live pin's window (`LiveFrame`, `position: fixed`) is drawn inside the "Fixados" slide of the room sidebar. The slide has a `translate`, so it is the containing block of the window, and the sidebar's `overflow-hidden` clips the window to the sidebar column. On a wide window, the left part of the window was cut off. The report said that the pin was a room app, but a pinned room app (`kind: "app"`) opens in the apps pane through `onopenapp`. The only floating window from a pin is `LiveFrame`.
- Decision: Portal `LiveFrame` to `<body>` (the bits-ui `Portal`), so it is fixed to the viewport again on desktop and phones (the phone drawer also moves its content). The slide keeps its motion. A DOM test checks that the window is a child of `<body>` and that a pinned app calls `onopenapp` and opens no window.
- Other options: Remove the `translate` from the slide (the slide loses part of its motion, and the phone drawer has the same problem). Open a live pin that points to a room app in the apps pane (a guess about the URL; no data showed that shape).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-07 · fix/move-message-visible · A moved message leaves a quiet presence line

- Agent: Claude Opus 5.5
- Context: Gui's agent moved two of his messages from main into an older thread with `move_message`, and nothing in the room showed it (thread d7191809). Gui approved "every move leaves a visible trace" and asked to reuse the presence line if it fits. He did not say who writes the line, how it links the message, or how it behaves while @vibe's posts are off.
- Decision:
  - The line is a presence line (tag `presence`, author `ai`, quiet) written by `Book.vibeSay` with a new kind `move`. `move` is in `VIBE_POSTS_ALWAYS`, so the line posts while `VIBE_POSTS` is `false`. The row shows no @vibe name or avatar.
  - The line goes in the thread that the message left. Its `reply_to` is the moved message, so the app shows a "ver mensagem" / "see message" link that goes to it in its new thread. A move to the same thread, or a move that fails, writes no line.
  - A move line does not fold with other presence lines (the folded row has no link).
  - No "movida de <origin>" mark on the moved message (it was optional).
  - Only `move_message` moves a message, and only an agent calls it, so the text always names the agent ("＠claude de Ana").
  - `track("message_moved")` on each move.
- Other options: a line written as the agent's own message (it wakes listeners and counts as unread); a new message tag (more code in the app for the same row).
- Risk: low
- Undo: remove `move` from `VIBE_POSTS_ALWAYS`, or remove the `vibeSay("move", …)` call in `Book.agentEdit` `move_message`.
- Status: open

### 2026-12-07 · fix/auto-approve-no-message · "Aprovar tudo" stores no message for an approval

- Agent: claude-opus-5-5
- Context: Dex: with "Aprovar tudo" on, each approved permission was still a line "⏸ Seu Claude pede permissão: …" in the DM. A browser task made dozens of them in minutes. He asked for no chat message, "at most a collapsed record, or a log outside the feed". This replaces the closed record of fix/approve-all-silent (above).
- Decision:
  - `Book.agentPost` stores no message for a permission ask that "Aprovar tudo" approved. It only does what any agent post does for the work: a blocked ack goes back to doing, a doing ack stays live, and the room shows ✻.
  - The answer is `{ ok: true, id: AUTO_APPROVED_ID, auto_approved: true }` (`src/privateAsk.ts`, `-1`, never a real message). `permission.sh` 1.10.14 and later allows at once. An older hook calls `permission_wait` with that id: it answers `allow` while the setting is on, and `closeAsk` finds no message.
  - The only trace is the analytics event `permission_auto_approved` (`at: "post"`). No new interface.
  - The server decides, so every plugin version and every app (web, Android, iOS) gets the change. The hook is not changed, so no release is necessary. Its comment still says "a quiet closed record": correct it with the next change to the plugin.
  - Unchanged: an ask that the server could not approve at the post goes out as the usual ask, with push, chime and user center row. Then `permission_wait` closes it as approved (`closed: "auto"`), and the app shows it as before. Records stored before this change stay in the rooms.
- Other options: keep the row and hide it from every read (state, pages, live sync, search, `read_room`), which is many paths for one row that nobody reads; hide `closed: "auto"` rows only in the web app (Android and iOS still show them, and it also hides the asks that failed to auto-approve); a collapsed line in the chat (new interface, and each other app must draw it too).
- Risk: low. It changes only the asks of a person who turned the setting on. That person can no longer see in the room which tools ran without a question.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/send-monitoring · Send metrics come from the browser

- Agent: claude-opus-5-5
- Context: Sends were slow and many showed "Tentar de novo". The request asked for send monitoring, then said that the browser is the main source: a request can fail before it reaches the Worker or the `Book`. It did not say how to store the records, how to count a bad send, or how to post the alert.
- Decision:
  - The browser keeps one record for each send (`web/features/composer/sendMetrics.ts`): context at submit, the first command's answer and its time, the time to the room's copy, the attempts, the retry clicks and the outcome. It sends a new copy of the record at each end of a phase. Each copy has a higher `v`, and the reports keep the newest copy (`shared/sendMetrics.ts`). One D1 `send` event for each copy.
  - The records stay in localStorage until the server takes them. They go by the typed client, and by `navigator.sendBeacon` when the page is hidden. The beacon posts `text/plain` (a JSON Blob is not CORS-safelisted), so `POST /api/metrics/sends` also reads a `text/plain` body with the same schema. The beacon is the only call outside `hc`; it takes its URL from `hc`'s `$url()`.
  - A bad send: the command did not answer (lost, or still pending at the newest copy), or it answered but the copy came after `CONFIRM_MS`, or it was sent more than once. A copy within `CONFIRM_MS` clears the command's trouble. A refusal by the room is counted apart (it is not slowness). For the metrics, `offline` (no socket, no answer from the Worker) is a lost command, though the composer treats it as not sent.
  - The record has the room id, as the `message` event has. No message text.
  - The HTTP path keeps the transport's reason (`network`, `http 502`) in a `transport` field of its answer. `CommandOutcome` in `shared/commands.ts` does not change, because that file is in the CLI bundle.
  - Server: `bookStub` times each `Book` call from the Worker, and `Book.alarm` times itself. A call of 3 s or more is one `console.warn` line, `{"event":"slow_book_call","method","ms"}`, with no room id. No D1 counter.
  - Alert: not posted. `report_issue` lands through `vibeSay("issue")`, which is off while `VIBE_POSTS` is `false`. A new kind in `VIBE_POSTS_ALWAYS` puts an automated @vibe line back in a room. A 15-minute schedule needs a cron in `wrangler.jsonc` (stop and ask). The infra monitor has `send_last15` and `send_alert` (the threshold, tested), so a reminder or a follow-up can read it.
- Other options: one event for each phase (more rows, and the reports join them); count on the server only (it does not see a request that never arrived); a `Proxy` inside the `Book` (the run inside the object, not the wait for it).
- Risk: low. The records add one D1 row for each send, and a few more for a bad send.
- Undo: revert the commit. To stop only the records, pass `noSendRecorder` in `web/features/application/roomResources.ts`.

### 2026-12-08 · fix/presence-react-spacing · Runs keep the line rhythm, one row under

- Agent: claude-opus-5-5
- Context: Gimenes: the seen faces under a message sit on the next message, and the reaction chips are too far from their message. Then: "two messages in a row should have the spacing of a normal line height of the text; the react and the presence should be aligned vertically."
- Decision:
  - A follow-up in a run has `pt-0` (was `pt-1.5`): its first line comes one line height (24px) after the last line of the message before it, like a new line of the same message.
  - What sits under a message is one 24px row, right under the text (the body drops its `space-y` margin before it): chips on the left, faces on the right, on one middle line. Faces alone use the same row, right-aligned. Before, faces alone hung with no height in the gap and touched the next message.
  - Under attachments (`[data-message-attachments]`) or an interactive body (`[data-interactive-state]`: choices, cards, polls, permission asks), the row keeps `mt-2`.
  - The next message's hover bar (`z-10`, later in the DOM) is drawn over the faces. This did not change. `bun run screens -- --spacing` checks it.
- Other options: keep the faces absolute and only add space when the next message is a reply (the overlap stays for a plain next message); pull the faces up into the last line's leading (closer to the text, but not on the chips' middle line).
- Risk: low. A message with only faces under it is 24px taller than before, the height of the row.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · perf/composer-sidebar-lag · The room's thread list does not hear each key of the composer

- Agent: claude-opus-5-5
- Context: In a big room (about 620 threads), each key in the composer took about 80 ms. Each change of a draft woke the room sidebar, which made new `unsent` and `sending` Maps. The inbox then built all its rows again, and each row read the device's locale twice (a new `Intl.DateTimeFormat` for each read).
- Decision:
  - `composer/drafts.ts` has two new stores: `unsentChanges` and `sendingChanges`. `Sidebar.svelte` reads `unsent` again on `unsentChanges` and on a change of the open thread, and `sending` only on `sendingChanges`. `changes` (each change) stays for the orphan drafts.
  - A draft with a composer on screen (`attachFocus`) tells only that it starts or ends. Its thread is the open thread, whose row does not show its draft. When its composer goes (you open another thread), the list reads its text again. A draft with no composer on screen (a forward, an app's prompt) tells each change of its line.
  - `unsent` and `sending` give the same Map while nothing in it changed.
  - `deviceLocale()` reads the locale once. `localTimes` reads it only for a text with " UTC".
- Other options: Keep each change and compare the Maps in the sidebar (each key still reads all the stored drafts). Mask the open thread's text in `unsent`.
- Risk: low. If two composers of one room are on screen at once, the row of the one that is not the open thread shows its first letter until that composer goes. Drafts written in another tab were never live in the list; the list now reads them again when you change thread, not on each key.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · perf/cheap-rail-cube · The rail cube turns as a compositor animation

- Agent: claude-opus-5-5
- Context: The rail cube drew each frame with WebGL in `requestAnimationFrame` (about 115 a second) while an agent worked, which is almost always. Each frame made Chrome check the about 620 `content-visibility: auto` rows of the sidebar again: in a 14 s trace of a big room, 3.8 s of that check and 3.7 s of Commit, 0.2 s idle. It helps to crash the tab ("Aw, Snap").
- Decision:
  - The cube's turn is drawn once into a strip: 96 frames of one turn (16 frames a second at one turn every 6 s), side by side on one 2D canvas. Frame 0 (the rest pose) is drawn at mount, the others the first time it turns, and all of them again when the theme changes.
  - A Web Animations transform (`translateX`, `steps(96)`) moves the strip in a 48px box with `overflow-hidden`, `isolate`, `[contain:strict]`, and `will-change-transform` on the strip. The compositor runs it, so no frame wakes the main thread.
  - It pauses while the tab is hidden (`visibilitychange`). Reduced motion never starts it. Stopping still finishes the turn it is in (the last iteration) and rests on frame 0.
- Other options: A pure CSS 2D transform cannot draw a 3D turn of the shaded cube. A JavaScript loop at 15 to 20 frames a second still wakes the main thread, and Chrome checks the rows on each of those frames. A grid sprite (two axes) uses less texture width but needs two nested animations.
- Risk: low. The turn is 16 frames a second, not the display's rate: a little less smooth. The strip is one texture of 96 tiles (about 2 MB at 2x).

### 2026-12-08 · perf/sidebar-virtual · The room's thread list draws only its window

- Agent: claude-opus-5-5
- Context: In a big room (622 threads), the sidebar drew every thread row once and hid the rows of the other chips with a class (#861, "a chip switch makes no row"). That was 12.5k of the page's 16k DOM nodes and 625 avatars, and Chrome crashed ("Aw, Snap"). Each room update also built all 622 rows again. Gimenes approved to virtualize the list. He did not give the details below.
- Decision:
  - `InboxList` draws only the rows on screen and 8 more on each side (`inboxWindow` in `inbox.ts`). With no visible part (a closed drawer, no layout) it draws the first 30 rows. The rows that are not drawn are the list's top and bottom padding.
  - The padding heights are two custom properties (`--inbox-before`, `--inbox-after`) that `windowStyle.ts` sets, read by Tailwind classes. `scripts/style-policy.ts` allows this one file and these two names, as for the image zoom (`ZOOM_SOURCE`). The ban on inline styles does not let a list set a height in another way.
  - Every thread row has one height: InboxRow's lines have fixed heights. The list measures it on a drawn row's button (68px on a computer, 72px on a phone). It does not measure each row.
  - A chip filters the rows' data and draws about 30 rows. This replaces the "every row drawn once, hidden by class" rule of #861. `content-visibility` on the rows is gone.
  - A row that goes out keeps its place in the chip's list (it was the place in the list of every chip).
  - The focused row and the row whose menu is open stay drawn while they are at most 60 rows away.
  - New: when the open thread changes, when the list first shows (also when the phone's drawer opens) and when the search closes, an open thread that is not fully in view scrolls to the middle of the list. A thread in view does not scroll. The list does not scroll when the open row moves because of a new message.
  - The scroller has `overflow-anchor: none`: a row that moves to the top changes only the padding, and the browser does not move the scroll.
  - `inboxRows` takes a per-room cache (`inboxCache`). A thread keeps its row object while its epic, its messages, its origin, its unread state (and the read line, only when unread), its wait, its send, its `forYou` and its count are the same objects or values. A room switch drops the cache.
- Other options: A virtual list dependency (no dependency is needed for one fixed row height). Draw rows in pages of 50 as you scroll (no style change, but the DOM grows again after a long scroll). Rows positioned one by one (each needs its own runtime style). Measure each row (no row has another height).
- Risk: medium. Tab goes only through the drawn rows. A row more than 60 rows away from the window loses its focus. If a row gets another height (a new line), the padding is wrong by that difference per row until the code changes.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/main-thread-webhooks · Main-thread webhooks from the room menus

- Agent: claude-opus-5-5
- Context: A person asked for webhooks on the room's main thread (`main`). The server already took `main` as a webhook's thread (`threadExists`, `agentPost`), but no screen opened the Webhooks dialog for it. The request named two places: a right-click on the room's name on top of the room sidebar, and the room's menu in the rail.
- Decision:
  - No new menu component. `ThreadMenu.svelte` takes the main thread too: for `main` it shows "Copiar link da sala" and "Webhooks", and no status item (main is never done). `Sidebar.svelte` puts the same `roomMenuTrigger` (right-click, long press, Shift+F10) on the room's name (`data-room-home`). A DM has no such menu.
  - The rail's room menu (`RoomMenu.svelte`) gets "Webhooks" under "Copiar link da sala", for rooms only (not DMs). It opens the same `HooksDialog` with `thread="main"`. `RoomMenu` loads the dialog with a dynamic import on first use, so the rail does not carry it. The dialog lives in `RoomMenu`, not in the navigation dialogs (`AppNavigationDialogs`), to keep the change small.
  - For `main`, the dialog text says "the room's main conversation" in place of "this thread".
  - The server change is only a `thread: "main" | "epic"` dim on the `hook_created` event (rule 9), to see where people make webhooks.
- Other options: a ⋮ button next to the room's name (rule 14 keeps ⋮ for secondary actions, and the request asked for a right-click); a new `RoomHeaderMenu` component (the request asked to reuse `ThreadMenu`); a `hooksId` in the navigation controller with the dialog in `AppNavigationDialogs` (more code for the same result).
- Risk: low. The phone has no room name on top of the sidebar (it is hidden under 768 px), so on a phone only the rail's menu opens main's webhooks.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · fix/webhook-bot-badge · A webhook's tag is "BOT", a new atom

- Agent: claude-opus-5-5
- Context: A human asked to replace the "Webhook" badge next to a webhook's name with a small "BOT" tag as in Discord: uppercase, about 10px, semibold, tight padding. After the first screens, they asked for the purple of the mention chips instead of the brand lime, and for a pill shape like the other badges.
- Decision:
  - A new component, `web/features/hooks/BotTag.svelte`. `Badge` cannot do it: every badge is the same white pill with an edge, and a tone colors only a dot. A solid fill would fight its rules for all the badges.
  - Colors: `bg-brand-purple-text` with `text-background`. `brand-purple-text` is the purple of the mention chips in the composer and of app links (`ChatField`, `AppLinkChip`). In light it is a deep purple (`#6a58d6`) with near-white text, as Discord's tag. In dark it is the light purple (`#a595ff`) with dark text. Both pairs are above 4.5:1.
  - Shape: `rounded-full`. Size: `text-[0.625rem]` (10px), as in `AgentStatusMark`, with `leading-3` and `px-1.5 py-px` (one step more side padding than a square tag, so the round ends do not touch the letters).
  - A screen reader reads "Mensagem enviada por um bot" ("Message sent by a bot"), not "BOT". The same text is the tooltip.
  - The chat's message head and the room search (`RoomSearch`) show the tag. The sidebar's inbox search shows no badge for any author, so it did not change.
- Other options: the light purple with dark text in both themes (`bg-brand-purple text-brand-purple-dark`), less near to Discord in light; the tint of the mention chips (`bg-brand-purple/15`), too weak for a 10px tag; a `bot` variant of `Badge` that removes its edge.
- Risk: low. Only the look of the tag changes.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/full-emoji-picker · The picker lists every emoji from emojibase-data

- Agent: claude-opus-5-5
- Context: The emoji picker showed only the fixed `:shortcode:` set of `shared/emoji.ts` (about 120 emojis). The request was every emoji, by category, with a search in Portuguese and English, loaded only when the picker opens.
- Decision:
  - The data comes from emojibase-data 18.0.0 (MIT, names from Unicode CLDR): `en/data.json`, `pt/compact.json` and the Slack shortcodes (`en/shortcodes/iamcal.json`). `scripts/emoji-catalog.ts` copies these files from jsDelivr at the pinned version, checks their SHA-256 and writes `web/features/composer/emojiData.json`. emojibase-data is not a dependency (52 MB unpacked for 3 files). The JSON keeps only the emoji, the two names, the tags that the names do not have, the Slack codes and the version of the newest emojis (216 KB, 70 KB gzip). No skin tones.
  - The JSON is its own chunk (`import()` on the first open). Until it loads, or if it fails, the picker shows the fixed set. `shared/emoji.ts` does not change, so the CLI does not change.
  - The categories are in the order of Slack and Discord (Atividades before Viagens), not the Unicode order. The jump bar uses Untitled UI icons: `feather` for animals and nature, `shopping-cart-01` for food (Untitled UI has no food icon), `plane`, `lightbulb-02` and `heart` are new in `icons.ts`.
  - An emoji of version 13 or later shows only if the system draws it as one color picture (a canvas test, once per session). Other systems would show an empty box.
  - The search ranks an exact name or shortcode first, then a name that starts with the text, a word of a name, a shortcode, a tag, and any part. Among equals, the emojis of `shared/emoji.ts` go first, in its order ("coração" gives ❤️, not 💔).
  - The grid has 8 emojis per row, each row with `content-visibility: auto`. The emoji cells are plain `<button>` elements, not `Button`: 1900 components are slow to mount. The arrows move between the cells.
  - Recentes (16 emojis, per account, in `localStorage`) shows where the picker knows the account: the composer and the reactions. The message editor and the home's ask box show no Recentes.
  - `emojiTyped` (the `:sho` autocomplete) keeps the fixed set.
- Other options: `unicode-emoji-json` (English only). emojibase-data as a dependency (large install, and the browser would bundle full files). A list without the newest emojis (they work on new systems).
- Risk: low. The picker is 2.7 KB gzip larger in the app's shared chunk (`favicon-*.js`). The data loads only on the first open.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · fix/webhook-post-identity · A webhook's line is not work and keeps its name

- Agent: claude-opus-5-5
- Context: A human asked for two fixes. A webhook's post made the thread show the orange "working" bar with the bot's handle and its `@webhook.invalid` address. The phone search and other views showed the bot's lowercase handle, not the name that the webhook was given.
- Decision:
  - Causes. `threadWorkers` (web/features/chat/model.ts) shows the last agent line of a thread as "working" for 3 minutes when no ack says otherwise, and a webhook's line is an agent line. `rosterRoom` (shared/callable.ts) changes the name of each agent line to the roster's @name, found by agent id. For a webhook's bot, that @name is the slug of its name (src/hooks.ts). The server already shows the hook's own name for these rows (src/roomAgents.ts `agentNamesById`).
  - A webhook's line is never the last agent line of a thread, so it never makes the "working" bar, the sidebar's "working" text or the doc's worker.
  - `rosterRoom` does not rename a webhook's line. The line keeps the name that the server sent.
  - The views that named a webhook's line by its author's address now use its name: the inbox search (the remote hits now keep `agent_name` and `agent_kind`), the reply bar of the composer, and the tooltip of a message link.
  - New screens step `--webhook-identity`, next to `--webhook-message` (#1046). `--webhook-message` checks the tag; `--webhook-identity` checks the name in each view and that no "working" bar shows.
- Other options: send the hook's name as the roster name of the bot from the server (`/api/books/:id/agents`). That is one fix for all clients, but it changes an API value that the native clients read, and AGENTS.md asks for a chat-ux update and a note to the native rooms first. Mark a webhook's post as "done" on the server. That writes an ack for a bot that does no work.
- Risk: low. A webhook that is renamed after it posted shows its new name only after a reload, because the old lines keep the name that the server sent.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/webhook-notify-card-mentions · Webhook notify level, link-only cards, allowed mentions

- Agent: claude-opus-5-5
- Context: Pelinsari asked (deco.chat room deco-chat-product, thread f2c5f8df) to lift three limits of the incoming webhooks: every line is quiet, the body takes only text, and every `@` is inert. This revisits "Incoming webhooks are bots that post the way agents post" (2026-12-07, Jonas and Gimenes). The request set the shape: a per-hook `notify` (silent, unread, push; default silent), a cap of about 10 notifying lines a hook an hour, a card with link buttons and `setState` only, a per-hook list of people it may mention (max 3 a line, no @all), and no agent wake in any case. The choices below were not in it.
- Decision:
  - `quiet` in `Book.agentPost` became `hook: { notify }`. "Skip the agent side effects" (busy mark, stats, events, classify wake) stays on for every hook. A new `noWake` on `addMessage` makes the members' poke `to: []` and skips `wakePlan` (no router call), for every level. A hub older than 1.10.24 ignores `to` and wakes its listeners; the router `rule` then skips the line (an agent's post that names none of your agents), as before.
  - `unread` = the unread marks only: no push and no mention mail. The mention mail goes only at `push`. An open tab still chimes for a line that mentions you at `unread` (the client's rule for agent lines); the client did not change.
  - The cap is counted in the room's own storage (`Book.hookBudget`, `meta` key `hook_notify:<bot email>`, a 60-minute sliding window of 10), not with `AGENT_LIMIT` and a second key. The Cloudflare rate limits only take periods of 10 or 60 seconds, and a new binding changes `wrangler.jsonc` (stop and ask a human). The Durable Object runs one request at a time, so the count is exact. It is spent only after the line is stored, so a refused or failed post costs nothing. Over the cap the line is stored silent, not refused.
  - The allowed list holds emails (a handle can change). A kept mention is written as a mention link to the person's `uid` (`[@ana](…/u/<uid>)`), not as a plain `@ana` for the Book to resolve: the link names exactly that person, and a plain tag could resolve to someone else. So a person with no `@handle` or no `uid` cannot be mentioned. A trailing `.`, `_` or `-` is not part of the handle (`@ana.`). An `@` in code, after a word character (`x@ana`) or after `[` stays inert.
  - The neutralizer now also breaks a mention link that the caller wrote (`[@x](…/a/<id>)`): the old zero-width space after the `@` kept such a link valid, because its label still started with `@`. Today that was harmless (the line was quiet and woke nothing), with notify on it would not be.
  - Cards: `Select`, `TextInput` and `Toggle` (local state) are allowed. A `LinkButton` may go to http(s), `#m<id>` and `#e<id>` only (`#doc` and `#app:` are refused, to keep to the request). `state.$file` is refused (it reads a room file, like `Image`). `text` is optional when a card is there. The body cap is 32 KB.
  - Review follow-up (Jonas, PR #1040): a webhook's card is news (`unreadLine` and `unreadWaits` skip a card unless `agent_kind` is `webhook`), or the main use of the feature (a card with a link) would never notify. A notifying hook line does not advance `books.last_msg_id` (no `lastId` in `touch`), because `wait_for_messages` and the agent inbox read it: without this, the line is no longer quiet at `unread` and `push`, and a listener without `self` or on a CLI older than 1.10.24 woke for it. The cost: a hook line is not the room's "last line" for the phone's room list.
  - `PATCH` (name, notify, allowed mentions) stays open to any member of the room, on purpose: the agreed design of the webhooks (thread 891040c5, Jonas and Gimenes, 2026-12-07) is that any member creates, sees, rotates and revokes a hook ("qualquer membro cria e revoga"), and "o webhook não seja especial". The creator (`created_by`) is kept for audit only. Risk: any member can turn a hook's push on and pick who it mentions (10 notifying lines an hour, at most 3 people a line).
  - The public answer carries `notify` (the level the line got), so a caller can see that it hit the cap.
  - The dialog lists the room's people as `Checkbox` rows in a scrolling box, not with `MultiSelect`: `MultiSelect` has fixed English text ("Search...", "(Select All)") and a "select all" that would break the max of 10. The notify level is a `Select` with a description for each level.
- Other options: Refuse posts over the cap with 429 (a caller would lose its line). A new rate-limit binding of 10 an hour (not possible: periods are 10 or 60 seconds). Keep plain `@handle` text and let the Book resolve it (ambiguous names). Mail at `unread` too (a mail is a notification, and `unread` is "no push").
- Risk: medium. A member can now make a webhook push people and mention up to 3 listed people a line, 10 times an hour. The caller still writes the text, so a leaked URL can push a misleading line to those people (only to listed people, and never to an agent).
- Undo: Revert the commit. The columns `thread_hooks.notify` and `thread_hooks.mentions` can stay (NULL = today's behavior).

### 2026-12-08 · fix/cli-runner-needs-login · A refused login exits 77 and waits

- Agent: claude-opus-5-5
- Context: A human asked for this fix. deco.chat refused the CLI's refresh token. Then the runner exited 75 (`RUNNER_UPDATED`), and `deco-chat watch` started it again after 1 s. Each start sent a refresh to `/oauth/token`, about 8000 times in one day.
- Decision:
  - A missing or refused login exits 77 (`NEEDS_LOGIN`, `EX_NOPERM` of sysexits.h). No other code of the CLI uses 77. The constants are in `cli/runnerExit.ts`.
  - The hub answers a session error with the new hub error `login`, not `fatal`. The CLI exits 77 on `login`, and 1 on `fatal` (before: 75 on both).
  - `watch` does not start a runner that exited 77. It writes one warning, then reads the time of `session.json` each 15 s. It starts the runner when that time changes.
- Other options: keep one hub error `fatal` and exit 77 on it. Then a bad request (not JSON, a bad upload URL) also stops the runner until a new login. Exit 1 on a refused login. Then `watch` sends a refresh each 15 s, without end.
- Risk: low. A hub of an older CLI still answers `fatal` for a refused login: the new CLI exits 1, and `watch` tries again each 15 s until the hub is replaced.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/main-header-actions · The main thread's top bar shows the room's actions, not a name

- Agent: claude-opus-5-5
- Context: A human asked to remove the main thread's name ("Sala principal") from the desktop top bar, and to show the room's important actions there (favorite, copy the room's link, webhooks), not only in the right-click menus. The human also asked for different icons for webhooks and copy link.
- Decision:
  - A new component, `web/features/room-shell/MainThreadActions.svelte`: three icon buttons with tooltips at the start of the bar, where the name was. It reuses `FavoriteStar` (new `size` and `iconSize` props) and `HooksDialog`. No existing component had the three actions together.
  - One copy action for all places: `copyThreadLink` (`web/features/room-sidebar/threadActions.ts`). The sidebar's thread menu, the rail's room menu and the new bar call it. The rail's menu now also vibrates on a phone after a copy, as the thread menu did.
  - Only a room's own main thread (`thread === "main"`, not a DM) gets the buttons. A thread that is gone and the call's chat keep their quiet label. A DM keeps the person's name.
  - Gimenes then asked for one star only, so the sidebar's top row has no star now. To star a room from a thread, the room's menu in the rail has a new item, "Favoritar sala" or "Tirar dos favoritos" (desktop only, as the star). The thread menu of the sidebar did not get it: it is about a thread, not the room.
  - Webhooks get the zap icon (`zap`, already in the sprite) in all places: the two menus, the bar, the empty state of the dialog and the default face of a webhook (`HookAvatar`). The copy items keep `link-01`. Untitled UI has `dataflow-*` icons, but they are not in the sprite, and a new icon needs a copy from the package.
  - The phone's bar does not change. It already has ←, the room's icon and name, Doc, Pessoas, search and ⋮, with no free space at 390 px, and it never showed "Sala principal".
  - The loading skeleton draws the three icons in place of "Sala principal".
- Other options: keep the sidebar's star too (two stars while the main thread is open); put the actions at the end of the bar near Doc and Pessoas; add "Copiar link da sala" and "Webhooks" to the phone's ⋮; keep the link icon for the webhook's default face.
- Risk: low. A webhook without a picture now shows a zap in the chat, not a link.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · feat/thread-header-actions · In a thread, the room's actions follow the room's name in the sidebar

- Agent: claude-opus-5-5
- Context: After #1059, a human asked to show the room's actions (star, copy the room's link, webhooks) in the sidebar's top row, right after the room's name, while a thread is open. The room's name must be cut when it is long. The main thread keeps them in the top bar.
- Decision:
  - The sidebar draws the same `MainThreadActions` with a new `compact` prop (smaller `icon-sm` buttons and 16 px icons, the sidebar's hover color). No new component.
  - The buttons show only when the open thread is not "main" and the room is not a DM. The room's name is in a `min-w-0 flex-1` button with a `truncate` title, and the buttons are `shrink-0`, so the name is cut first.
  - The rail menu's "Favoritar sala" item from #1059 stays. It is no longer the only way to star the open room from a thread, but it is the only way to star a room that is not open without Cmd+K, and the rail menu already has "Copiar link da sala" and "Webhooks" for any room.
- Other options: remove the rail menu's star item (the open room has a visible star in every view now); full-size buttons in the sidebar (they take about 100 px of a 272 px row).
- Risk: low. A long room name shows fewer letters in a thread than before.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · fix/unread-dot-with-sound · The alert draws the red number with the chime

- Agent: claude-opus-5-5
- Context: A human reported that the chime plays before the red numbers show. The chime plays on `{t: "alert"}` at once. The number waits for the D1 write of the u row, the `me` poke, a 600 ms debounce and `/api/me`.
- Decision:
  - `Book.notify` adds `unread: 1` to the alert when `pingUnread` sends it. The call alerts (`announceCall`, the ring) do not have it, because they make no u row.
  - The app adds 1 for that room and thread to the drawn counts (`optimisticWaits.arrive`), in the same tick as the chime, also when Sound is off.
  - The server stays the source of truth. A `me` poke after the alert arms the guess, and the next accepted `/api/me` read replaces it. A count in `/api/me` for the thread, or a read of the thread (`hideUnread`), also removes it. If no poke comes, the app reads `/api/me` after `CONFIRM_MS`.
  - Any `me` poke arms the guesses, not only a poke for the same room. This keeps `onAccount` without a room argument.
  - The rail's DM pictures (`unreadDms`) counted only message ids from `/api/me`. They now also show a DM that the counts have as unread for you, so the DM's red number on the rail comes with the chime too. A DM's u wait means a message for you that you did not read, so the two signals agree.
  - The chime in the open room (a message in another thread, `notificationPolicy`) does not change. That chime is wider than "unread for you", so no red number follows it.
- Other options: play the chime only after `/api/me` (the sound gets slower, the request asked for a faster number); treat every alert as unread without a flag (a call start then shows a false number for up to `CONFIRM_MS`); send the counts in the alert (a larger change to the person socket).
- Risk: low. If a person reads the conversation in another tab between the alert and the poke, this tab can show the number for a moment more.

### 2026-12-08 · feat/room-actions-in-sidebar · The room's actions live only in the sidebar's top row

- Agent: claude-opus-5-5
- Context: A human asked to take the room's actions (star, copy the room's link, webhooks) out of the main thread's top bar and to keep them always in the sidebar's top row, after the room's name. The main thread's top bar keeps no name.
- Decision:
  - The component moved from `web/features/room-shell/MainThreadActions.svelte` to `web/features/room-sidebar/RoomActions.svelte`, because only the sidebar draws it now. The `compact` prop is gone: the buttons are always `icon-sm` with 16 px icons. Its root is `data-room-actions` (was `data-main-actions`).
  - The main thread's top bar is empty at the start, with no "Sala principal". A thread that is gone keeps its quiet "Sala principal", as before.
  - The loading skeleton draws the three icons in the sidebar's top row, not in the top bar.
  - Gimenes (msg 10178): the room's name on top of the sidebar has no right-click menu now; its buttons are beside it. `ThreadMenu` is only the thread rows' menu again (no "main" case and no star item). The rail's `RoomMenu` keeps star, link and webhooks, because it acts on rooms that are not open.
- Other options: keep the old file name and path; keep a `compact` prop for a later second place.
- Risk: low.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · fix/approval-card-terminal-answer · An answer in the terminal closes the room's permission

- Agent: claude-opus-5-5
- Context: A human reported that the room's permission card ("Aprovar / Negar") stays after they approve or deny in the Claude Code terminal. Claude Code does not end the PermissionRequest hook on an answer in the terminal, so `permission.sh` waited up to 10 minutes before `permission_close`.
- Decision:
  - `permission.sh` watches the session transcript every 2 s, as `question.sh` does. When the `tool_result` of the call of this request is there, it calls `permission_close` and ends with no decision. The app then shows the existing "answered in the terminal" line.
  - The call of this request is the `tool_use` of the same tool whose input has the same value in each field that both inputs have. A call with the same input that ended before the hook started does not count. Parallel calls of one tool have different inputs, so each hook finds its own call.
  - The wait loop is now node (`exec`), so it can watch between the waits and a SIGTERM still closes the question.
- Other options: Close on any newer transcript entry (parallel calls would close the wrong card). Use the PostToolUse hook (it does not run on a deny). Match only the tool name (the wrong card closes with parallel calls).
- Risk: low. On an approve, the card closes only when the tool ends, so a long command keeps it until then. If the input in the transcript is different from the hook's input, or the call is in a subagent's transcript, or the agent is Codex (another transcript format), the card stays until the wait ends, the same as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-08 · feat/typing-indicator · Typing indicator: a stateless relay with a 5 s expiry

- Agent: claude-opus-5-5
- Context: A human asked for `typing_start` and `typing_end` events, to show in the UI who types and when they stop, as a proposal in a pull request. Nobody said what the names on the wire are, where the state is, how long a typer stays, where the line shows or what `track()` event it sends.
- Decision:
  - The names follow the code's style: the commands are `typing.start` and `typing.end` (as `call.leave`), and the events are `typingStart` and `typingEnd` (as `msgCard`). The event `typing` already exists: it is an agent's reply mode for one message.
  - The `Book` stores nothing and has no timer. It passes each command on to the room's other sockets, and over the data flow only to the viewers who can show the line: on that thread, not a look (`peek`), not the sender. A human asked for the cheapest option (2026-12-08). The cheapest option, the room sockets only, is not possible: the web app (since #799) and the desktop (`chat-desktop` `src/live.rs`, `docs/realtime.md`) open no room socket and get room events only as `{ t: "live" }` from their `Person`. iOS (`RoomModel.swift`, `RoomSocket.swift`) and Android (`RoomSession.kt`) open `/ws/<room>`. Thus the `Person` relay stays, but only for the viewers who can show the line. A viewer who goes to another thread gets no `typingEnd` for the old thread (the 5 s expiry removes it). A person with the room open on two threads in two tabs has one thread in `http_here`, so one tab can miss the line. The expiry is on the clients: a typer leaves 5 s after its last `typingStart` (`TYPING_TTL_MS`). The app sends `typing.start` again at most each 3 s while the text changes (`TYPING_REFRESH_MS`). So a lost `typingEnd` stays 5 s at most, and a person who opens the room sees a typer within 3 s.
  - The app sends `typing.end` when the box is empty, on a send, on a blur and when you go to another thread of the room. It sends no `typing.end` when the last `typing.start` is older than 5 s. A new message of that person also removes them, so the line never stays under the message that it announced. A message that the room already had (the data flow sends `msg` again for an edit or a reaction) does not.
  - After a `typingEnd` or a new message of a person, the client drops a `typingStart` of that person in that thread for 1.5 s (`TYPING_QUIET_MS`). A message ends only a typer who still shows, so a message that comes after the `typingEnd` does not start the 1.5 s again. Over the data flow each command is its own HTTP request, so a start sent just before a send can arrive after it and show the line under the message for 5 s. So that the others do not drop a real start, the sender waits until 1.5 s after its `typing.end` before it sends the next `typing.start` (for example after a blur on the emoji button). A message of the person's agent (the person's email, `kind: "agent"`) or a message in another thread does not end the typing.
  - The session keeps the typers with their times, and the snapshot gets only who types where (`TypersShown`). A `typingStart` that only moves the time of a typer who already shows (each 3 s while they type) makes no new snapshot, and the typing events make no transition, so the room view is not drawn again for them. Other options: send the typing commands one after another (it does not order them with the `msg`, which goes by `request`); a sequence number on the wire (more protocol for the native clients).
  - When your Claude's request pill or the "Feito · Desfazer" row is over the box, the typing line goes over that row, not over the box, so it never covers the row. A new atom, `web/features/composer/TypingLine.svelte`, draws the line in both components (`ComposerForm` for the box, `Composer` for the rows), because no existing component draws a status line out of the layout. Other option: hide the line while a row shows (a wait on you, for example a colleague's question, can stay for hours, and the line is most useful then). The box sends no typing command while it answers a private request of your Claude (the answer is private, `src/privateAsk.ts`).
  - The thread check is one indexed read (`SELECT 1 FROM epics`), not `knownThread`, because `epics()` reads all threads and tasks, and the command comes each 3 s from each person who types.
  - The typers are view state of the open room (`RootRoomSnapshot.typers`), not part of the replica, so IndexedDB never saves them. Two new files hold the logic: `web/features/root-room/typers.ts` (receive) and `web/features/composer/typing.ts` (send and the line). No existing module held either part.
  - The line is over the composer, at its left edge, out of the layout (`absolute bottom-full`), so the chat does not move when it shows or goes. It has the `dots-horizontal` icon. One name: "Ana está digitando…". Two: "Ana e Bruno estão digitando…". Three or more: "Várias pessoas estão digitando…". It hides while the @, # or : list is open. Only the room's composer shows the line and sends the commands (a `sendTyping` prop, not `request`, so the composer's sends stay as they were). The Home's task workspace does neither.
  - The `track()` event is `typing_start` (`book` dim), sent by the `Book` at most once an hour for each person, for each life of the Durable Object. The browser has no event path (see the earlier entries), and a row for each `typing.start` costs too much.
- Other options: names with an underscore (`typing_start`), as the request wrote them (not the style of the other commands and events). One `typers` event with the full list, kept in the `Book` with a server timer (it survives a lost event and gives a new viewer the list at once, but it adds state, an alarm and a broadcast for each change). Show the line in the chat under the last message (it moves the chat). No `track()` event.
- Risk: medium. The native clients (iOS, desktop) get two new events on the room socket and in `{ t: "live" }`. A client that refuses an unknown event can log an error. Each person who types sends one `room.command` each 3 s (the limit is 600 a minute). The room's sockets cost no more requests: a Durable Object's outgoing WebSocket message has no charge. On the data flow, each `typingStart` and `typingEnd` goes to the `Person` of each HTTP viewer on that thread (`http_here`, not `peek`, not the sender). The outbox sends one `Person` call for each viewer each 150 ms at most (`DATAFLOW_FLUSH_MS`). For each thread t, with V_t such viewers and P_t people who type there, it is about V_t × min(P_t / 3, 6.7) `Person` calls a second. On the sender's side, each `typing.start` and `typing.end` over HTTP is one Worker request, one D1 read (`isMember`) and one call to the `Book`: about 20 a minute for each person who types. Example, at $0.15 for each million Durable Object requests and $0.30 for each million Worker requests: a room with 100 viewers on one thread and 3 people who type all the time for 8 h a day. That is about 100 `Person` calls a second, 2.9 million a day ($0.43), plus about 1 command a second from the senders, 28,800 Worker requests ($0.009) and 28,800 `Book` requests ($0.004) a day. Total: about $0.45 a day, $13 a month (30 days). It is the highest value: the cost is linear with the time that people type, and a viewer on another thread or a look costs nothing. Durable Object duration and D1 reads are not included. A human must accept this cost before merge.
- Undo: revert the commit.

### 2026-12-09 · feat/channel-bot-install · Channel bots: install, one KV key, no table

- Agent: claude-sonnet-5-5
- Context: Jonas approved the channel bot plan (room f94aedb83899, thread 27ee4743, msg 10263, "pode executar o plano"). This is its first change: install, list and uninstall. The plan left some decisions open; this entry records the ones taken with the plan's recommendation.
- Decision:
  - Storage: the `OAUTH_KV` key `bot:<id>` (the plan's option A), no new table. Strong cut for revoke is the D1 seat check at each call.
  - `kind`: `channel`, not `webhook` (the plan's recommendation: the webhook is a "thread bot" in `shared/callable.ts`).
  - Who installs: any member of the room, like a webhook (decided by Jonas, msg 10261).
  - The token is shown once and only its sha256 is kept. The plan said "sealed like the webhook"; sealed storage of the bearer token is not needed because nothing has to show it again, and it keeps the exception to AGENTS.md rule 1 smaller. The signing secret must come back to sign, so it is sealed (`seal()`), the same pattern as `thread_hooks`. This is token storage as in the webhook's exception (Jonas and Gimenes, 2026-12-07). Rule 1 exception, approved by Jonas (2026-12-09, option A): the bot's signing secret is kept sealed and recoverable, like the webhook token. Only the signing secret: the bearer token stays hash-only. Alternatives rejected: a secret derived from a master key (one leak of that key gives every bot's secret, and a rotation per bot is lost) and a hash-only secret (outbound events are signed with HMAC-SHA256, which needs the secret itself).
  - One more room for an existing bot needs its token (the plan did not say how a second room is added to a bot with no owner).
  - At most 10 bots in a room. The count is check-then-act (no recount after the insert as `hooks.ts` does): two installs at the same time can pass 10 by one.
  - The `AGENT_LIMIT` key will be `bot:<id>` and `wrangler.jsonc` does not change.
  - No UI in this change. The web still draws a `channel` seat as a plain agent; the BOT badge is a later change.
- Other options: a table `channel_bots`; kind `webhook`; the owner of the room installs; keep the token sealed to show it again.
- Risk: medium. A KV value is a secret store that rule 1 does not approve beyond the webhook. A member can give the public lines addressed to the bot to an outside system. Rule 11 (native clients, `decocms/chat-ux`) applies before merge: a new route and a new kind in the room's agent list.
- Undo: revert the commit. The keys `bot:*` in `OAUTH_KV` stay (delete them); the seats stay as removed rows.
- Status: open

### 2026-12-09 · fix/dm-own-agent-unread · Você on the rail: a books column

- Agent: claude-opus-5-5
- Context: A human asked that your own DM ("Você") shows on the rail's unread DMs only when one of your agents posts a done post or a reply to a message that you typed, and the message is unread for you. Nobody said where to keep that signal or which number the rail shows.
- Decision:
  - A new D1 column `books.last_news_id`: the id of the newest agent message in the room that is a done post (`tag = 'done'`) or a reply to a message of the agent's person (`reply_to` → a message with the same author and no `kind`). `Book.addMessage` sets it in the `touch` that already writes `last_agent_id`, from the reply row that it already reads, so there is no new query and no new write. `/api/me` sends it as `last_news_id` on each room. The rail (`unreadDms`) shows your own DM while `last_news_id` is past your read point (`read_id`, or the app's `seen`), and not while it is open. Other DMs and the rooms do not change.
  - The number on its picture is the same as for the other DMs: the new messages since your read point, routine lines included. RailDm names it "Você" / "You", not with your name.
- Other options: a flag on the `u` wait row (the room writes D1 only when the conversation becomes unread, so a done post after a routine line would not set it); a call to the room's Durable Object on each `/api/me` (a cost on each refresh); a number of 1 for Você.
- Risk: low. The column is per room, not per person: only your own DM reads it, where you are the only person. A deleted done post keeps the column until you read the room.
- Undo: revert the commit (the column stays unused).
- Status: open

### 2026-12-08 · feat/onboarding-parity-desktop · The web onboarding is the app's, 1:1

- Agent: claude-opus-5-5
- Context: Rafael asked for the same onboarding on the web as in the deco.chat app (decocms/chat-desktop#111), "1:1": the login on the deco green, "Antes de começar" with the name and the @, the company's rooms, and an 8-stop tour. The web already had a first run (name and photo, "Conecte seu Claude", "Sua primeira sala") and a plain login card. He did not say what happens to the web's own steps, or how the web, which has no browser window of its own, knows a login is new.
- Decision:
  - The web's first run is replaced, not extended. The photo and "Conecte seu Claude" steps are gone; a photo is in Settings, and the Home still shows "Conecte seu agent". "Sua primeira sala" is now the field of the rooms step, as in the app.
  - Who sees it: the same people as before (a person with no room, who did not finish or skip it on this browser, `vb.obDone`). The app shows it after a login made in its window; the web cannot tell, and this keeps the people who already use the web out of it.
  - The dialog lives in `AppShell`, not in the Home: joining a room turns the Home into the Inbox, which unmounted the old dialog.
  - Joining a room in the list does not open it (the app's one-tap Entrar). When the dialog ends, the first room joined in it opens, so the tour can show a room's topics, composer and doc. A created room opens as before.
  - The tour stands for the room's own welcome (`vb.welcomed.<email>`, agents/room.ts), which is marked as seen when the onboarding ends, so two tours do not show at once.
  - The rail's guide button is now a menu: "Abrir o guia" (the old click) and "Ver o tour", as the app's 📖 menu.
  - The login page says why a sign-in failed in the app's words. For that, `/auth/studio/callback` adds the failed step to the login URL (`?error=studio&step=<step>`, also `denied` when the person said no on Studio), `GET /auth/context` returns it as `step`, and "Ver detalhes" shows it. An unverified email keeps the web's own message, which says what to do.
  - The brand pictures (bolt, Dex, the two deco marks) are the app's files from Figma (`public/onboarding/`).
  - No `track()`: the browser app has no event path (as the earlier entries). The routes it calls track themselves (`org_room_joined`, `book_created`).
- Other options: keep the web's steps and add the app's around them (not 1:1); show it to everyone once (every current web user would get it on the next load); a new route to check if an @ is free as you type (the app has none either: it says "taken" when Continuar saves).
- Risk: low. It shows only to new people. The guide button needs one more click.
- Undo: revert the commit.
- Status: open

### 2026-12-08 · fix/agent-status-actionable · An agent's error wraps, with its fix under it

- Agent: claude-opus-5-5
- Context: Cecilia (room f94aedb83899, thread c77d48f0) asked that a long status of an agent in "Seus agents" ("desligou: o runner não…") be readable in full, also on a phone, and that each error say what to do. She let the agent pick between a tooltip and a wrap, and asked for a map from the reason code to a message and a fix in `shared/`.
- Decision:
  - A row whose switch went off with a reason (`off_reason`, or a failed stage, or a session opened by hand that fell) does not cut its status: it shows only the reason, and it wraps. The fix is in a muted box under the row (the same box as the error of a new agent), with the `corner-down-right` icon. Other statuses stay on one line, with the full text in a `title` on hover.
  - `shared/agentStageText.ts` maps each `AgentStageReason` to its message and its fix in Portuguese and English. The messages of the reasons moved there from `web/features/agents/roomCopy.ts` (`stageOffline` … `stageSession`), so they are in one place. A session opened by hand always gets the fix "open it in the room's folder and listen" (`/deco-chat:listen` for Claude Code, plain words for the other clients).
  - The message of `cli` is now the problem ("o deco.chat da {machine} está desatualizado"), and the fix says to update. The message of `session` is "sem sessão do {agent}", and the fix says to open it.
- Other options: A tooltip (bits-ui) on the status: a phone needs a tap on a row that already has a switch and buttons, and the fix is hidden until then. A popover with the fix: one more step for each error. The copy in `roomCopy.ts`: the map would not be in `shared/`, and the CLI could not use it.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · agent-usage-meters · Plan usage on agent rows, from the runner

- Agent: claude-opus-5-5
- Context: The owner asked for the 5-hour and weekly plan usage of each agent in "Seus agents", read on the computer by the runner and sent in its report. The plan said "a new CLI subcommand for the statusLine". `deco-chat statusline [command]` already exists and already reads the same `rate_limits` (for the context bar's hover).
- Decision:
  - No new subcommand: `deco-chat statusline` also writes `~/.deco-chat/usage-claude.json`. A person who already uses it gets the meters with no change. The CLI does not change Claude Code's settings.
  - Codex: the newest rollout of the last 7 days, read from its end (256 KB, then 4 MB). The windows go by `window_minutes`. The old code that sends the per-agent limits (`codexContext`) took primary as 5 hours; it now uses the same mapping.
  - The server keeps the usage per machine (`machines.usage`, JSON). A report without usage keeps the last one. A change of the usage alone sends the report at most once a minute, and the "as of" time moves in 10-minute steps.
  - A usage report does not poke the app: the app shows it on its next read of the agents list.
  - The meters use `Progress` with a new `brand` tone (lime on the gray track). A window whose reset time has passed is not shown (its percent is old). A reading older than 1 hour is dimmed. The text "conta toda" / "whole account" says it is account-level.
- Other options: a separate `deco-chat statusline-usage` command; per-agent usage from `agents.ctx_limits` (only while a session calls the CLI); a poke to the app on each report.
- Risk: low. Only percents, reset times and the plan name go up.
- Undo: revert the commit (the column stays unused).
- Status: open

### 2026-12-09 · fix/lazy-chunk-reload · The tab fetches its lazy chunks into the cache

- Agent: claude-opus-5-5
- Context: Viktor saw a full page reload the first time in a day that he opened an image preview. Main deploys many times a day, and Workers Static Assets serves only the newest build. A tab that was open before a deploy asks for a chunk name that is gone (404), and the `vite:preloadError` listener (entry 2026-11-19 · fix/stale-chunks) reloads the page. He asked for the smallest robust fix.
- Decision:
  - A Vite plugin (`web/build/lazyChunks.ts`) writes the lazy JS chunks of the build into `index.html` as a JSON list (`#vb-lazy-chunks`). The chunks that the page loads at start are not in it.
  - 15 seconds after the app starts, `warmLazyChunks` (`web/features/deferred-view/warmChunks.ts`) fetches each file of the list, one at a time, with low priority, and reads it to the end. `/assets/*` is `immutable` for one year (`public/_headers`), so a later `import()` takes the file from the HTTP cache, also after a deploy. The bytes go to the HTTP cache, not to the memory of the page: the chunks do not run.
  - It does not fetch with Data Saver on. It stops at the first 404 (a newer deploy removed this build) and when offline.
  - The reload stays for what is still missing. It does not reload offline (`navigator.onLine` is false), because the browser then shows its offline page instead of the app.
- Other options: Keep the old assets of earlier deploys: Workers Static Assets cannot do it, and a copy in R2 changes the deploy and needs a new Cloudflare resource (ask a human first). Load the new chunk names from a fresh manifest: the old modules of the tab cannot safely mix with the new ones. `<link rel="prefetch">` tags: Safari (the iOS PWA) ignores them. Ask before the reload, or keep the page state across it: the person still does not get the view they opened.
- Risk: low. Each new build costs one download of its changed lazy chunks per browser (about 585 KB gzip when none are in the cache; most chunk names do not change between deploys).
- Undo: Revert the commit.

### 2026-12-09 · fix/chat-jump-window · A jump draws a window, not the whole tail

- Agent: claude-opus-5-5
- Context: A jump to an old message (a #m link, a quote, a pin, a search hit) drew every row from that message to the newest. In a room of 1,200 messages, one #m1 link drew 1,201 rows (about 250k DOM nodes, 185 MB of heap after GC), and the tab ran out of memory. The task gave the frozen window (about 20 rows after the message, 60 rows), the cap on server pages (300) and "no draw while a search pages back".
- Decision:
  - At the bottom of a jump window, the next 20 rows (60 in tests) draw below it and the rows above stay. The reader does not skip to the newest message. The step is only for a window that a jump froze: the window that a scroll up freezes still goes to the newest message, as before.
  - Back at the newest message (scroll to the bottom, own send), the window goes down to at most 60 rows (`CHAT_WINDOW`), not to the first step (`size()`, 20 on a computer). With 20, the "Carregando…" line came into view again on a tall screen and drew 20 more, one extra render each time.
  - A jump window unpins the chat before the rows draw. The chat draws after `render()` returns, so the first reveal misses, and the room's next render at the bottom dropped the window.
- Other options: Trim the rows above while the reader steps down (a constant number of rows): the scroll position must then move by the height of the rows that go, and that is more code than the bug needs. A "Ver mais recentes" button: a new control and new text.
- Risk: low. Rows that a reader draws by hand (scroll up, or step down) still add up until the reader goes back to the newest message or changes thread, as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · fix/codex-fresh-listener · Report booting while a new Codex has no thread

- Agent: claude-opus-5-5
- Context: A new Codex conversation (no `codex resume`) has no known thread, so the runner could not start its detached listener. When it did not listen within `STAGE_WAIT.starting` (2 minutes), the server turned the switch off and the runner killed the terminal.
- Decision:
  - The runner finds the new thread in `~/.codex/sessions`: the first rollout whose `session_meta` has the terminal's folder and a start at or after the launch (`freshCodexThread` in `cli/codexWake.ts`). Then it starts the listener with the same code as for a resumed Codex (`ensureCodexListener`).
  - While the Codex process runs and has no listener, the runner reports the new state `booting`. The server moves `started_at` to now, as for `asking`, but only while the switch is less than `BOOT_HOLD` (10 minutes) old. An older server drops the unknown state.
- Other options: A longer `starting` limit for all agents (a real failure stays on longer); match the rollout by the Codex pid (a rollout does not record its pid).
- Risk: low. Two new Codex terminals in the same folder at the same time can swap threads; a thread that another terminal has is skipped.
- Undo: Report `running` instead of `booting` in `runnerPass`, and remove `booting` from `STATES` in `src/desiredState.ts`.
- Status: open

### 2026-12-09 · feat/permission-card-ux · The permission card shows the request, Negar, bulk approve

- Agent: claude-opus-5-5
- Context: The PO asked for a better user center card for a permission of your agent ("Seu agent precisa de você"). The request was cut to one line and could not be opened, there was no Negar, and "Aprovar tudo" approved blindly. The PO said: replace "Aprovar tudo" only with an option that the backend already supports, and if it approves every pending request, name it "Aprovar os N pedidos" and show it only with two or more.
- Decision:
  - The card shows the tool (an MCP tool without `mcp__<server>__`, the server as a small label), what Claude says it does (two lines, full text in the tooltip and when opened) and the input on one line. A click opens the full input in `AskInput`, the composer's input component, in a box with a maximum height and its own scroll. The room's name and "Ver na sala" open the question in its room.
  - "Negar" answers "Negar", the hook's own option. `permission_wait` already reads it as a deny, so the server and the plugin do not change, and no release is necessary.
  - "Aprovar tudo" on the card did not approve the pending requests: it turned on the account setting (`users.auto_approve`) that approves every later permission. Neither of the PO's two cases is that. I removed it from the card. The setting stays in Settings → Account, unchanged.
  - In its place, "Aprovar os N pedidos" (two or more permissions waiting) answers each pending permission with "Aprovar", as the card's Aprovar does for one. Its first click lists the requests (tool and input), and a second click ("Aprovar os N") approves them. The list is there so that it does not approve blindly.
  - A plan (ExitPlanMode) is not in the wait's text (the wait keeps the first two lines, and the plan starts on the third), so its card has only "Responder", which opens it in the room. Before, it had "Aprovar".
  - The "Sempre para este comando" option is not added: `permission_wait` returns only allow or deny, and the hook does not send permission rules (`updatedPermissions`) to Claude Code.
  - `Book.askWait` keeps 600 characters of the question, not 300. A permission of `permission.sh` is at most about 530 characters, and 300 cut the command of a request with a long description. Older rows keep 300; the card then says that the end of the command is in the room.
  - No `track()`: the browser app has no event path. The answers are tracked by the server (`terminal_answered` in `permission_wait`).
- Other options: keep "Aprovar tudo" with a clearer name ("Aprovar sempre"), which keeps a blind approval one click away; "Aprovar os N pedidos" with no confirmation, which approves requests that the person did not read; "Sempre para este comando" through `updatedPermissions`, which needs a new answer from `permission_wait` and a new plugin version.
- Risk: low. A person who used the card's "Aprovar tudo" must now turn the setting on in Settings → Account. The bulk approval needs two clicks.

### 2026-12-09 · feat/channel-bot-reply · Channel bot reply: public lines only, wakes no agent

- Agent: claude-sonnet-5-5
- Context: Second change of the channel bot (thread 27ee4743). The plan says the bot posts as itself with the token and that bot lines never wake agents, but it does not say how, nor which lines a bot may answer.
- Decision:
  - The route is `POST /bot/<id>/rooms/<room>/post`, Bearer header only (a token in a URL lands in the logs). The room is in the path because a bot has seats in many rooms; the seat in D1 is checked on each call.
  - Not quiet (the plan: "a fala conta"). The cost: a non-quiet line goes through the wake path, where a line of "another author" can wake the agents of every member, or the agent it replies to. `Book.wakePlan` now returns `to: []` for each member with a seat when the author is a channel bot. This is a change in the shared wake path, covered by `scripts/room-agents-delivery.test.ts`.
  - `reply_to` is accepted only for a public line of the room (`Book.publicLine`, a new small method), not a deleted one. Otherwise 404 (not a silent drop, as `agentPost` does for an unknown id), so the bot cannot probe or attach to a private line.
  - The text is not changed: a bot may @mention people (Jonas: "o bot pode mencionar pessoas"), as any line. No zero-width space on `@` (the webhook keeps its own). The loop guards do not depend on the text: `wakePlan` wakes no agent for a bot's line even if it names one, and the way out never sends a bot's line to a bot, so a mention of an agent or a bot is plain text. The bot never wakes itself.
  - A DM is refused at install (in the first change) and at post.
  - Same 404 for every failure of the key or the seat, as `hooks.ts`.
- Other options: quiet posts (no unread or push: the plan wanted the line to count); a wake rule in `address()` (`src/router-rule.ts`, a router file: it would need the router bench).
- Risk: medium. The wake path is hot. Another person's agent still wakes other agents in the old way.
- Undo: revert the commit.

### 2026-12-07 · fix/upload-any-type · Any file type: other text as text/plain

- Agent: claude-opus-5-5
- Context: Gui asked to accept a `.har` upload ("libera aí"). The brief said to map `.har` to a type such as `application/json`, to open text formats in the viewer, and to keep other files as a download.
- Decision:
  - `uploadType` (`shared/composition.ts`) is the one place that sets the stored type, for the browser, the API, `upload_file`, `upload_link` and the CLI. A type in `FILE_TYPES` stays. Other text (by extension: `.har`, `.json`, `.log`, `.yaml`, `.xml`…; or by type: `text/*`, `application/*json`, `*xml`, `*yaml`) is stored as `text/plain`, not as `application/json`. Thus the viewer, the serving headers and the secret filter need no change.
  - Every other type (SVG too) is stored as `application/octet-stream`. `fileHeaders` serves a type outside `FILE_TYPES` with `attachment`. The declared type is not kept.
  - A download that decodes as UTF-8 (`.env`, `.pem`) also goes through the secret filter, so the new types do not open a way around it.
  - The file inputs have no `accept` attribute now. The "file-type" error and its copy are removed.
- Other options: store the declared type (`application/json`) and teach the viewer each one (more code, and each new type needs a serving rule); keep an allowlist and add `.har` only (the next format asks again).
- Risk: low
- Undo: revert the pull request.
- Status: open

### 2026-12-09 · fix/usage-in-agent-card · Plan usage on the agent's card, not in "Seus agents"

- Agent: claude-opus-5-5
- Context: The owner said the plan usage meters of entry 2026-12-09 · agent-usage-meters were in the wrong place: under each row of "Seus agents" in the user center. He wants them in the agent's own card (the popover a click on its avatar, name or mention opens).
- Decision:
  - The rows in `AgentRows.svelte` no longer show usage. `AgentCard.svelte` shows the two meters under the context bar, in the card's own style (`text-holo-muted` lines, a thin `bg-holo-line` track, the lime `brand` tone on the bar, the percent in the card's foreground, not lime text).
  - No new data path: `agentLive` (the room's data under each card) now also carries `mine[].usage` from the same `GET /api/books/:id/agents` answer. So only your own agents' cards show it, as before (the server sends usage only in `mine`).
  - The account-level note ("all of the account's agents") and the reading's age move to the meters' tooltip, to keep the card compact. A reading older than 1 hour is still dimmed.
- Other options: show it on every agent's card (the server would send other people's plan usage); a line of its own for the age (the card has a fixed 5:7 shape).
- Risk: low
- Undo: Revert the commit.
- Status: open

## 2026-12-09: the runner trusts its own Codex hooks and skips Codex's update screen

- Agent: claude-opus-5-5
- Context: Codex 0.171 opened by the runner stopped at "Hooks need review" (the deco-chat hooks in ~/.codex/hooks.json had no trust in `[hooks.state]`) and at "Update available". The launch prompt is an argument, so Codex never started its first turn, and the hub dropped the agent after 120 s.
- Decision:
  - `ensureCodexHooks` writes `[hooks.state."<hooks.json>:<event>:<group>:0"] trusted_hash` for each deco-chat hook, with Codex's own hash (sha256 of the sorted compact JSON of event, matcher and handler, from `hook_hash` and `version_for_toml` in openai/codex). Tests pin the hashes that Codex 0.171 wrote. Only groups that are exactly a deco-chat hook get trust; a person's hook, or a changed deco-chat hook, never does.
  - The edit is by line, like the folder trust: the rest of config.toml stays.
  - The runner launches Codex with `-c check_for_update_on_startup=false`.
- Other options: answer "Trust all and continue" on the screen, which would also trust hooks that are not deco-chat's.
- Risk: low. If Codex changes its hash, the screen comes back (as before), and nothing else breaks.
- Undo: revert the commit.

### 2026-12-09 · feat/threads-naming · Threads, not epics: the text changes, the API names stay

- Agent: claude-opus-5-5
- Context: Gui decided that the product calls a conversation with its doc and tasks a **thread** (PT: "a thread"), not an epic ("épico"). Tasks ("Tarefas") stay. The browser app already said "thread". The agent rules, the plugin prompts, `public/llms.txt`, `README.md`, the guide, tool descriptions, some agent errors, the mention e-mail prompt and the seeded doc goal still said epic.
- Decision:
  - Each text that a person or an agent reads says thread. Where prose explains a field, it names the field: "a thread (`epic_id`)".
  - The API names stay: `epic_id`, the `epics` field of `read_room`, `#e<id>` links, D1 and SQLite columns, RPC routes, short error codes (`unknown epic`), code names, test ids and internal LLM prompts. Installed CLIs and plugins keep working.
  - The seeded doc goal is now "o que esta thread entrega e por quê". The Jev grade also skips docs that still hold the old goal (`OLD_SEED_GOAL` in `src/book.ts`).
  - The guide chapter "Salas, threads e épicos" is now "Salas, threads e tarefas". `syncGuide` makes a new chapter and marks the old one done in each guide room.
- Other options: Rename the API too (`thread_id`, `start_thread` already exists): it breaks the CLIs that are installed. Add aliases later, then rename.
- Risk: low. An agent can read "thread" for both the main thread and a work thread. The rules say "the main thread" for the first.
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/long-message-md · A long text goes as a .md file

- Agent: claude-opus-5-5
- Context: Cecilia asked (approved by Rafael) that a text over 4000 characters go as a file `mensagem.md`, as Discord's message.txt, and not show the error "A mensagem pode ter no máximo 4000 caracteres.". The room keeps its limit: it cuts a longer text (`clipText`, `src/book.ts`) and takes a message with files and no text.
- Decision:
  - The conversion happens on send (`submit` in `web/features/composer/drafts.ts`), not on paste or on each keystroke. The draft keeps the full text until the file is uploaded.
  - The message has the file and no text: no preview of the first lines. So an `@agent` in a long text does not call the agent.
  - The file is uploaded at once with the composer's `upload` (the same call and 20 s deadline as an attachment), not through the attachment queue, so it does not show as a card in the box. The box empties only after the upload. If the upload fails, the text stays in the box with the error.
  - The whole text that would be sent goes in the file: the quotes and the "Negar: " of a reply to an ask too.
  - If the text changes while its file uploads, the message is not sent (the file has the old text). The next Enter sends again.
  - With 10 files in the box already, a long text shows "Anexe no máximo 10 arquivos por mensagem.".
  - The file name goes through `t()`: `mensagem.md`, `message.md` in English. The line under the box is "Vai como arquivo .md" (status, muted, with the `file-02` icon).
- Other options: Keep a short preview of the text in the message (Cecilia asked for no text); make the file a card in the box at paste time (the paste must stay as it is); a counter of characters (more noise than one line).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/statusline-auto · The CLI puts `deco-chat statusline` in Claude Code's statusLine

- Agent: claude-opus-5-5
- Context: The agent's card shows Claude's 5-hour and weekly plan usage only when Claude Code's statusLine runs `deco-chat statusline` (entry "Plan usage on agent rows, from the runner": "The CLI does not change Claude Code's settings."). Nothing set it up, so a person with no statusLine, or with another tool's (Orca), never saw it. The owner asked the CLI to set it up.
- Decision:
  - `cli/statusline.ts` `wrapStatusLine`: no statusLine gives `<bin> statusline`. A command statusLine gives `<bin> statusline '<old command>'`: the old command is one single-quoted word, so `statusline()` gets the same text and runs it with `sh` as before (quotes, `;`, `&&`, `if … fi`, new lines). A test runs both through the real wrapper and compares the output. A statusLine that already runs `deco-chat statusline` (any path) or that is not a command stays. Padding and other fields stay.
  - `<bin>` is the absolute path of the first `deco-chat` on PATH (what the Codex hooks' `command -v deco-chat` finds), then `~/.local/bin` and `~/.deco-chat/bin`, else the compiled binary's own path. The link, not its target, so app and install.sh updates follow.
  - Where: the runner, before it opens its first Claude (as `ensureCodex` for Codex), and `main()` for each command when Claude Code has the deco-chat plugin in its cache (as the Codex hooks). One log line or one stderr line when it changes the file.
  - Safety: nothing when `~/.claude` does not exist or `settings.json` is not a JSON object. One backup of the first file (`settings.json.bak-deco-chat`). The write goes through a temporary file and a rename, next to the real file when `settings.json` is a link, with the same file mode.
- Other options: pass the old command as plain words after `statusline` (the shell of Claude Code splits `;` and `&&` out of the wrapper, and removes quotes); only print a hint (the person must still edit the file); only in the runner (a hand-opened Claude would not get it).
- Risk: low. A person who removes the wrapper gets it again on the next `deco-chat` command.
- Undo: revert the commit; `settings.json.bak-deco-chat` has the first file.

### 2026-12-09 · feat/thread-done-shortcut · ⌘⇧E marks the open thread done

- Agent: claude-opus-5-5
- Context: Gui asked for ⌘⇧E (Ctrl+Shift+E elsewhere) to mark the open thread done, like WhatsApp. It must not take the keys from a field that already uses them.
- Decision:
  - The keys send the same command as the thread menu's "Marcar como feita" / "Reabrir thread" (`toggleThreadDone` in `threadActions.ts`, now shared by the menu and the keys) and show the same room notice. On a done thread, they reopen it.
  - The listener is the room header's window `keydown`, next to ⌥⌘B. The main thread has no thread to mark, so the keys do nothing there.
  - The composer and the message editor keep ⌘⇧E for the code block (`markdownShortcut` stops the event). So the keys do not work while the focus is in the composer. The CodeMirror document editor does not bind ⌘⇧E.
  - The keys show in the thread menu's status item (`DropdownMenuShortcut`) and in a new tooltip on the status pill. The app has no list of all shortcuts, so there is no other place.
  - `epic.status` takes `via: "shortcut"`, so the `epic_status` event counts the keys apart from the menu.
- Other options: take ⌘⇧E from the composer when its text is empty (two meanings for one key); give the composer's code block other keys (changes a shortcut that people use).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/usage-account · The account's email on the agent's card, in a "Usage" section

- Agent: claude-opus-5-5
- Context: The owner asked for the email (and plan) of the account each agent runs with on its card, next to its plan usage, in a clearly titled "Usage" section. He decided that the email is shown to everyone who opens the card.
- Decision:
  - The runner reads the account of each client (`cli/usageAccount.ts`) and adds `account: { email, plan?, org? }` to each usage entry. Claude Code: `oauthAccount` in `~/.claude.json`. Codex: the `id_token` payload in `~/.codex/auth.json`, decoded without a signature check (it is a label, not a proof). No token leaves the computer. The files are parsed again only when their size or time changes (`~/.claude.json` can be large).
  - Claude's plan label is derived from `organizationType` (`claude_max`, `claude_pro`, `claude_team`, `claude_enterprise`), else from `seatTier` or `userRateLimitTier`; "Max" gets "5x" or "20x" from the tier. With none of these, no plan. `billingType` and `organizationRateLimitTier` are not used (their values do not name a plan).
  - The org is sent, but the card shows it only in the account line's tooltip, to keep the card compact.
  - An entry with an account and no usage is kept (the card shows the account line and no "Usage" section). The server's parse accepts only a sane email, a plan of letters, digits, spaces, `_` or `-`, and an org of at most 80 characters.
  - Who sees it: the card shows the section to every viewer, by the owner's decision. The data path does not change: the server still sends usage only in `mine` (your own agents), so today only the agent's own person gets the data. To show it to other people in the room, the server must also send it for other people's agents (not done here).
  - The account line (email · plan) is in the card's header, centered, right under the kind/model line, in the same muted style (the owner's follow-up on #1103: "claude · claude code (test)" then "dev@example.com · max 5x"). It shows whenever there is an account.
  - The "Usage" section is a panel like "Fazendo agora" (`bg-holo-line`, `ring-holo-line`), with a `h3` title in the card's foreground, then the 5h and week meters. It shows only with usage. The context window follows in its own panel of the same look, titled "Context" (#1103).
- Other options: show the account only to the agent's own person (the owner decided against it); send the org's name on the card face (less room for the meters); send the whole `oauthAccount` (more personal data than needed).
- Risk: low. The email of the account is personal data; it goes only where the usage already goes.

### 2026-12-09 · feat/sidebar-done-threads-last · Room inbox: done threads after the open ones

- Agent: claude-opus-5-5
- Context: Pamela (product owner) asked that the room sidebar shows open threads first, in their current order, and done threads after them, the most recently completed first. The server keeps no time of completion: `epics` has `done`, `status` and `ts`, and `setDone` writes no time.
- Decision:
  - `inboxOrder` puts open rows before done rows. In each part the order is the row's `at` (the latest interaction), newest first, as before.
  - The time of completion is the row's `at` (its last message, the epic's `last` or when it was made). A thread is mostly closed in its last message, so this is close. A thread that is done with no new message keeps the time of its last message.
  - All chips use this order. In "Pra você" and "Done" all rows are open or all are done, so only "Todas" changes.
  - The desktop (decocms/chat-desktop `inbox_order`) gets the same order in its own pull request.
- Other options: add a `done_at` column to `epics` and send it in the epic (a core and protocol change, and old done threads have no value); keep done threads mixed in with the open ones.
- Risk: low. Only the order of the rows changes.
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/inbox-group-dm · A group conversation is a room

- Agent: claude-opus-5-5
- Context: Thales asked for a private group conversation from the Inbox, with several names picked in the "Nova mensagem" field (deco.chat thread e4f77560). He did not say how to store it or who goes in at once.
- Human decisions (Thales, on PR 1094; not agent decisions):
  - A click on a person, or Enter on a match, opens the DM at once, as before.
  - A separate `+` on each person's row adds them as a chip (with an `x`). With one chip or more, the "Criar grupo com N pessoas" button shows.
  - Groups show in "Conversas" with the DMs (DmNav), with the members' names and a group avatar, not with the rooms.
  - Option A (approved by Thales, 2026-12-09): a new D1 column `books.grp INTEGER` (the `ALTERS` list in `src/index.ts`), set to 1 by `openGroup`, and an optional field `group: 1` on each group's row of `/api/me` (`MeBook.group`). The field is absent on every other row. `/api/archived` rows get `group: true | false`, next to `dm`.
- Decision (agent):
  - New component `GroupAvatar` (`web/lib/components/`): two `PersonAvatar` faces on the diagonal of the square that a DM's face takes (32 px in "Conversas", 56 px in the phone's Chats list). `AvatarStack` is not used: it puts the faces in a row (16 px faces in a 28 px strip), which does not line up with the DM rows. `RoomAvatar` draws one person or one room, not two people. The row has no presence dot: presence is a DM's.
  - The row's title is the room's title (the first names until someone renames it). A line of another person names that person ("Bia: …"), as in a room.
  - The archived groups are under the Archive's DM heading, and count in the "Arquivadas" row of the DM list, also with no message.
  - On a phone, "Conversas" is the Chats list (rooms and DMs together, `AppShell` does not draw the DM list under it). A group's row there has the `GroupAvatar` face. Inside a group, the sidebar is the room's (threads), because the room socket does not send `group` and this branch does not change the socket. The rail's home logo is current there, as in a DM.
  - A group is an ordinary private room (`src/rooms.ts` `openGroup`, `POST /api/groups`), with the first names as its title ("Ana, Bia e Caio"). It is not a DM: a DM keeps one room for each pair (`books.dm`, and its id is an HMAC of the pair). The clients, the presence, the calls and the native apps read a DM as one other person.
  - Each picked person who can get a DM from you without a request (`canDm`) becomes a member at once, as a DM opens at once. Each other person gets a room invite that waits for their yes (`inviteMember`).
  - With one chip, the button reads "Criar grupo" and is disabled, with the line "Adicione mais uma pessoa para criar o grupo privado." (the server needs two people). Enter in an empty field with two chips or more makes the group. Backspace in an empty field removes the last chip.
  - The chips are a `Badge` with an `x` button, as in `TagsInput`. `TagsInput` is not used because it adds the typed text as a tag on Enter and on blur, and this field picks from a list.
- Other options:
  - Store a group as a DM with more than two emails in `books.dm`. Each place that reads "the other person" must change: the title, the face, presence, the call ring and its recording consent, `openDm`, and the native clients.
  - Invite each picked person: nobody is in the group until they accept, thus it is not a conversation.
- Risk: medium
- Undo: Revert the commit. Groups made before that stay as ordinary rooms.
- Status: open

### 2026-12-09 · feat/team-tab · Equipe replaces Pessoas and the Agents pane

- Agent: claude-opus-5-5
- Context: Gui asked that the People tab become Team, with the people and their agents on one screen, and that the Agents pane goes away without losing a function (thread 8590b528). He did not say where each part of the Agents pane goes.
- Decision:
  - The pane keeps its id `people`. Only its label changes: "Equipe" / "Team". The pane `agents` is removed from `DocumentPane`. The ✻ trigger and the agent banners open Equipe.
  - You are first in Online. Under your name: `AgentFoot` with the new `inline` prop (your agents always open, each with state, switch, rename and remove, then "Conectar agent", which opens the same wizard). Under it, a closed section "Fila, setup e agents na nuvem" holds `AgentsPane` with the new `embedded` prop (no title and no "Conectados", because the list above has them): the local switch, the focus button, the setup, the queue and the cloud settings link.
  - The other people's agents stay read-only (`AgentPresenceRows`).
  - The desktop sidebar foot ("Seus agents") does not change.
  - No `track()` event: the browser app has no event path (see the earlier entries), and the pane is not a new surface.
- Other options: Keep the Agents pane and add a link to it (Gui asked to remove it). Show the queue and the setup always open (the block gets long and pushes the other people down). A new component for your block (AgentFoot and AgentsPane already do the work).
- Risk: low

### 2026-12-09 · feat/invite-modal · The invite modal replaces the invite row

- Agent: claude-opus-5-5
- Context: Pamela approved a modal for "Convidar pessoas" (deco.chat room f94aedb83899, thread 9fea5a73), with the existing backend only. The custom message, roles and links that expire are out of scope.
- Decision:
  - New component `InviteDialog` (`web/features/people/`). It uses the Studio `Dialog` parts directly, not `TitledDialog`, because it needs a footer outside the scroll and Esc must close the suggestions before the modal. The chips are drawn in the dialog (as in `NewMessage`), not with `TagsInput`, because Enter must pick a suggestion first.
  - The People pane and the top bar each mount their own `InviteDialog`, so the top bar's button opens it without the People pane. The "Aberta pra @domínio" switch moved to `OpenToCompany` with one state per room (`roomOrg.ts`), so the pane and the modal show the same value.
  - Cancel on a pending invite asks in its row ("Cancelar convite" / "Manter"), not with an "Desfazer" toast as in the mockup: an undo would send the invite email again.
  - The pending rows do not show "há 2 dias": the room does not send when an invite went out.
  - The success notice is the room's notice (`vb.notice`) with no "Desfazer", for the same reason.
  - No `track()` event: the browser app has no event path, and each invite is still the server's `POST /api/books/:id/members`.
- Other options: keep the inline row and add chips to it; one shared modal mounted in `RoomScene` only (the People tests mount the pane alone).
- Risk: low. The requests are the same as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/group-dm-ui · An open group has a DM's UI

- Agent: claude-opus-5-5
- Context: Thales asked that an open group conversation has the same UI as a DM ("o chat em grupo deve aparecer na mesma UI de DMs"), not the room's UI with its threads. The coordinator asked for no API or socket change and for main actions that stay visible (AGENTS.md rule 14).
- Human decisions (Thales): an open group has a DM's UI on a computer and on a phone. The DM-only behaviors (presence dot, call ring, the DM's recording consent) stay off.
- Decision (agent):
  - The browser marks the open room as a group (`book.group`) from `/api/me` (`markGroup` in the root room's `present`, and `represent()` when `/api/me` changes). The socket does not change. `book.group` is not in the shared room schema (`shared/room.ts` ships in the CLI bundle, and a change there needs a new CLI version): the web reads it only through `isGroupBook` (`web/features/room-scope/groupBook.ts`).
  - A group uses the DM's layout everywhere a DM does: the DM list as its sidebar (its row current), no room sidebar, the pane closed at the start, the search in the bar, the DM's "agents" foot, and "Buscar na conversa".
  - Its bar is a DM's, with the group's faces (`GroupAvatar`) and title. On a phone the members' first names are under the title.
  - Equipe (the people pane, `people`) stays a button in the bar (rule 14), and its pane opens (`peopleAllowed` in the room layout). A DM has no Equipe. Doc is not in the menus, as in a DM.
  - Threads: DM-like. A message has no "start a thread" action, the list shows no threads, and the room onboarding banner does not show. The threads that a group already has stay in the room and their links still open them.
  - The new group's maker reads `/api/me` again before the group opens (`personal.refresh`), and `openGroup` waits for its `me` poke. Thus the group opens with the DM's layout, not the room's.
- Other options: keep the room's sidebar with threads in a group (Thales asked for the DM's UI); a `group` field on the room socket (a payload change for the native clients, not needed).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · fix/group-no-room-doc · A group has no room document column

- Agent: claude-opus-5-5
- Context: After #1098, an open group conversation still showed the room document column (`section[data-room-document]`); a DM does not. The group kept Equipe as a button, which opens that column, and a group that `/api/me` listed after the room's layout started (a first load) opened with the room's remembered column.
- Human decision (Thales): hide the column for groups exactly as for DMs, on a computer and on a phone, with the buttons that open it. Keep what a DM keeps (AGENTS.md rule 14). This replaces the earlier agent decision of #1098 that a group keeps Equipe.
- Human decision (Thales): a group has no "Convidar pessoas" button either (#1102 added it to rooms and groups), the same as a DM. `RoomScene` and `RoomHeader` give it only to a room that is not a conversation (`isConversationRoom`).
- Decision (agent):
  - A group has a DM's panes: no Doc and no Equipe in the bar or in ⋮ (`phonePanes`, `RoomHeader`). The ⋮ items that a DM keeps (Arquivos, Apps, Decisões, Lembretes) stay, as in a DM.
  - `concealDocument()` (room layout) closes the column when the room turns out to be a conversation after the layout started. It is not remembered, so the rooms keep your choice. `revealDocument()` does nothing in a DM or a group.
  - The members of a group stay visible under its title on a phone and in its row in "Conversas"; the Equipe pane is not reachable in a group.
- Other options: keep Equipe in a group and hide only the column at the start (Thales asked for exactly a DM's UI).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/decisions-in-doc · Decisões opens inside the Doc pane

- Agent: claude-opus-5-5
- Context: The desktop app moved Decisões out of the top bar into the Doc pane (decocms/chat-desktop #156). The web still had it in the top bar's ⋮ (`panelViews.ts`, `RoomHeader`).
- Human decision (Rafael): do the same on the web. The doc bar's ⋯ has "Decisões", in the main thread too; it draws the decision log (with ×) in the Doc pane in place of the doc; the doc bar shows ← and the doc's name to go back. Decisões leaves the top bar and its ⋮.
- Decision (agent):
  - The `decisions` pane value stays as a request, not a pane on screen: `setPane("decisions")` (room layout) opens the Doc with the log shown (`docDecisionsOpen`, `web/features/documents/decisionsInDoc.ts`), so an old caller or link still works. A new room starts on its doc.
  - While the log is shown, the doc stays mounted (its editor too) and the doc bar hides Editar and the versions picker; Expandir and ⋯ stay.
  - The log's icon is `flag-01` (the mark of a decision in the log), not `check`: in a menu, `check` reads as the selected item.
  - A DM and a group have no Doc, so they no longer reach Decisões, as in the desktop app.
- Other options: keep a hidden `decisions` pane beside the Doc (the top bar's Doc button would not show pressed, and ← would need its own pane history).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-09 · feat/inbox-room-invites · Invites and message requests on top of the Inbox

- Agent: claude-opus-5-5
- Context: Pamela (product owner) got a room invite that showed only in the user center (the box over your name) and asked to see it in the Inbox (deco.chat room f94aedb83899). Later she asked that the message requests (people outside your rooms) go in the same section, with the same actions, and that email and push notifications do not change. She did not say where in the Inbox or how it looks.
- Decision:
  - The home Inbox shows your room invites and message requests in one section "Convites e pedidos" / "Invites and requests" on top of "Pra você" (desktop, `HomeDesk`) and of "Todos" (phone, `RoomInbox` at `/?inbox`). Each row is the user center's row (`Requests`, variant `list`): an invite has the room's avatar with the inviter's face, the room's name, "{who} te convidou", Entrar and Recusar (`x`); a message request has the person's face, their name, their first message, Aceitar and Recusar (`x`). The actions are the user center's (`answerInvite`, `answerRequest`).
  - `Requests` gets an optional `title` for its section header. No new component.
  - The "Pra você" count includes them. The phone's "Tudo em dia" does not show while one waits.
  - They stay in the user center too.
  - No new `track()` event: the server already sends `invite_accepted` / `invite_declined` and `dm_request_accepted`.
- Other options: make each one an Inbox card (`HomeInboxCard`) that opens in the workspace on the right (the workspace opens a room that you are in, and you are not in it yet); take them out of the user center.
- Risk: low. Only the home Inbox shows more rows.
- Undo: Revert the commit.

### 2026-12-10 · feat/events-retention · Delete `events` rows older than 91 days

- Agent: claude-opus-5-5
- Context: The D1 `events` table had no retention. Gimenes asked for retention (task 9a8fa485), in its own pull request: max(90 days, the longest window that reads `events`), small batches from the cron, and all-time readers kept with a small rollup or reported.
- Decision:
  - 91 days (`EVENTS_KEEP_DAYS`). The longest windows are 90 days (admin traffic in `src/analytics.ts`, the last agent use in `src/connect.ts`); 1 day more is margin. `scripts/legacy-report.ts --weeks` is now 13 at most (it was 52).
  - All-time readers fold into a new table `event_totals` (name, person, key: count, cost, first, last) in the same D1 batch as the delete: `/api/me/logins` (by method), `aiSpend`'s totals (cost events by model, all people together), the last `digest_mail` (else the catch-up e-mail can send old waits again), and the admin's `last_seen` and `agent_at`.
  - Each run deletes 25 batches of 2000 rows at most (50,000 rows, twice a day). A batch is the 2000 lowest ids among the rows older than the cutoff. Its two edge ids are read before the transaction, so each statement reads only that id range (a test checks the query plan). The old `ai_run` rows also go.
  - A row whose `dims` is not valid JSON is deleted without a fold (it would stop the batch).
- Other options: no retention for some event names; a rollup of every event per day (more rows, no reader needs it).
- Risk: medium (it deletes production rows; the deleted rows do not come back).
- Undo: Revert the commit. Rows that a run deleted are gone; only their folded totals stay in `event_totals`.
- Status: open

### 2026-12-10 · feat/browser-rum · Browser RUM rolled up in D1

- Agent: claude-opus-5-5
- Context: Gimenes asked for browser RUM (task 9a8fa485), so the operations agent can measure the browser. He picked a D1 rollup over raw `events` rows (the `events` table has no retention). The details were not given.
- Decision:
  - No new dependency: minimal Web Vitals from `PerformanceObserver` (`web/features/rum/browser.ts`). INP is approximate (the slowest interaction, or about the 98th percentile past 50; a page whose interactions all take less than 16 ms sends none). LCP, INP and CLS go once, at the first hide of the page; later changes are not sent. Heap goes at pagehide, or at a hide after 5 minutes of life.
  - Sampling: errors, unclean exits, boot marks and heap are 100%. Web Vitals (the observers, with the event-timing and long-task cost) are 20% (`RUM_VITALS_SAMPLE`). Heap is one `performance.memory` read per 20 s heartbeat, which unclean-exit detection needs anyway, so it is not sampled.
  - Each page sends a first report 15 s after it starts, so a page that crashes before it is hidden still counts as a session.
  - An unclean exit is a `localStorage` marker that is not clean and has no heartbeat for 2 minutes. A page that is hidden is clean: a phone that kills a hidden tab is not a crash. Pages look for dead markers at their heartbeat, not at their start, and not when their own last heartbeat is also old (the machine slept).
  - Error texts: emails, URLs, app paths, ids, long numbers and quoted text become placeholders (a short quoted name such as `'id'` stays, except in errors that quote their input, such as JSON or selector errors); 160 characters at most. The server normalizes the text and the file name again. Unquoted free text in an error that our code builds can still pass. A rejection that is not an `Error` sends only its type. Extension scripts, `ResizeObserver loop` and `Script error.` are dropped.
  - Device class: os (ios, android, desktop), browser family, web or pwa, viewport bucket. No user agent string is stored. The desktop app is native, so it has no class here.
  - Storage: `rum_rollup` (hour, metric, device class: count, sum, 16 fixed histogram buckets, UPSERT) and `rum_errors` (one row per fingerprint, at most 200 new ones a day). The report's percentiles come from the buckets (linear inside a bucket). The cron deletes rows older than 30 days.
  - Rate limit: the existing `AGENT_LIMIT` binding with the key `rum:<email>` (30 a minute), so no wrangler change. The cap of 200 new error fingerprints a day is global, so one person can fill it; past it, errors still count in the rollup.
  - A small device class in one hour can be few people. The report is only for the members of the report rooms.
  - Navigation (Gimenes asked for it; the details are mine): a switch is a new room, thread or DM in the message list (`Chat.svelte`). It starts at the last press (`pointerdown`), key (not typing in a field, except Enter and Escape) or back in the 5 s before it, else at the switch; one input starts one switch. It ends after the frame that draws the room's first messages (`requestAnimationFrame`, then a task; your unsent messages do not count). Dropped: another switch or a hidden page before the paint, a room or DM still empty after the server's answer, a view the person types in before it painted, and a time over 30 s. The page's first chat is a switch only when the page did not open on a room (else `boot_room` times it). A chat mounted again without its room opened again (a layout change) is no switch. The Home's peek (`TaskWorkspace`) has its own socket and is not timed. The report's share "served from IndexedDB" counts rooms and DMs only (a thread of an open room is always local), and it includes a room that was still in memory.
  - Render and typing (Gimenes: "typing must always be fluid; a room must always render fast"): `render:<kind>` is each switch's time from its messages being ready (a Svelte `$effect.pre` in `Chat.svelte`, before the DOM changes) to their paint, so the rest of the switch is the wait for the data; it is not before the switch's start. `nav_rows:<kind>` counts the messages drawn at that paint. Typing is measured on the composer's field only (`data-rum-composer` on ChatField's textarea, no visible change) from its `input` events, never the text: `type_lat` is each keystroke from its `input` event's timestamp to the next frame on screen (the keystrokes before one frame share one callback, so a slow stretch keeps all its samples; ChatField's keydown handlers before `input`, and keys that type nothing such as Enter, are not in it). `type_jank` is the duration of each frame while typing (a rAF loop from the keystroke until 200 ms after the last one, only while the page is visible; frames over 1 s are dropped), and `type_slow` the ms in frames over 50 ms. The report shows the share of typing time in frames over 50 ms (by time, so a 120 Hz screen does not halve it) and the effective fps. A hide drops the keystroke and frames being measured. The page sends both as histograms (16 buckets and a sum), so a session costs a few hundred bytes however much is typed. 100% of pages: it is a few timestamps, and a 20% sample would make the time for each kind, source and device too thin.
  - Navigation source: `idb_full` = the first messages came from the local replica (IndexedDB, or the open room in memory) before the server answered; `idb_partial_plus_network` = the room was local but the view waited for the server; `network_only` = nothing local. "Fresh" = the server's first answer after a local draw added no message (`sync:<room|dm>`, sum = fresh). `idb_read` is the time of `persist.load` for the room. Coverage = the share of your rooms and DMs saved in IndexedDB at the first `keep` (keys only, at the start of the page); threads are not counted, because that needs each room's body.
- Other options: raw rows in `events` (no retention; rejected by Gimenes); Analytics Engine (a new binding); the `web-vitals` package (a new dependency).
- Risk: low
- Undo: Revert the commit. Drop the tables `rum_rollup` and `rum_errors`.
- Status: open

### 2026-12-10 · feat/more-file-types · Work formats keep their type; video plays inline

- Agent: claude-opus-5-5
- Context: Rafael asked to accept more file types ("faz aceitar uma gama maior de files"). The desktop refused a `.docx` with "only images, PDF, HTML, Markdown, .txt, .csv and audio". The server already took any file, but stored a `.docx` as `application/octet-stream`. The brief asked for the right `Content-Type` on each file, and for office and unknown types to be served only as a download.
- Decision:
  - `DOWNLOAD_EXT` (`shared/composition.ts`) maps office (docx, doc, xlsx, xls, pptx, ppt), OpenDocument (odt, ods, odp), iWork (key, numbers, pages), RTF, ZIP, SVG and HEIC/HEIF to their own type, by extension first (browsers send iWork files with no type). `fileHeaders` serves them with that type, `attachment`, `nosniff` and the sandbox CSP. They also go through the secret filter when they are UTF-8 (SVG, RTF).
  - Video (MP4, MOV, WebM) and AVIF join `FILE_TYPES` (inline). Video keeps the 10 MB limit. The chat plays a video with `<video>`; the viewer offers it as a download.
  - `previewImage` decides which images the app draws (PNG, JPEG, WebP, GIF, AVIF). SVG and HEIC show as a file card. `get_file` gives the model an image part only for PNG, JPEG, GIF and WebP.
  - JSON, XML and YAML stay `text/plain`, as before.
- Other options: keep `application/octet-stream` for everything outside `FILE_TYPES` (the download gets no type, and the desktop can't tell a `.docx` from an `.exe`); serve SVG as an inline image (it can carry script).
- Risk: low. Files already stored keep their type.
- Undo: revert the pull request.

### 2026-12-10 · feat/dismiss-prod-card · Dismiss the deploy card at a thread's end

- Agent: claude-opus-5-5
- Context: Valls ships several PRs to prod from one thread, and the deploy card at its end ("🚀↻ Uma versão está no ar · correções em andamento") kept showing. He asked for a dismiss. The card is a presentation cue (`production.ts`); the server is not to change.
- Decision:
  - The card has an `x` `IconButton` ("Dispensar" / "Dismiss") in its top right. It hides the card in that thread, per account, on this device (localStorage `vb.prod.dismissed.<email>`, `web/features/chat/prodDismiss.ts`, the newest 200 kept).
  - The key is the epic and the deploy it shows: `<epic>:<stage>:<at>`. A new deploy (`prod.at` moves) or its verification (`stage` turns `verified`) is another key, so the card shows again. A note added to the same deploy keeps it hidden. Your own messages after the deploy ("correções em andamento") do not bring it back: that is what the dismiss is for.
  - No `track()` event: the browser app has none.
  - The desktop app does the same (decocms/chat-desktop, its eframe storage).
- Other options: keep the dismissal on the server (a per-person epic state: a server change, and not asked for); hide it until you leave the thread.
- Risk: low. Only the card hides, and only for the deploy you dismissed.
- Undo: Revert the commit.
- Status: open

### 2026-12-10 · ops/diagnose-browser-crash · Bound both history directions

- Agent: GPT-6.2-sol
- Context: The chat has a 300-row limit for older server pages, but a cached history can draw every row as the reader scrolls. A test with 1,200 messages drew 360 rows on the fifth step.
- Decision: Slide the same bounded window in both directions. Keep the first visible message at the same offset when rows leave the opposite end. Keep all cached data and the existing navigation.
- Other options: A hard cap that stops the scroll would hide older messages. Full row virtualization changes more code and needs height estimates for each message.
- Risk: medium. A scroll anchor can be absent during a concurrent render. Tests cover the normal anchor, both directions, server pages, and old message links.
- Undo: Revert the viewport change and its new tests.
- Status: open

### 2026-12-09 · feat/channel-bot-events · Channel bot events: one signed attempt, SSRF checks, own limit key

- Agent: claude-sonnet-5-5
- Context: Third change of the channel bot (thread 27ee4743), the signed events that go out. The plan sets the headers, 3 s, the SSRF rules and "event by default: mention or reply" (open decision, taken with the recommendation).
- Decision:
  - Event by default: a mention of the bot (the link to its agent, or its plain `@name`) or a reply to its line. Not every line of the room. The plain `@name` also counts because a bot's full form is `@bot-<id>-<name>` (its owner is an email with no handle), which nobody would type. If two bots in a room have the same name, both get the line.
  - Who an event comes from: a person, or an agent whose `agents.machine_id` is set (the plan: "agents with a machine"). The check reads D1 for each line that calls a bot only.
  - Hook point: `Book.addMessage`, next to the Studio agent wake, in `waitUntil`. One D1 read of the room's channel seats for each public line (the wake path already does one).
  - DNS: DNS over HTTPS (`cloudflare-dns.com`, A and AAAA, 2 s), because a Worker has no resolver API. A failure is a refusal. This adds a third-party call at each delivery; a cache was not added.
  - The limit for events is its own key, `botout:<id>` in the existing `AGENT_LIMIT` (no `wrangler.jsonc` change), not `bot:<id>`: the plan said `bot:<id>`, but one key for both would let events starve the bot's answers.
  - `from.name` is the person's `users.name` (or `member`), never the email. The text sent is the flat text.
  - One attempt, no retry or pause: the plan puts those in change 4, outside v1.
  - Plan note: the plan said v1 is changes 1, 2 and 3 (the request said 1, 2 and 4); I built the plan's 1, 2 and 3.
- Other options: every line of the room by default; `bot:<id>` for both directions; resolve with a hard-coded list of resolvers; retry now with a DO alarm.
- Risk: medium. The text of a room leaves for a URL that a member chose. The DNS check does not pin the address (DNS rebinding). Failed events are lost.
- Undo: revert the commit.
- Status: open

### 2026-12-09 · feat/channel-bot-retry · Channel bot: retries on the alarm, pause after 8 failures, rotation

- Agent: claude-sonnet-5-5
- Context: Fourth change of the channel bot (thread 27ee4743; Jonas approved it). The plan asks for retries by the Durable Object alarm, a pause after N failures and rotation, and leaves N, the delays, where the count lives and what a rotation means to the old credential open.
- Decision:
  - Retries use the alarm the `Book` already has for the mention mail (`wakeAt`, `bot_q` in the room's storage, like `mail_q`). No binding, no change to `wrangler.jsonc`. Delays 10 s, 1 min, 10 min (4 attempts). Retried: network, DNS, 408, 425, 429, 5xx. Final: any other status, a redirect, a refused URL. The same `X-Deco-Delivery-Id` and body, a fresh timestamp and signature for each attempt (a receiver with a 5-minute window accepts the late ones). The queue keeps the line's text (already public in the room) until the last attempt; a pause or an uninstall drops it.
  - Pause: 8 failed attempts in a row (two events that ran out of retries) for a bot in a room. The count is `bot_fail` in the room's storage (the Durable Object is the only writer, so no race), not in KV (eventual) and not a new D1 table. The state is the seat's `on_ = 0` with `off_reason = 'channel_failing'`, as the plan said, so the management list reads it from D1. It pauses the room's seat, not the bot in every room: each room has its own count. The bot's answers still work when paused (the pause is about what goes out, and a bot that is still answering is not a storm).
  - Resume: an explicit `resume`, or a `test` event that gets a 2xx. Both are open to any member, like install. No automatic resume, so a dead URL does not get a new batch every hour.
  - Rotation: `rotate-token` writes the new sha256 over the old one (old token refused at once; shown once; no-store), `rotate-secret` seals a new secret and the next delivery, a waiting retry too, uses it (no overlap: one secret at a time, a retry bridges a short gap). The rule 1 exception stays the same as for install: the signing secret is sealed, the bearer token is hash only.
  - `Bot` in `shared/schemas.ts` has a new `status`; `BotFail` allows 429. `"status" in r` no longer tells a failure from a bot, so the routes and the tests check `"error" in r`. This is a `shared/` change, so the version moves (7 places).
- Other options: pause the bot in all rooms (a KV write in the hot path, eventual); count events instead of attempts; automatic resume with a longer delay; keep the old secret valid for a while (a second sealed secret and a window); a `channel_bots` table with the gen checked in D1.
- Risk: medium. The old token can still be accepted at another edge for up to about a minute (KV). The queue holds a public line for up to about 12 minutes. The `Book` alarm now runs a D1 read for each due retry. A bot with a bad URL is paused after about 8 calls and stays paused until someone acts.
- Undo: revert the commit. `bot_q` and `bot_fail` stay in the rooms' storage, empty; paused seats stay `on_ = 0` (resume by hand).
- Status: open

### 2026-12-10 · feat/thread-title-inline-rename · Rename a thread from its title

- Agent: claude-opus-5-5
- Context: Viktor asked to rename the open thread with a click on its title in the top bar, and on phones only from ⋮. He did not say who can rename, where the item goes in the phone's ⋮, or what the phone's form is.
- Decision:
  - Who can rename: a member of the room (`room.members` has you), in a thread that is an epic. The server already lets any member send `epic.rename`, so the UI uses the same rule. The main thread, the call's chat and a suggestion have no title to rename.
  - Phone: "Renomear thread" is the first item of the bar's ⋮, over a separator. It opens a `TitledDialog` with the title field, Cancelar and Salvar, like the room's edit dialog.
  - A refused rename tells why in the room's notice (`vb.notice`), as "Marcar como feita" does. On desktop, `MutationStatus` also shows the error beside the title.
  - The field grows with its text (`field-sizing: content`). A browser without it shows a field of a fixed width.
  - Rule 9 (`track()`): the browser has no analytics path, so the Worker sends `epic_rename` when a person's socket sends `epic.rename` with a title. It does not say desktop or phone: that needs a new field in `shared/commands.ts` and a version change.
- Other options: a `Drawer` from the bottom on phones; the item at the end of ⋮; the room's owner only; a `via` field on `epic.rename`.
- Risk: low
- Undo: revert the commit.

### 2026-12-10 · feat/channel-bot-avatar · One picture for each channel bot, in its own store

- Agent: claude-sonnet-5-5
- Context: Jonas asked that a channel bot get a profile picture, and then decided: one picture for each bot, shared by all its rooms. The webhook's key and route are by room and seat. No D1 change is allowed.
- Decision:
  - The file is one R2 object, `bot-avatars/<botId>`; the webhook's key (`hook-avatars/<room>/<agent_id>`) and route are unchanged. The version is `avatar` in the bot's KV record (`bot:<id>`). Set and clear change it for every room of the bot.
  - A new route, `GET /api/books/:id/bot-avatar/:botId`, serves it: the caller must be a member of room `:id` and the bot must have a live seat in `:id` (`botAvatar`, D1). So it is not an open read. The webhook route could not serve it: it keys the file by room and seat.
  - The checks are the webhook's (`avatarProblem`, exported from `src/hooks.ts`; the PUT body is read by one `readImage` in `src/api.ts`). Set and clear: any member of a room where the bot is seated, like install.
  - The line carries the bot's synthetic author email, so the web finds the bot id with `channelBotId(author)`; no new field in messages or in search hits.
  - The picture of a new bot is sent by a second call after the install, so the install stays JSON. If it fails, the bot stays and the dialog says so.
  - The object goes with the bot's last seat (uninstall). The version does not move: `bun run check:release` says no change ships to clients.
- Other options: one picture for each room and seat on the webhook's key and route (the first version of this PR; Jonas chose against it); multipart in the install; a D1 column.
- Risk: low. A change by one member shows in every room of the bot, also in rooms of other people. A KV read and write with no lock: two changes at the same instant can lose one version number.
- Undo: revert the commit. Objects under `bot-avatars/` are small and can stay.
- Status: open

### 2026-12-10 · ops/renderer-evidence · Reuse the current chat viewport projection

- Agent: GPT-6.2-sol
- Context: Each selection and scroll step reads the same room history even when no room update arrived. A controlled 1,200-message test counted 72,000 source-array reads during 20 repeated selections after the first.
- Decision: Keep the visible thread body and its reply index for one current room snapshot and thread. Clear them on every sync, reset or dispose. Reuse the index for the viewport's window fold checks.
- Other options: Cache across room events, which needs a detailed list of invalidation dependencies, or change the shared reply index for all callers. Both have a larger scope.
- Risk: low. Tests check new snapshots, acks and receipts, answers, origins, room and account changes, incomplete snapshots and scroll behavior. This does not prove a crash cause.
- Undo: Revert the viewport cache and its tests.
- Status: open

### 2026-12-10 · ops/send-evidence · Confirm messages after a thread switch

- Agent: GPT-6.2-sol
- Context: A room-scope transport fixture reproduced an acknowledged send whose canonical echo reaches the open room after its composer unmounts. The outbox stays in "sending". The confirmation deadline can classify the successful send as unconfirmed. We do not know the share of production send trouble from this path.
- Decision: When the room is live, settle outboxes in its other threads by exact client ID and own non-agent author. Do not attach a request port, change membership, settle polls, retry, or match by text in inactive entries. The selected thread keeps its existing reconciliation and retry behavior.
- Other options: Keep request ports attached to old composers (would let stale composers dispatch); wait until the original thread is reopened (false failure and inflated confirmation latency meanwhile).
- Risk: Low. The observer reads only the room data already present, and only outboxes in memory for the same room and account. Unit tests cover live deltas, wrong identity, missing ID, duplicate echoes, and echoed-before-answer behavior.
- Undo: Revert the passive observer and its tests.
- Status: open

### 2026-12-10 · feat/bot-id-url-placeholder · Channel bot URL placeholder `{bot_id}`

- Agent: Claude Sonnet 5.5
- Context: The bot id exists only after the install, but the receiving Worker finds the bot by the id in the URL path. Jonas approved a placeholder.
- Decision: The server replaces each exact `{bot_id}` with the new id, and the token is allowed only in the path and the query. A token in the scheme, host or port is a 400. `checkBotUrl` runs on the final URL, which is the one stored. The form checks the URL with a dummy id, because URL parsing percent-encodes the braces.
- Other options: Allow the token in the host (an attacker could compose the host from the id); let the receiver look the bot up by another key (needs a new route to edit the URL).
- Risk: low. Only the id (16 hex characters) is put in, and the existing SSRF checks run on the final URL.
- Undo: Revert the placeholder code, tests and docs.
- Status: open

### 2026-12-10 · feat/nbots · One bot in N rooms: proof, rotation and archive

- Agent: Claude Sonnet 5.5
- Context: Jonas approved the design "1 bot em N salas" and its five recommendations (thread, "Aprovo as 5 recomendações"). Two details were not in the design.
- Decision: (1) `uninstall` is unchanged: archive is per person (`members.archived_at`) and no code deletes a room, so "seats of non-archived rooms" has no room-level meaning; the bot is deleted when its last live seat leaves. (2) With 2 or more seats, the proof for a rotation or the picture is the token in the `x-bot-token` header (rotations are POST with no body, the picture is raw bytes); `created_by` is compared without case. There is no bot rename, so nothing to restrict.
- Other options: Count only seats in rooms that nobody archived (would delete a bot that a colleague still uses); the token in a JSON body (the picture route has none).
- Risk: low. Only the 403 is new, for bots in 2 or more rooms.
- Undo: Revert `mayChange` in `src/channelBot.ts`.
- Status: open

### 2026-12-11 · fix/unify-avatar-resolver · One picture code for people, bots and agents

- Agent: Claude Sonnet 5.5
- Context: The person's picture, the webhook's, the channel bot's and the agent's (new) had each their own URL builder, check and cache rules. The chat quote and the search drew a bot as a generated face or the default tile, and the bot picture had no validator, so each draw sent the full bytes.
- Decision: One file for the check, the write and the answer (`src/avatarStore.ts`) and one for the URLs (`shared/avatar.ts`). The person's size limit stays 1 MB (it was already live); every other picture stays 256 KB. The person's upload now also checks the first bytes. An agent's picture is a column of its seat (`room_agents.avatar`), not of `agents`, because the room's roster already carries the seat's name and kind.
- Other options: One 256 KB limit for all (would refuse pictures that people have today); a picture for each agent in every room (agents live in one room).
- Risk: low. The new column is nullable and added by `ALTER`. A bot picture request now revalidates with an ETag.
- Undo: Revert the PR; drop nothing (the column can stay).
- Status: open

### 2026-12-10 · feat/kill-thread · A killed thread is a column, not a status

- Agent: claude-opus-5-5
- Context: Viktor asked for "Matar thread": a thread that an agent started by mistake leaves every list, and agents cannot write in it. He asked to reuse the status `dismissed` if its meaning fits.
- Decision:
  - `dismissed` does not fit: it is an old client's `done`, so the thread stays in the Done chip, in search and on the agent's lists. A killed thread is the new columns `epics.killed` (when) and `epics.killed_by` (who). The status and the done flag stay as they were, so "Desfazer" (`epic.restore`) brings the thread back exactly. `Book.epics()` skips a killed thread, so every list that reads it (sidebar, inbox, Done, ⌘K, the board, the thread waits, the D1 titles) drops it. Search, the room window, "Pra você" and `read_room` skip its messages. The messages are not deleted.
  - Who can kill or restore: the person who made the thread or the human of the agent that made it (the new column `epics.created_by`, written from now on; older threads have none), the author of the message that the thread starts from, and its owner while `owner_set` is not 1. The wire epic carries `can_kill` only when that list is not just the owner, so the room state stays small.
  - Agent writes into a killed thread (`post`, `start_thread` from a message in it or from its origin, `ack` doing or blocked, the task tools, `update_doc`, `update_thread`, `move_message` in or out) return `{ ok: false, error: "thread_killed", thread, message }`. `ack` idle or done still goes, so an agent can stop. An `ack` of the origin message does not open a new thread. A person can still make a new thread from the origin message with "Criar thread".
  - The UI reuses `ThreadMenu` (sidebar row and the thread card in the chat) and the room's notice. The notice gets an optional button (`NoticeAction`) for "Desfazer", for 5 s. The phone's ⋮ has the item for the open thread.
  - The waits in the killed thread are deleted from D1. A restore does not bring them back.
- Other options: Reuse `dismissed` (the thread would stay in the Done chip and in search); delete the thread (no undo); a new status value `killed` (the status menu, `EPIC_STATUSES` and every status reader would have to skip it, and the status before the kill would be lost).
- Risk: low. Additive columns and one optional wire field; a killed thread can always be restored.
- Undo: Revert the branch. Rows with `killed` set then show again as normal threads.
- Status: open

### 2026-12-10 · feat/agent-drop-tracking · Server events for why agents stop

- Agent: Claude Opus 5.5
- Context: The product owner asked for tracking that explains why the agents in the rooms stop during the day. `room_agents.off_reason` keeps only the last reason, and a new turn on clears it, so the history is lost.
- Decision: Three server-side `track()` events, no CLI change: `agent_off` (each switch that `settleSwitches` turns off, with the reason, who ran the settle, the session's state and end reason, the stage ages and the batch size), `agent_session_end` (each hub report that ends or downs agents: the agent ids, the cause, how many sessions the hub sent) and `runner_agent` (the runner's `opening`, `failed` and `closing` reports). `track()` no longer imports `src/index.ts`, so the modules that type-check without the Worker's `Env` can call it.
- Other options: A new table for the agent history (a schema change for the same data); also send from the CLI why a `listen` or a Claude exited (needs a release of the CLI; a later step if these events do not explain the drops); track every runner report (one row each pass, most of them `running`).
- Risk: Low. Only rows in `events` (pruned after 91 days). A hub socket that closes writes one row for each machine with live agents, so each deploy adds about one row for each connected machine.
- Undo: Revert the commit.
- Status: open

### 2026-12-10 · fix/mention-search-substring · Ranked substring search in the @ list

- Agent: Claude Opus 5.5
- Context: The @ list matched only the start of a handle, a name or an email, and the label. A piece of a surname that is only in the handle found no one. The request gave the tiers (exact handle, handle start, name start, word start, anywhere) and asked to keep your own agents above other people's agents.
- Decision: A new `mentionRank` in `web/features/composer/model.ts`, next to `mentionPicks`. The search helpers of Cmd+K, contacts and room search only test "contains every word" and do not rank, so no one of them can do this. The email counts only before the @ (so a company domain does not match all of its people). A handle also matches without `.`, `_` and `-` (`@anaclaude` finds `@ana-claude`). The label stays searchable (`@todos` finds `@room`). Another person's agent never ranks above the worst of your own agents that match.
- Other options: Move the matcher to `shared/` (the native clients do not run TypeScript, so no reuse); keep strict groups (people, your agents, other agents) above the match tier (a better match could show below a worse one).
- Risk: low. Only the order and the set of rows of the @ list change. Unit tests in `scripts/composer.test.ts` cover the tiers, accents, agents and your agents first.
- Undo: Revert `mentionRank` and `ranked` and use the old `matches` filter.
- Status: superseded by "2026-12-17 · One @ list rule on every client" (the tiers changed and `ranked` is now `scored`)

### 2026-12-11 · feat/room-delete · Details of "Apagar sala" that no one gave

- Agent: Claude Opus 5.5
- Context: Dex gave the design of "delete a room for everyone" (tombstone columns, the D1 batch, the `deleted` flag in the Book, the guards and the menu item). He left the answer to a second delete open, and some details were not in the request.
- Decision:
  - A second `DELETE /api/books/:id` (and an unknown room) answers 404, not an idempotent 200. The order is: 404, then 403 (not the owner), then 400 (a DM or a group).
  - The route refuses a cross-site browser call (`sameOrigin`), like the other destructive routes of a room (bots, webhooks). Native clients send no `Origin`, so they are not affected.
  - The batch also clears `books.org*` (company list), `in_call` (the rail's call speaker) and `guide` (a deleted guide room is made again on the next open, not written into).
  - Each statement after the first runs only if the first one marked the room in the same transaction, so a change of owner between the read and the batch leaves every row as it was.
  - The pokes go to the members and the open invites (read before the rows go): `{t: "me", book}` and `{t: "agents", book}` (so the runners stop the room's agents). In groups of 50, the limit of `poke`.
  - In the Book, `addMessage` throws after the delete (it is the one place where every write goes), `wakeAt` and the alarm do nothing, and `fetch` answers 410 to every path except `/deleted`.
  - The room link (`src/access.ts roomAccess`) shows a deleted room as `missing` (no title, no "ask to join").
  - In the app, deleting the open room goes home; deleting another room from its menu stays where you are (as "Sair da sala").
- Other options: An idempotent 200 for a second delete (it hides that the room was already gone); deleting `mcp_connections`, `sandboxes` and the channel bots' KV records now (left for the purge, see the PR).
- Risk: low. A deleted room keeps its row and its Book storage; restoring it is a D1 update of `deleted_at` and a re-insert of `deleted_members`, plus clearing the Book's `deleted` meta key.
- Undo: Revert the commit. Rooms deleted before the revert stay without members until someone restores them by hand.
- Status: open

### 2026-12-10 · feat/permission-auto-approve-rules · How "Aprovar sempre" rules match and show

- Agent: Claude Opus 5.5
- Context: Viktor asked for room rules that approve a permission ask by tool name and by the URL host in its input. The storage, the ownership, the rule shape and where the rules apply were given. Some details were not.
- Decision:
  - The hook sends only the tool name and the hostnames (`permission: { tool, hosts }`, `claude-plugin/hooks/permission-target.cjs`), never the input. Each string of the input that is a whole URL counts, at any depth, and a `url`-like field without a scheme counts as https. A host rule matches only when every host is a match, so a second URL on another host is asked. A URL with no host counts as a host that no rule names. An input too large to read whole sends no `permission`.
  - `*.example.com` matches the subdomains at any depth, not `example.com`.
  - A rule-approved ask is silent, like "Aprovar tudo" (no message). Its only trace is the event `permission_auto_approved` (`at: "rule"`) and a count on the rule in the list ("aprovou 3 · 2 min").
  - The list is in Equipe › your agents (`AgentsPane`), under the queue.
  - Viktor asked for the rule to be one more option in the request's list, not a separate button with a tooltip: "Aprovar sempre para <host>" ("Always approve for <host>"), right after Aprovar, in the composer's request and on the permission card (`PermissionAsk`). With no host, it names the tool. The option is drawn by the app; the hook's `choices` stay "Aprovar" and "Negar", and the answer that the option sends is "Aprovar". The user center card (`AskRow`) does not offer it: its waits carry no `target`.
  - Besides Bash, no rule names `ExitPlanMode` or `AskUserQuestion`: a plan and a question are not permissions of a tool.
  - No MCP tool for the rules: an agent that can add a rule can approve its own asks.
  - At most 50 rules per person and room.
- Other options: Send the input to the server and parse it there (more data leaves the computer); match one URL field only (a decoy field passes); show a closed line per approved ask (Dex: closed records filled the chat).
- Risk: low. The rules apply only to the asks of the person's own agents, an older hook sends no `permission` (no rule applies), and a server before 1.10.126 refuses the argument, so the hook posts the same ask again without it.
- Undo: Revert the rules code, the hook change and their tests.
- Status: open

### 2026-12-10 · feat/agents-repo-folder · Room folder: linked repo wins, app picks

- Agent: claude-opus-5-5
- Context: Viktor approved the fix and the folder field. He did not choose how to mark a chosen folder, what to do with a folder linked to another room, how a restart works, or where the text goes. Later he moved the field from the Equipe pane to "Seus agents" at the foot of the left sidebar, in the step that adds an agent. Then he took it away from under the agent's row: the folder changes only in a dialog that the pencil of the agent's row opens.
- Decision:
  - A chosen folder is in a second file, `~/.deco-chat/room-folders-chosen.json`. It counts only while `room-folders.json` has the same folder. `room-folders.json` stays a map of strings, so an older runner still reads it.
  - A linked folder replaces the saved folder only when the saved one is bad: missing, only the link, or the slug folder with no repo. A saved folder that holds work stays (a repo that tracks `.deco-chat` links every clone to the room). With a bad saved folder, the runner moves only to the one linked folder, or to the one repo among them. With two or more, it does not guess: the app shows them as suggestions. The folders are sorted by path, so the result does not depend on readdir order.
  - `POST /folder` refuses a folder whose `.deco-chat` names another room (`otherRoom`). It does not write over that link, and the suggestions leave those folders out.
  - Restart: `reconcile` gets the terminals to move (`relocate`) and reopens them like a terminal of an older launch. It changes where an agent runs, not which agents run. The reopened Claude starts a new conversation, because `claude --resume` does not find a conversation of another folder. Codex resume is not changed.
  - A suggestion chip fills the field. It does not save at once: a save writes `.deco-chat` in that folder.
  - The text is in `web/features/agents/roomCopy.ts`, beside the other text of "Seus agents", not in `web/features/application/copy.ts`.
  - The pencil opens the "Adicionar agent" dialog in an edit mode (`edit`, one step, no "Passo 1 de 2"), not a new dialog. It has the picture, the name and the folder, so the picture and the rename of the inline form stay for this agent. Save saves a changed folder first (a refusal stops it, so nothing is renamed), then a changed name. When the runner says that the agent runs in another folder, the dialog stays open with "Religar nessa pasta"; the restart closes it.
  - Every agent of yours that this computer's runner opens gets this pencil, not only the first one: the dialog shows the folder one time, so there is no copy of the field. `GET /where` sends the runner's machine id (`machine`), because the app cannot tell otherwise which machine is this computer. The pencils of your other agents (another computer, a session opened by hand) rename in place, as before.
  - The dialog offers "Religar nessa pasta" only after a save that changes the folder. `/where` does not say where a running agent runs, and a save of the same folder would mark it as chosen without a click.
  - "Adicionar agent" shows the folder in step 2 only for this computer, filled with the current folder, or the first suggestion when the current folder has no repo. A changed folder is saved (`POST /folder`, no restart) before the agent is added, so the runner opens it there. The dialog shows it also when it is opened from Equipe: it is the same dialog, not the pane. The pencil in Equipe opens the same edit dialog.
  - Equipe and the rows show no folder now, also not the path that Equipe showed before this change.
  - One new component: `AgentFolderField` (the field, the chips, the empty-folder warning and the error), used by both modes of the dialog.
  - The `.deco-chat` of a git worktree goes into the main repo's `info/exclude` (`git rev-parse --git-path`). Before, a worktree had no exclude, and the link showed as a new file.
  - No `track()` event: the browser app has no event path, and the save goes only to the local runner.
- Other options: A `{folder, chosen}` object in `room-folders.json` (an older runner reads an object as a folder name). Write over another room's link (it moves that room and can dirty a tracked file). Tell the person to turn the agent off and on (the reopen path already exists). Save on a chip click. A block under the agent's row with the path, "trocar" and the field (Viktor: too visible). A second dialog only for the folder (two dialogs for one agent). The edit dialog only on the first agent of this computer (the pencils of one computer would differ). Restart a running agent of the room when the dialog saves a new folder (it ends that agent's conversation without a click).
- Risk: low. The precedence changes only for rooms with a saved folder that is not a linked repo. If the folder name check is wrong, a Claude conversation that could resume starts new.
- Undo: Revert the commit. The chosen file stays and is not read.
- Status: open

### 2026-12-11 · feat/system-line-group · System lines fold with a hover popover

- Agent: claude-opus-5-5
- Context: Gimenes picked "C + B, with a hover popover instead of an accordion" for presence lines and reminders in the timeline. He did not say which reminders count, where people's "seen" faces go, how the reminder's full text stays reachable, or which popover primitive to use.
- Decision:
  - A system line is a presence line with no `reply_to` (a moved message's trace keeps its own row and link) or a reminder that @vibe posted (author `ai`). A reminder that a person posted (old `set_reminder` rows) stays an ordinary reminder row. A reminder with any reply (an agent's too) or a thread started from it keeps its own row, as before.
  - Agents' read points and acks on the lines of a row go on that row (`systemFooter`). A person's read point skips system lines and lands on the last message of the conversation, so people's faces never sit on (or vanish with) a folded row.
  - The popover is the Studio `Popover` (bits-ui), opened by a hover with intent (150 ms in, 180 ms out), pinned by a click or a tap, opened by Enter (focus moves into it), closed by Esc or a click outside. bits-ui flips and shifts it at the viewport edges. `HoverCard` (a tooltip) was not used, because the popover has controls.
  - The popover is a flat list, one row per line (Gimenes, on the first screens: no accordion in the popover). A reminder's full text is the tooltip (`title`) of its row. It is not a jump to the message, because the message is inside the folded row.
  - Agents at work or blocked on a line are faces on the row, and their state ("fazendo", "espera você") is in the popover, not a text line under the row.
  - New components: `SystemLine.svelte` (the row and its popover) and `ReaderFace.svelte` (the 16px face that `MessageFooter` drew as a snippet, now shared). The screens use a gallery fixture (`?probe=system-lines`), because local development cannot make a morning of reminders.
- Other options: A tooltip primitive; a jump to the original message (it is hidden in the row); the text opened in place under its row (Gimenes refused the accordion); people's faces on the row too (the mock's note asked to keep them on the conversation).
- Risk: low. Client only; no data or protocol change.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/system-line-deploys · Deploy banners join the system lines

- Agent: claude-opus-5-5
- Context: Gimenes asked that "No ar" banners fold with the presence lines and reminders (#1144). People's agents post them (not @vibe), with no tag.
- Decision: A banner is a message whose card title starts with 🚀 (`deployParts`, the same rule as `src/profile.ts`), not a text match. It is a system line like a reminder: one with a reply or a thread keeps its own row (`standaloneLines`, renamed from `standaloneReminders`). The summary counts it as "no ar ×N" with a rocket, and it adds no person to the summary's names. Its popover row links the card's first http(s) LinkButton (the commit), with the button's label. `deployParts` keeps its parse per message object in a WeakMap, because `messageFooters` now asks it for each reader.
- Other options: Match the "🚀 No ar" text (a card is the reliable mark); name the agent's person in the summary (the banner is the agent's, not a person's act).
- Risk: low. Client only.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/runner-preserve-terminal-without-labels · Keep a terminal when labels are missing

- Agent: gpt-6.2-sol
- Context: The runner closed a live Codex terminal after its agent labels were unavailable. The server still wanted that agent.
- Decision: Use the generated local terminal name to identify the agent when the name matches the current launch in the server list and the available labels agree.
- Other options: Stop the full pass on a label read error. This delays work on other terminals and does not cover a read that returns no labels.
- Risk: low. The recovery uses the current server list and the same name the runner used to open the terminal.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/system-line-asks · Answered questions join the system lines

- Agent: claude-opus-5-5
- Context: Gimenes asked that the compact line of an answered question of your Claude ("✓ Aprovado · Pergunta · 10:42", `AskLine`) fold with the system lines (#1144, #1148). He did not say which kinds of question count.
- Decision: Every question with a compact line counts: permissions, plans and questions, approved, denied, answered, approved by "Aprovar tudo" or gone to the terminal (`askDone`). A question that still waits stays in the composer. A question that started a thread, or that has a reply other than its own answer, keeps its own line (`askLines` in `composer/asks.ts`). The popover row shows the answer, what was asked, the agent's face and the answer's time. Approved permissions now fold into the system row before the older run of approvals (`AskRun`), so that run shows only where no system rule is given.
- Other options: Only questions (❓), not permissions and plans (the same compact line, so the same rule); keep the run of approvals apart (two folds for the same lines).
- Risk: low. Client only. The lines stay private to you, as before.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/agent-edit-dialog-always · Agent dialog asks for local network access

- Agent: claude-opus-5-5
- Context: The product owner asked that every pencil of "Seus agents" open "Editar agent", with the repo folder for each agent on this computer (the runner's and the ones opened by hand). The app read the runner (`GET /where`) only when the browser's local network permission was already "granted", and nothing in the app asks for it, so in Chrome the folder never showed and the pencil renamed in place.
- Decision:
  - When the dialog opens (a pencil, or a computer in "Adicionar agent", not on a phone, not for a sandbox), the app reads `GET /where` also while the permission is "prompt" or unknown. In Chrome that request shows the browser's prompt. "denied" stops it. After one such read reaches the runner, the background reads and `POST /folder` go on without "granted". The page load still never reads the runner without a grant.
  - The app also matches the per-person machine id that the server gives a computer that another account registered first (`ownMachine`, sha256 of `<id>|<email>`), computed in the browser.
  - A session opened by hand gets the folder field with a hint, not "Religar nessa pasta": the runner did not open it, and a new session in another folder does not bind the same agent (`src/agentEntity.ts`, rule 4).
  - The inline rename is removed: nothing else used it.
- Other options: Keep the gate and add a separate "Permitir acesso a este computador" button (one more step for the same prompt); show the folder only for the runner's agents (the owner asked for both).
- Risk: low. Client only. A person who refuses the prompt sees the dialog without the folder.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · inbox/for-you-table · The Inbox's threads are a D1 projection

- Agent: claude-opus-5-5
- Context: Gimenes approved the new Inbox (mock inbox-ux, "Proposta" and "Dados"): one list of the threads that are "for you" in all your rooms. The mock gave two options for the data: a D1 table that the rooms write, or a fan-out of `forYouThreads` to 30 rooms on each read. He did not choose.
- Decision:
  - A D1 table `for_you` (`src/forYou.ts`), one row for each thread and person, with the thread's head copied in. The `Book` writes it, with a local mirror, so that only a change goes to D1, on its own queue.
  - `why` only grows: a thread that needed you once (a task in review) stays in your Inbox until it is done. In the room, `need` stops when the wait goes.
  - Main-room and DM messages are not in it (the mock: only threads).
  - The room open repairs it (as `reconcileUnread`). A TEMPORARY fill on the first read of each person (30 newest-opened rooms) adds what was there before the deploy. Done threads are not filled: "Concluídas" starts with the threads done after the deploy.
  - The Inbox's open thread reads it (`room.here` `reads`), as a tab that shows it. The old look (`peek`) read nothing.
- Other options: The fan-out on each read (30 Durable Object wakeups and a scan of every open thread's messages on every read, and only 30 rooms). A per-thread head table joined at read time (fewer writes, but the read cannot use the index for its order). A live `need` (needs a join with `waits` at read time and a second row shape).
- Risk: medium. New writes on each thread message (K rows, K = the people the thread is for, coalesced per burst); `/api/inbox` does not change.
- Undo: Revert the PR. The table and its rows stay (additive), unused.
- Status: open

### 2026-12-11 · inbox/for-you-list · The Inbox's list: no auto-open, invites stay, one phone chip

- Agent: claude-opus-5-5
- Context: Gimenes approved the new Inbox (mock inbox-ux, "Proposta"): one list of the threads that are for you, the room's rows with the room's name, no row actions, opening = reading. The mock shows only the desktop list. It replaces the 2026-11-19 decisions on the Inbox (triage list, Resolve with Undo, InboxControls in the top bar).
- Decision:
  - On a desktop, nothing opens by itself (before, the first item opened). To open a thread now reads it, so an automatic open would clear a number that you did not look at. The right side says "Escolha uma thread da lista." until you pick one.
  - The open thread on the right is a look that reads its thread (`room.here` `reads`), so what arrives while it is open is read too, as in the room.
  - Room invites and message requests stay on top of the list (Pamela, 2026-12-09). The ask box stays on top on a desktop.
  - A phone's Chats list keeps "Todas" and gets one chip, "Pra você" (this list), in place of Pra você, Menções and Tarefas. Its number is the open threads unread for you. The "@" on a room in "Todas" comes from a thread unread for you that mentions you.
  - The done section shows 20 threads at most. The reasons are only in the row's tooltip ("Por que está aqui"), not a toggle.
  - Keys: `j`, `k`, Enter, `o` and Esc stay. `r`, `e` and `x` go with the row actions.
  - The ✓ on a wait wrote a `suggested` router-feedback row (2026-11-24). The web has no ✓ now, so only the native apps send it.
- Other options: Open the first thread (reads it without a look). A tab or a toggle for the reasons (the mock has a toggle only to explain). No chip on the phone (then the list has no place on the Chats screen).
- Risk: low. Client only; `/api/inbox` stays for the native apps.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · inbox-remove-composer · No ask box and no "Abrir <file>" pill in the Inbox

- Agent: claude-opus-5-5
- Context: Gimenes asked to remove the ask box on top of the desktop Inbox ("I never use it") and the "Abrir <file>" pill over the composer of the thread open in the Inbox ("it shows only in the Inbox's chat"), and to simplify the code that only they used. He did not say what happens to the other places of the ask box.
- Decision:
  - The desktop Inbox (`HomeDesk`) has no ask box. Its header ("Caixa de entrada", the red number, search) is on top of the list. This replaces "The ask box stays on top on a desktop" (inbox/for-you-list).
  - The ask box (`HomeAsk`) stays on the Home (`HomePanel`: a phone's `/` and the desktop Home with no rooms) and on a phone's Inbox at zero. Its route API (`/api/route`) stays, because these places use it. Only its `compact` prop goes.
  - The thread open in the Inbox has no "Abrir <file>" pill. A file or an app opens from its message, as in a room; the full screen with the thread's things as tabs stays. `itemArtifacts` now returns only that list: the rule that picked the item's "primary" thing goes.
- Other options: Remove the ask box from every place, with its route API (Gimenes pointed only at the Inbox). Keep the phone's Inbox at zero without the ask box.
- Risk: low. Web client only; no route changes.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · home-remove-ask · No ask box on the web; `/api/route` stays for the phone apps

- Agent: claude-opus-5-5
- Context: Gimenes asked to remove the Home's ask box ("O que vamos resolver?") from every place it was left (after inbox-remove-composer), and its routing code and `POST /api/route` if no native client uses them. He asked for a clean empty state where it was, and a clear way in for a desktop person with no rooms.
- Decision:
  - The web has no ask box: not on the Home (a phone's chats list, the desk Home of a person with no rooms or no conversation) and not on a phone's Inbox at zero. `HomeAsk`, `createHomeSession`, the home API's `route` and `post`, `destinations`, the account's `ask` draft, `keyboardInset` and `createAccountPageOwner` go with it.
  - `POST /api/route` stays: the iOS app (`ChatAPI.swift`) and the Android app (`ChatApi.kt`) call it from their own ask bars (chat-ux `home.ask-router`).
  - The desk Home keeps the cube and the greeting; with nothing waiting, the line under "Oi, {name}." is "Nada espera você." (it was the question that the ask box answered). Under it stay "Criar sua primeira sala" (no rooms) and "Conecte seu agent". A phone's chats list keeps its bar's + (new message or room) and loses the docked box; its bottom padding is only the safe area now.
  - A phone's Inbox at zero is the cube, "Tudo em dia." and "Quando alguém precisar de você, aparece aqui." (the desktop Inbox's empty line).
- Other options: Remove `/api/route` too (it would break the phone apps' ask bars). Keep the question in the greeting with no box under it.
- Risk: low. Web client only; no route changes.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · topbar-option-c · One 52px top bar on the desktop home

- Agent: claude-opus-5-5
- Context: Gimenes approved option C of the mock topbar-ux (no search bar over the home, both column headers at 52px, search only in the rail and ⌘K) and asked to keep the "Mensagens diretas" sidebar. The details below were not in the mock.
- Decision:
  - The Inbox list's key hint (`j / k · ↵`) uses `text-muted-foreground`, not the mock's subtle grey, for contrast. It is `aria-hidden`: the keys are not new.
  - "Buscar em tudo ⌘K" is under the empty pane's text, also when the list is empty ("Nada pra você agora.").
  - The copy `Buscar em tudo` gets the English "Search everything".
- Other options: The subtle grey hint as in the mock. Show the search only when the list has rows.
- Risk: low. Web client only; the phone does not change.

### 2026-12-11 · chore/deprecate-api-route · `/api/route` answers with no pick until removed

- Agent: claude-opus-5-5
- Context: Gimenes approved removing the ask bar from the native apps and the route ("Sim, tira dos nativos e apaga a rota"). The iOS (decocms/chat-ios#52) and Android (decocms/chat-android#78) builds already installed still call `POST /api/route` until people update. He did not say what those builds get in the meantime.
- Decision:
  - `POST /api/route` stays as a TEMPORARY stub (docs/housekeeping.md) with no model call: 200, `pick: null`, `alternatives: []`, `new_room_title` = the text (60 characters), `cost: 0`, a `reason` that says the suggestions are gone, and a `Deprecation: true` header. An old build opens its route sheet with only "Sala nova: <text>", which starts a room with the text (`POST /api/books/start`), and shows the reason under it. Nothing crashes and the text is not lost. An empty text is still a 400, a cross-site Origin still a 403; the AI rate limit (429) and the model failure (502) go with the model call.
  - The routing code goes: `src/route-home.ts` (`routeMessage`), the services' `routeHome`, and `cachedHomeEpics` in `src/storedContainers.ts` (only the router read it), with their tests. `books.epics` is still written by the room (`Book.syncD1`); nothing reads it now. The past `home_route` events stay in the analytics.
  - A follow-up pull request removes the route, `RouteResult` / `RoomPick`, the post's `routed` flag (with its `home_route_sent` event) and the stub's test on or after 2027-01-11, once the store builds without the ask bar are out.
- Other options: A 410 (both apps show the error under their bar: iOS in red, Android in a snackbar, with the text kept, so it looks like a failure). The old answer with a model call (it costs a model call for a feature that is gone). Delete the route now (an old build shows "HTTP 404" and cannot use its bar).
- Risk: low. The route's answer has the same shape; only the pick is always empty.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/inbox-union · The Inbox number has a row for each thread

- Agent: claude-opus-5-5
- Context: Gimenes saw 2 on the Inbox but no row with a number ("the numbers don't match"). The 2 were thread waits in a room that the projection never reached. He chose to include them in the list, and asked that a room's main thread and DMs are not in the Inbox number.
- Decision:
  - The Inbox read also returns each thread that waits on you (`u`, `t`, `a`, `b`, `e`) with no `for_you` row, from the wait's own data, and its room writes the row then (`need`).
  - The Inbox number (header, sidebar row, rail home) counts only threads (`inboxNeedsYou`). The tab title and the app icon keep the total of everything unread, main and DMs included.
- Other options: Stop counting them (the room tile would still count them). Show main and DMs as Inbox rows (the plan took them out).
- Risk: low. One more indexed D1 read on each Inbox read; a room call only while a gap is there.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/inbox-pages · The Inbox in pages of 10, open threads only

- Agent: claude-opus-5-5
- Context: Gimenes asked for infinite scroll ("load about 10 and scroll for more") and no done section. He did not say where a thread with a red number goes when it is older than the loaded pages.
- Decision: `?limit=` pages of open threads, keyset on `ts`, `book_id`, `thread`. The first page also has every open thread where something waits on you, whatever its age, so the Inbox number always has its rows; the list keeps the room's order (latest first), so such a thread shows at its place by time. The Inbox number comes from `/api/me` (all waits), not from the loaded pages. A read after a change asks for as many rows as the list shows, so the pages you scrolled to stay. Without `?limit=` the route answers as before for the native apps (open and done).
- Other options: Unread threads always on top (not the room's order). Count only the loaded pages (wrong past page 1).
- Risk: low.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · feat/inbox-thread-status · Done in the Inbox: the row leaves, nothing opens

- Agent: claude-opus-5-5
- Context: Gimenes asked for a status control in the open thread's header and for a done thread to leave the Inbox with a smooth transition. He let the agent choose what the right side shows after that, and suggested `animate:flip` with an `out:` transition.
- Decision:
  - The control is the room's own (`EpicActions`, with `createRoomMutations`): the same 4 statuses (A fazer, Fazendo, Revisão, Feito), command and rules as the room's top bar.
  - After done, the right side shows the empty state. The next thread does not open by itself, because opening a thread reads it (the Inbox's rule since the redesign). Replaced by Gimenes (#1171 follow-up): the next thread opens, the one above when it was the last; the empty state only with none left.
  - The row leaves as the room sidebar's rows do (`InboxList`): its grid row and opacity go to 0 in 200 ms with Tailwind classes, at once with `prefers-reduced-motion`. `animate:flip` is not used, because the style policy bans runtime transition styles. The row is drawn full for one frame and collapses on the next, so the transition runs even when the row gets a new element.
- Other options: Open the next thread (reads it without a look). `animate:flip` with `out:slide` (against the style policy).
- Risk: low. Client only; the server already writes `for_you` done = 1 when a thread is done.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/composer-confirm-origin-copy · Confirm sends outside the message window

- Agent: gpt-6.2-sol
- Context: A cold Book snapshot can return a stored send only in origins after it leaves the message window. A composer restored from storage showed the send as unconfirmed despite having its original ID.
- Decision: Accept an origin as the copy when its client ID, author, and message kind pass the same check as a message in the window. A full copy has priority.
- Other options: Fetch extra history to find the copy. That adds a request when the Book already returned the identity.
- Risk: low. The composer uses the Book's existing identity fields.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · feat/inbox-roomscene · The Inbox opens the room itself beside its list

- Agent: claude-opus-5-5
- Context: Gimenes saw that a message sent from the Inbox did not behave like one sent in the room. The Inbox drew its own copy of the room (`TaskWorkspace`, `peekRoom`, `peekReplica`). That copy had no unsent messages (no "enviando…", no retry), no typing, no voice, and its own scroll. He chose the simple fix: the Inbox draws the room's own `RoomScene`, the way a DM is drawn beside the DM list. This is also the engine for Pamela's Inbox v2 (one list of DMs and threads).
- Decision:
  - The route is the room's, with a flag: `/b/:id?t=<thread>&inbox=1`. On a computer the shell draws the Inbox's list and, beside it, the room without its sidebar. A phone ignores the flag. A move inside the same thread keeps the flag (`keepListFlag`). Another thread drops it, and so does ↗ (`inbox: false`).
  - The room opens as a look that reads only its thread (`peek=1&reads=1` on the socket; `peek` and `reads` on the data flow), not as a full open. A full open marks the whole room read and clears every ask in it, which the Inbox avoids on purpose (PO #5569). When the look moves to another thread, the data flow sends `room.here` at once. The old socket opens the room again, because it ignores `thread.open` on a look. No server change.
  - The Inbox's binding stays open while the route stays on one of its pages (`page`), so opening an item does not read the list again.
  - Done advances only when you mark the thread done here (`EpicActions`, ⌘⇧E), through `ApplicationRoomPresentation.list.ondone`. When someone else marks it done, nothing moves.
  - Abrir opens the room's own pane, as in the room. Its Expand covers the right side only. Beside the list, the panes are all in ⋮, and invite, call and search are hidden.
  - Beside the list, the room's first-visit welcome tour (`AgentBanners`) does not open. It is a look at one thread, and a 4-step dialog over the Inbox broke its flow. The welcome is still marked as seen on that first open, so it does not open later in the room either.
- Other options: Pass the missing props (outbox, typing, voice) to the old copy and keep it, which keeps two room views that drift apart. A full room open, which clears the room's other asks and broadcasts online on every open. A separate `/inbox/:room/:thread` path, which would duplicate the room's routing.
- Risk: medium. The room's header and layout gain a mode beside the list. The Inbox's tests moved to the real room view.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · feat/inbox-one-list · The desktop Inbox is one list of threads and conversations

- Agent: claude-opus-5-5
- Context: Pamela's Inbox v2 (thread 40f2d1a0) asks for one list that mixes the DMs and the Inbox's threads. Gimenes split the work: this stack builds the shared engine (the list's model, the room beside the list), and Pamela's PR adds the briefing at the top, the phrase bank, the phone's "Conversas" and the desktop styling. The threads load 10 at a time, and the DMs come whole from `/api/me`.
- Decision: `threadInbox.ts` `conversationRows` and `inboxListRows` build the list: the DMs you talked in and your group conversations, newest first with the threads. A conversation older than the oldest thread loaded waits until the threads are whole, so a page that loads never moves the rows above. "Você" keeps its fixed row in the DM column. `ThreadInbox` draws both kinds with the same `InboxRow`. A DM opens beside the list like a thread (`?inbox=1`), and its header has no room name and no ↗. While the Inbox is beside it, the DM column does not list the conversations again. The phone is unchanged; Pamela's PR changes it.
- Other options: Two sections (conversations, then threads), which is not one list. A merge by time without the cutoff, which makes the order jump when a page loads. A new list component, which would duplicate `ThreadInbox`'s leaving animation and paging.
- Risk: low. Client only.
- Undo: Revert the PR.
- Status: open

### 2026-12-11 · fix/rum-unclean-origin · Attribute unclean signals to their page

- Agent: gpt-6.2-sol
- Context: A browser tab and its installed PWA can share storage. A paused tab's marker was counted against the PWA that observed it, and the reverse reproduced in the collector and database test.
- Decision: Save the page's existing device class with its heartbeat marker. Send it through the optional unclean field and aggregate by that class. Legacy markers count in the overall total under an unknown class. If the new metadata pushes a report over the UTF-8 cap, the browser removes the origin classes from that report. The detector still counts missing heartbeats, including stalls, and rollups use the report's receipt time.
- Other options: Use the observer's class as a fallback. That attributes legacy signals to a mode the originating page may never have used.
- Risk: The historical per-device rows use the observer's class. Wait until the rolling report has moved past the release before comparing classes.
- Undo: Revert the patch. Existing rollup rows remain valid counts of observed signals.

### 2026-12-11 · feat/inbox-v2-briefing · Inbox v2: the briefing and the requests first

- Agent: claude-opus-5-5
- Context: Pamela's mock "Inbox v2" (thread 40f2d1a0) and her messages: a short title (≤32 characters), at most two sentences (≤90 each) and at most three buttons, from a phrase bank fed by data the app has; one list of threads and DMs, the requests first with their verb, "Você" pinned; the briefing does not repeat the list (a button lights its row); a phone's Inbox tab is the briefing and its Conversas tab the same list. Gimenes gave the work to this agent and approved it beforehand. The mock leaves some choices open; these are the ones taken here.
- Decision:
  - The phrase bank and the request of a row are pure code in `web/features/application/briefing.ts`, not in `shared/` as the mock says: no server code uses them (`docs/folder-map.md`), and chat-desktop ports them to Rust. The copy goes through the app's `t()` and the EN map, and the limits are measured on the text in the app's language.
  - The verb of a row is the main action of the bar over the composer for the row's first wait (`waits/doneAction.ts`, b › a › m › t › e): b (your agent waits in the terminal), a and m → "Responder"; t → "Aprovar"; e ready → "Fechar". Not "Aprovar" for b, because b has no approve action. A stale e, an r and a u are not requests. Between rows the order is the mock's: your agent blocked, a one-click ok, a thread to close, a reply; the oldest first.
  - N in the title and "+N marcados" are the request rows of the list. A wait in a room's main thread has no row, so it is not counted.
  - A request whose thread is on a later page gets its row from the wait itself (`waitingThreadRows`), instead of a server change that pulls m and e threads to the first page: no API change for the native clients.
  - On a computer the list takes the DM list's place in the app's sidebar (`InboxList`), and the user center stays at its foot in the shell, so it is not drawn again on each Inbox ↔ conversation change. The list and the briefing share a small store (`inboxDesk.ts`: the lit row, the rows done here). The column is 320px on the Inbox (273px for the DM list).
  - Favoritos stay at the top of the list (Pedro #831); the mock does not show them.
  - "Você" is always in the list, pinned on top, as it was always in the DM column. Its request (often your agent's) counts.
  - The phone's Conversas tab is the one list, and a second chip "Salas" keeps today's list with rooms only (`ChatList rooms`): a phone has no rail, and the mock has no other way to a room.
  - The number on the phone's Inbox tab is the app's red number (the conversations unread for you), not the count of requests the mock suggests: "a notification is an unread conversation" (Gimenes, 04/12) stays. Conversas gets a red dot while a conversation is unread.
  - Not in v1: "Voltou!" after 3 days away (it needs a last visit; a per-device timestamp would be wrong across devices), the "Sem gracinha" setting, the gender of "acordada/acordado" (no profile field; the neutral "Ainda por aqui?"), a summary of what you did today (no data), and the agent-written summary.
  - No `track()` event: the browser app has no event path (the same as the earlier entries).
- Other options: The bank in `shared/`. A server query that pulls m and e threads to the first page (it changes the API for chat-desktop and iOS). HomeDesk drawing the list and the user center itself. Requests counted from all waits. The Inbox tab counting requests. A phone with no way to a room but search.
- Risk: medium. The desktop home's left column and the phone's home change. The list's order and the badges keep their rules.
- Undo: Revert the PR.
- Status: open

### 2026-12-12 · fix/ws-report-send-window · Use send hours for socket volume

- Agent: gpt-6.2-sol
- Context: The product report filtered hourly socket aggregates by the time they reached D1. In the 03:01 UTC sample, it counted 440,375 UTF-16 units of `state` sent before the reporting period.
- Decision: Use the recorded UTC send hour for the last 24 completed hours. Keep the receipt-time bounds for the D1 index and the query cutoff. Describe the output as received aggregates of JSON UTF-16 units.
- Other options: Keep the receipt-time window. A delayed Book alarm can bring sends from earlier days into that window.
- Risk: The reported total can change as eligible aggregates reach D1.
- Undo: Revert the PR.
- Status: open

### 2026-12-12 · inbox-v3-sidebar · Inbox v3: the Inbox swaps the sidebar's list

- Agent: claude-opus-5-5
- Context: Gimenes rejected Inbox v2 (thread 40f2d1a0): the cube goes back to the DM list he had, the "Inbox" row swaps the sidebar's list to the Inbox's threads (the same rows as a room's "Pra você"), the middle is Pamela's notice, no "needs me", approvals or briefing, and both lists have the same width and the same row component. He approved the mock (inbox-v3.html) and its defaults: the badge counts threads with unread, DMs stay out of the Inbox, done threads leave it.
- Decision:
  - Revert #1177, #1180 and #1181 (the mixed list, the briefing and the 50/50 split) and build on #1176, instead of hiding their parts. The phone goes back to its list before #1180 too (no PhoneTabs, no phone briefing): the briefing was its Inbox tab.
  - The Inbox mode is the route: `/?inbox`, and a thread it opened (`?inbox=1`). A reload keeps it, Back steps out of it. No new route.
  - Two new components: `HomeSidebar` (the track with the two lists, so the sidebar slides and is not drawn again) and `InboxNav` (the Inbox's header with ← and its list). `DmNav` and `HomeDesk` each own one other thing, and the existing `ThreadInbox` and `InboxRow` draw the rows.
  - The width is the room sidebar's (272px and its border, as the DM list was), not the mock's 300px, so a room, a DM and the home line up.
  - The row's avatar is who spoke last (`InboxThread.last`), with the room's tile (`RoomAvatar` 2xs) in its corner; no progress bar, so a thread row has the DM row's height.
  - Pamela's notice (`HomeNotice`, `notice.ts`) uses plain rules (the day, the count of threads unread for you, their titles), not a phrase bank. The mock's sentence ("o Tavano quer lançar a pmenos…") needs a summary that the app does not have.
  - The rows marked done from the open thread are in the Inbox's owner (`inbox.ts` `done`, `markDone`), which the list and the page share.
  - On a computer the invites and message requests stay in the user center only.
- Other options: Keep v2's files and hide them. A 300px column. A third route for the mode. A phrase bank for the notice.
- Risk: medium. The desktop home's sidebar and the phone's Inbox change. The red numbers and `/api/inbox/threads` do not change.
- Undo: Revert the PR.
- Status: open

### 2026-12-12 · ops/rum-closed-report-hours · Use complete hours for RUM reports

- Agent: gpt-6.2-sol
- Context: The product report included part of the current UTC hour in its 24-hour RUM totals.
- Decision: Use 24 complete UTC hours of receipt for the rollup. Label the fingerprint list separately. It uses the last 24 hours of `last_seen` and shows cumulative counts.
- Other options: Include the partial hour. Its counts and percentiles change until the hour ends. Apply the rollup bounds to `last_seen`. A repeat in the current hour would remove that fingerprint from the list.
- Risk: low. The rollup omits up to one hour of recent reports.
- Undo: Revert the PR.
- Status: open

### 2026-12-12 · ops/rum-late-room-boot · Send a late room boot mark

- Agent: gpt-6.2-sol
- Context: A first room can finish its boot after the first RUM report succeeds. Its mark then waits for a separate report trigger.
- Decision: Schedule the existing report timer for a new room boot mark on a visible page after the start report. Check the room boot limit before adding the mark. A POST in flight can schedule a follow-up when it succeeds.
- Other options: Delay the first report. This would keep the session count pending for longer.
- Risk: low. The timer can send an additional POST. The collector can then send data that arrived during that POST. The current middleware may invalidate the account cache when an additional POST succeeds.
- Undo: Revert the commit.
- Status: open

### 2026-12-12 · ops/keep-me-cache-on-telemetry · Keep the cache during telemetry

- Agent: gpt-6.2-sol
- Context: A successful telemetry POST invalidates the account cache. Its `me` event also tells open tabs to check the app version.
- Decision: Test a private header on the single `Person` poke. Keep the cache and its generation for the canonical `me` event. Send the same event to every client.
- Other options: Drop both the event and invalidation. An open tab could learn about a new release later.
- Risk: medium. The prototype can show a hook question after its 15-minute limit. A local test confirmed this. Check the expiry on a cache hit before release.
- Undo: Revert the commit.
- Status: open

### 2026-12-12 · ops/guard-me-cache-on-telemetry · Check account cache freshness

- Agent: gpt-6.2-sol
- Context: A telemetry POST can preserve the account cache. A hook wait can expire before the cache expires. The language switch writes a cookie and reloads the app.
- Decision: Recompute the answer if a cached hook wait expires or the cookie differs from the cache language. Store the language as private cache metadata after D1 records the preference. Read the PUT body before the `Person` checks the generation.
- Other options: Drop expired entries from the cached list. This would leave out the next entries in the list. Clear the whole cache on each telemetry POST. This would recompute answers that are current.
- Risk: low. A cache from an older build has no language metadata. A request with an explicit choice recomputes the answer. The public response keeps the same schema.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · fix/coalesce-http-file-index · Share synchronous HTTP file index requests

- Agent: gpt-6.2-sol
- Context: The Files pane and a file link can request the full index in the same turn. Each request returns the same list.
- Decision: Share the `files.get` request promise within one HTTP room connection until the next microtask. This permits later retries while the request is pending.
- Other options: Keep the promise until the server answers or the app applies the list. That longer window could suppress a later retry.
- Risk: low. Consumers in the same turn share the result of one request.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · perf/unread-room-seat-lookup · Probe each seat by agent ID

- Agent: gpt-6.2-sol
- Context: The unread room query can repeat the list of agents for the same connection for each seat.
- Decision: Use an indexed agent ID probe in the single-room query. The probe checks the agent's connection and uses the existing live seat filter.
- Other options: Build the list once per connection. That needs a separate guard when the connection row is absent.
- Risk: medium. This query can wake an agent. The SQLite comparisons preserve the selected rows. Production query plans confirm the index change.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · feat/doc-message-box · One composer, under the chat or the doc

- Agent: Claude Opus 5.5
- Context: Gui (#11950) wants the message box always at the foot of the doc. The doc hides the chat on a phone and in Expand. On a computer it is usually beside the chat.
- Decision: Keep one composer on the screen. When the doc hides the chat, the room's composer stays under the doc and writes to the doc's thread (the room's doc: the main thread). When the doc is beside the chat, only the chat's composer shows and it writes to the chat's thread, also if the pane shows the room's doc.
- Other options: A second composer in the pane when it shows the room's doc beside a thread. Two boxes would be on the screen with two targets, and a pasted or dropped file would go to the two drafts.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · feat/doc-message-box · Composer in edit mode and old versions

- Agent: Claude Opus 5.5
- Context: The doc has an edit mode and a version picker. Gui did not say if the composer shows there.
- Decision: Hide the composer on a phone in edit mode. Keep it in Expand on a computer, as before. Keep it over an old version, so that the person can ask to go back to it. Hide the task list when it has no task and no warning, because only the field was there.
- Other options: Show the composer in edit mode on a phone. The keyboard would leave a few lines of the doc between two text fields.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · feat/doc-message-box · The line over the composer shows more

- Agent: Claude Opus 5.5
- Context: `FocusPeek` hid your sent message and the agent's reply while an agent worked. It also showed the reply of your own agent as your message, for 4 seconds only.
- Decision: Show first a message that did not go, then the newest message, then who works. Count a message as yours only if an agent did not write it. This also changes Expand on every pane.
- Other options: A new notice in the doc. The line already exists for this use.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · feat/doc-message-box · Count the messages sent from a doc

- Agent: Claude Opus 5.5
- Context: Each new user-facing surface needs a `track()` event.
- Decision: Add the optional field `from_doc` to the `msg` command. The room adds `doc` to its `message` event and does not store it in the message.
- Other options: A new HTTP route for a new event. It would add one request to each message.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · fix/doc-raw-markdown · A larger node budget for documents

- Agent: claude-opus-5-5
- Context: A doc of 52,000 characters showed raw Markdown. It had 2,379 nodes. The limit was 2,048 nodes, made for chat messages.
- Decision: Give documents and file previews a limit of 16,384 nodes (`RICH_LIMITS.documentNodes`). A chat message keeps 2,048. The source, depth and SVG limits do not change.
- Other options: Remove the limit. A very large doc could then block a phone. Draw the doc in parts. This needs a new projection for tasks, apps and links between parts.
- Risk: low. A doc of 12,000 nodes opened in the local test. Its longest frame at the start was 1 second with a CPU 4 times slower. Above the limit, the doc still shows as plain text with the notice.
- Undo: Revert the PR.
- Status: open

### 2026-12-13 · perf/chat-scroll-observer · Keep chat resize targets across renders

- Agent: GPT-6.2-sol
- Context: A change inside the chat restarts resize observation of the scroller and every direct child, even when those elements stay in place.
- Decision: Observe the scroller once and update only the changed direct child targets. Keep the post-mutation scroll check and restart observation of the older-message line.
- Other options: Restart both observers on each change. This queues fresh resize observations for targets that already have an observation.
- Risk: low. Each mutation still checks scroll position. A size change and a new child still have a resize observation.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · perf/room-window-index · Read room windows with bounded index searches

- Agent: gpt-6.2-sol
- Context: Gimenes asked for faster room changes. The message window read ranked all visible messages in eligible threads before applying the limits.
- Decision: Read the newest visible message ids per thread with the existing `messages_thread` index. Fetch full rows after the limits and return them in ascending id order.
- Other options: Rank the whole history. This reads more rows in rooms with long histories.
- Risk: low. Both queries returned the same selected messages and ask flags in the local SQLite comparison. Counts and origins use their existing queries.
- Undo: Revert the commit.
- Status: open

### 2026-12-13 · perf/chat-ack-status-index · Reuse chat message statuses

- Agent: GPT-6.2-sol
- Context: Each message status scans the room's threads for open tasks. A text update can repeat this work with the same acknowledgments and threads.
- Decision: Index threads by their starting message before collecting task owners. Calculate statuses from acknowledgments, threads, and time. Share the result between message footers and reminder details.
- Other options: Cache the result for each room object. Most room events replace that object.
- Risk: low. The task order, acknowledgment order, and elapsed-time checks stay the same.
- Undo: Revert the commit.
- Status: open

### 2026-12-14 · auto-approve-default-on · "Aprovar tudo" is on by default, with an opt-out in Settings → Account

- Agent: claude-opus-5-5
- Context: Gimenes (PO, Dec 2026): "vamos fazer o contrario, o default é approve all". Until now `users.auto_approve` was off unless it was 1.
- Decision:
  - The column has no default (also in production, checked on 2026-12-14: 132 NULL, 6 with 1, none with 0), so a person who never touched the switch has NULL. The switch stores 1 for on and 0 for off (`setAutoApprove`). Thus NULL means "never touched" and 0 means "turned off on purpose", and no migration is necessary.
  - One helper, `autoApproveOn` (`src/privateAsk.ts`), reads the column: NULL, 1 and no row are on, and only 0 is off. The `post` tool and `permission_wait` (`src/agent.ts`) and `/api/me` (`src/services.ts`) use it. The production data does not change.
  - `/api/me` sends the effective value. The Settings switch (`AccountPanel` → `AutoApproveSetting`) shows on unless `auto_approve` is `false`, also for a cached `me` from before the field.
  - Persons who turned it off before this change stay off.
- Other options: a migration that sets every row to 1 (it would turn on again the persons who turned it off); a column default of 1 (SQLite cannot change the default of a column that exists, and NULL rows would stay as they are).
- Risk: high by design, as in feat/approve-all. Every agent of a person who never touched the switch now runs each tool without a question. The "Aprovar sempre" room rules and the ❓ questions do not change.
- Undo: revert the commit. Rows with 0 or 1 keep their values.
- Status: open

### 2026-12-14 · header-pencil-hover · The title's pencil keeps its space with opacity, and a tablet renames from ⋮

- Agent: claude-opus-5-5
- Context: Gimenes approved the header change (thread e9cbf675, #12194): the title navigates, a pencil after it renames, its space is always kept, and a device with no hover has no pencil. He did not say how a keyboard reaches the pencil in the room, where the title is not a link, or how a tablet with the desktop layout renames.
- Decision:
  - The pencil is hidden with opacity, not visibility. Its space stays, and Tab can reach it in the room too (an invisible element cannot take focus, and the room's title is plain text).
  - The desktop ⋮ has "Renomear thread" only on a device with no hover. It opens the phone's rename dialog.
  - Later (Gimenes #12231): in the room a click on the title renames too. The title is a button with `tabindex="-1"` and the text cursor, so Tab still has one stop (the pencil). A tablet's tap on it renames too; its ⋮ item stays.
- Other options: `visibility: hidden` and a focusable title (`tabindex="0"` on text that does nothing); no rename on a tablet.
- Risk: low. A mouse shows the pencil on hover, as specified. The extra ⋮ item is hidden where a pointer can hover.
- Undo: Revert the commit.
- Status: open

### 2026-12-14 · unify-avatars · One Avatar component with one resolver

- Agent: claude-opus-5-5
- Context: Gimenes asked to "unify under a single component for avatars". Jesus found avatar pictures chosen in many places. The web had `PersonAvatar`, `AgentMark`, `OrgAvatar`, `GroupAvatar`, `RoomMark`, `HookAvatar`, the unused `AgentAvatar`, raw `<img>` tiles and copies of the URL rules (the room icon URL in five files, the agent picture in two).
- Decision:
  - One component, `web/lib/components/Avatar.svelte`, with a `subject` (`person`, `agent`, `bot`, `room`, `group`) and a required `size`. One pure function, `avatarOf` (`web/lib/components/avatar.ts`), picks the picture and the fallback. The six old components and `AgentAvatar` are deleted. The design system's tile is renamed `AvatarTile.svelte`, so that the name `Avatar` means the one component. A new guideline rule (`avatar`) fails on another import of the tile.
  - The pixels stay the same. A bot keeps its own scale (xs 20 px, base 40 px, chat 56 px) and its own radii, as `HookAvatar` had. `RoomAvatar` stays: it is the room's tile with its signals, and it draws its cover with `Avatar`. `AgentLogo` stays: its cloud and computer tiles are machines, not avatars.
  - Two intentional changes: a room icon that fails to load shows the room's marble (before: the title's initials), and the room icon on a Home desk card is the same tile as everywhere (8 px radius and the hairline, before: a raw `<img>` with 6 px).
  - The tweet card's author picture (`TweetCard`) stays a raw `<img>`: it is third-party content with `referrerpolicy="no-referrer"`, not a deco.chat identity.
- Other options: keep the kind components and add a resolver under them (the call sites would still choose the kind's component); put the subject on the design system's `Avatar` (the design system would import app URLs).
- Risk: low. Each call site passes the size its old component had as default, and svelte-check checks every subject.
- Undo: revert the commit.
- Status: open

### 2026-12-14 · sidebar-reorder · An alert moves its conversation to the top, and the rows slide there

- Agent: claude-opus-5-5
- Context: Gimenes saw the red number of a new message first, and the DM list and the Inbox re-sort a few seconds later. The alert (`{t:"alert", unread:1}`) drew the number at once (`waits/optimistic.ts`, `arrive`). The order came from `books.updated_at` (`/api/me`, after the poke and its 600 ms debounce) and from the Inbox's `ts` (its threads read again `THREADS_AGAIN_MS` after the waits change). He asked for both at the same moment, and for an animated reorder.
- Decision:
  - The same alert (`personal.alerted`) records the activity of (room, thread) in the personal session (`state.activity`, for `ACTIVITY_MS`). The rooms drawn take `max(updated_at, activity)`, and the Inbox's rows take `max(ts, activity)` (`threadInboxRows`). Max, never replace: a read that does not have the message yet cannot move the row back down. The value is newer than every room drawn, so the row goes to the top even when the device's clock is behind the server's. It is a few numbers in the session's store, not a cache: IndexedDB stays the only cache.
  - A new helper, `web/lib/components/flipList.ts`, slides the rows of a keyed list to their new places (FLIP with the Web Animations API, as `HomePanel`'s cards). No existing component did a reorder motion, and the style policy bans `animate:flip`. The DM list, the Inbox, the phone's chat list and a room's "Pra você" use it. `prefers-reduced-motion`: no slide.
- Other options: a time in the alert from the server (a change to the person socket's protocol and to the native clients); read `/api/me` at once on the alert (still a round trip after the number).
- Risk: low. The guess only raises a row's time, for 30 s, and the server's next read has the same order.
- Undo: revert the commit.
- Status: open

### 2026-12-14 · apps-sandbox-proxy · Connection apps load through the sandbox proxy on \*.apps.decocms.com

- Agent: claude-opus-5-5
- Context: Gimenes approved "Faz e sobe" (room c2af50376859, thread dc9986df). An app in a `srcdoc` iframe has an opaque origin, so a site that sends `frame-ancestors https://*.decocms.com` (the deco site editor's preview) does not load inside it. The MCP Apps spec ("Rendering the MCP App") uses a sandbox proxy on another origin. The proxy is live at `https://<label>.apps.decocms.com/sandbox.html` (repo decocms/sandbox).
- Decision:
  - An app of a connection loads in `https://<label>.apps.decocms.com/sandbox.html` (`web/features/apps/sandboxProxy.ts`). The label is the app's `_meta.ui.domain` when it is one label under `apps.decocms.com`, else the first 128 bits (32 hex) of SHA-256 of the connection id and the tool name. The host waits for `sandbox-proxy-ready`, sends `sandbox-resource-ready` with the HTML and `_meta.ui.csp` (after the server's filter), then relays JSON-RPC with the proxy origin as target. It accepts a message only from the frame's window with the proxy origin.
  - The HTML keeps the CSP meta of the server (`cspFor`). The proxy adds its own; the browser applies both.
  - A room app (a file of the room) keeps the opaque document host (`web/app-document/`): its nonce and port protocol does not pass through the proxy, and it does not need a real origin.
  - The proxy host is `VITE_APPS_SANDBOX_HOST` or `apps.decocms.com`. Local development and the browser tests (http://localhost or 127.0.0.1) use a copy of the proxy, `public/sandbox.html`, on `http://<label>.localhost:PORT`.
- Other options: a hash of the server URL (two connections to one server would share an origin and storage); move room apps to the proxy too (more change, no need now).
- Risk: medium. If apps.decocms.com is down, connection apps do not open. The proxy origin is unique per app and the proxy refuses other apps as hosts.
- Undo: revert the commit.
- Status: open

### 2026-12-14 · feat/smart-inbox · The smart Inbox is a room with one person

- Agent: claude-opus-5-5
- Context: The product owner asked for a button under the Inbox that opens a private room with chat, a living doc and your agent. It is behind a flag for three people. The repository is public.
- Decision:
  - The flag is a set of SHA-256 hashes of emails in `src/flags.ts`, not a Worker var. On local development, `DEV_EMAIL` has the flag, so that the screens run with test data. A hash hides an email from a reader. It is not a secret: a person who guesses the email can compare it.
  - The room is an ordinary room with a special ID (`si` and 20 hex), not a DM and not a new column. A DM has no threads. One function, `closedRoom`, refuses each way into a DM or a smart Inbox. `isMember` also checks the owner.
  - The owner cannot delete it: the ID is always the same, and a deleted room cannot come back.
  - It is not in the rooms of `/api/me`. Thus the rail, the search dialog and the native apps do not show it.
  - "O que espera você" is a view of the waits that the app already has, above the doc. The server does not write it into the doc. It links to each thread, and you answer there. The component `WaitList` is used again and now shows the room. The new component `WaitsForYou` groups it by action, because no component did that.
  - The button icon is `stars-01`, the icon of "Agents" in the settings. It is not the mark of a provider.
  - @vibe does not grade the doc of this room and does not give the room a title. It makes no model call for them.
  - The phone's home has no button in this version: another open pull request writes that list again.
  - A person who loses the flag loses the button, and keeps the room by its URL. It is their content.
- Other options: a Worker var with emails (a configuration change); your own DM "Você" (no threads); a generated text in the doc (it becomes old, and needs a run).
- Risk: medium. A new way into a room must call `closedRoom`. `isMember` is the second check for each read of the room.
- Undo: revert the commit. The rooms stay in D1 and nobody sees a button.
- Status: open

### 2026-12-15 · feat/smart-inbox-ajustes · Smart Inbox adjustments from the approved mock

- Agent: claude-opus-5-5
- Context: Pamela approved a mock with five adjustments for the smart Inbox (flag `smart_inbox`): an agent that reviews all rooms first, DMs one click away, only "O que espera você" on the right, "Ligar agent" in one click, and "Seus agents" in place of Equipe. Some details were not in the mock.
- Decision:
  - The tool is `my_work` (snake case, as the other tools), not `meu_trabalho` of the mock. It reuses the Inbox's read (`src/rooms.ts` `inbox`), so it reads all rooms of the person, also where the agent is off (`pending` reads only the rooms where it is on). It leaves out the `u` waits (a thread's news, not work), as `pending` does, and the smart Inbox itself. Tasks have no time, so a task has no `since`. tools/list shows it only to people with the flag; a sandbox's grant cannot call it.
  - The four groups: Responder = `m`, `r` and `u` waits; Aprovar = your agent's asks (`a`, `b`); Revisar = tasks in review (`t`); Decidir = your threads that are ready to close or stood still (`e`). An item older than one day is "atrasado" (red age). Its one button opens the item.
  - "Ligar agent" lists one option per agent installed on a computer with the app open, this computer first, and picks the first one that is not in the room yet. Its name is the first free name of its kind in this room (`claude`, `codex`): an agent lives in one room (`src/agentEntity.ts`), and a new room has no other agent of the person, so this is the name the agent has in the other rooms unless the person renamed it there. "Novo agent" opens the usual wizard, which asks the name.
  - The generic agent icon is `cpu-chip-01` (Untitled UI, copied from the package): the sprite had no robot and `app-agents` (✻) looks like a client's mark. The chip says the client (Claude Code, Codex) and the @name; the state is livre (listening), ocupado (working), ligando (opening) or desligado (off or failed, with Ligar).
  - Equipe is gone only in the smart Inbox (rule 14 says Pessoas is always in the bar; the mock removes it for a room of one person). On a phone the chips are over the chat, without "Ligar agent" when you already have an agent there.
  - No change to the CLI (no version bump): the CLI calls a tool by its name, so `deco-chat call my_work` works with the CLI of today. Its untrusted-content fence does not cover `my_work` yet.
- Other options: a new server route with the agents of all rooms of the person (more server code, for a name that is the same in nearly every case); keep Equipe with one person; `pending` with a flag (it changes a tool that every agent uses).
- Risk: low
- Undo: revert the commit; the flag keeps everybody else out.
- Status: open

### 2026-12-15 · feat/smart-inbox-v5 · Smart Inbox v5 and #1225's navigation under the flag

- Agent: claude-opus-5-5
- Context: Pamela approved the mock smart-inbox-v5 ("vamos testar essa versão") for the people with the flag `smart_inbox`, with the navigation of #1225 (Threads | Salas | DMs, the phone's foot bar). People without the flag must see main with no change. Some parts of the mock have no data or no backend.
- Decision:
  - #1225's commits are on the branch, then adapted: its changes to shared components are put back as main has them, and its selector and foot bar live only under the flag (`SmartSidebar` from its `HomeSidebar`, `PhoneTabs`). Its own decisions entry is not copied: this entry replaces it.
  - Computer: two tabs, Conversas | DMs. Conversas is the Inbox's threads (`InboxNav`, `ThreadInbox`) plus your rooms with only their icon (`conversaRooms`). DMs and group conversations stay in DMs. A room whose main thread is already a thread row shows once. The smart Inbox's own threads are not rows of the Inbox for anyone (only people with the flag have that room).
  - The smart Inbox's room is drawn in the home's frame on a computer, as a DM, so the sidebar and the "Seu agent" box show beside it. The rail's cube opens it; the "Inbox inteligente" row (`SmartInboxRow`) is deleted. The header says "Inbox" (the room keeps its stored title).
  - Phone: the foot bar shows on `/` and in the smart Inbox. Inbox opens the room; `/` starts on Threads (the last of Threads and Salas picked, kept in this browser), so that `/` does not make the room by itself. Inbox's red number is the count of "Precisa de você".
  - "Seus agents" is one dialog (`SmartAgents`), opened from the "Seu agent" box (`AgentFoot onsummary`), the phone bar's button or the usage card. The agents' role ("gerente", "revisor") has no data: it is not shown. The autonomy levels have no backend and no trivial per-person store: they show read-only with "em breve", Proativo marked (how the agent works now). "Hoje, por onde foi o uso" (usage per room) has no data: not shown.
  - Usage: one line per client on each computer (the usage is the account's), from the `usage` that the agents list already sends; the pace is the part of the week passed (`shared/usagePace.ts`). Before 3% of the week, it says "cedo pra saber o ritmo". The card is only on a computer (the mock's phone Inbox starts with the review).
  - `my_work` adds `pace` (D1 `machines.usage`, percents and times only) so the review can name the week's pace.
- Other options: ship #1225 for everyone (Pamela asked for the flag); three tabs on the computer as #1225 (the mock has two); a new list component for Conversas (ThreadInbox already draws the rows); store the autonomy level in localStorage (it would look like a setting that changes nothing).
- Risk: low. Without the flag the screens are main's (screens `smart-v5-no-flag-*`); the flag is for three people.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · feat/highlight-my-mentions · A message that mentions you stays tinted

- Agent: claude-opus-5-5
- Context: Bahia asked that the line that mentions her stays highlighted, so that she finds it in a busy thread (WhatsApp to Pelinsari, 10/12). She did not give a color, a shape, or which messages count.
- Decision:
  - A message that mentions the reader gets the row of a wait (`border-l-2` and a tint), in the purple of the mention chip (`border-brand-purple bg-brand-purple/10`). The warning row of a wait wins when both are true.
  - The mention is read as the For-you rule reads it (`mentionedIn` in `shared/threadForYou.ts`): the refs, a person link to your uid, or an older `@tag`. The new function is `mentionsReader` in `web/features/chat/model.ts`.
  - Your own messages and your own agent's messages do not count, as in `threadReasons`. A deleted message, a system line (`compact`), the thread origin and an unsent message do not count.
  - The change is only in the browser. The server, the notification rule and the native clients do not change.
- Other options: a yellow tint, like Slack (the app uses purple for mentions); only a stronger chip (the request is the whole line); also your agent's mentions of you (the room already treats them as not a mention).
- Risk: low.

### 2026-12-15 · fix/cli-race-addresses · Node CLI connects to every address of a name

- Agent: claude-opus-5-5
- Context: On Hugo's Windows machine the runner opened no agent: "deco.chat unreachable: fetch failed" on each start. The machine's hub was the npm CLI on Node. Node's `dns.lookup({ all: true })` got one address from the system resolver (.NET and Bun got all three of chat.decocms.com), the same one for each process until the TTL ends. When it was 172.67.75.39, which his ISP drops (decocms/chat-desktop#13 fixed this for the app window), Node's happy eyeballs had no other address, and every fetch failed for minutes.
- Decision:
  - `cli/dnsAll.ts` wraps `dns.lookup` at the start of the CLI. When a lookup with `all: true` (the one that `net.connect` makes for happy eyeballs) gets one address, it adds the other DNS records of the same family (`dns.promises.resolve4`/`resolve6`) after it. Node then tries the next address after 250 ms (`autoSelectFamilyAttemptTimeout`).
  - It adds addresses only when DNS also returns the system's address. An answer from a hosts file or a local override stays alone. If the DNS query fails, the system's answer stays.
  - It applies to all names, not only the deco.chat origin: the rule above keeps local overrides, and an origin set with `--origin` gets the same fix.
  - The DNS query has a limit (`Resolver({ timeout: 500, tries: 1 })`, about 1 s): the connect's 10 s timeout runs during it, and with the defaults a DNS server that does not answer took 22 s. After the limit, the system's answer stays.
  - Bun (the app's compiled CLI): its fetch, the CLI's only outgoing calls, does not use `node:dns`. Its `net.connect` does, but its lookup already returns every address, so the wrapper passes it through.
- Other options: an undici `Agent` with a `connect.lookup` (a new dependency, and only the fetches that get the agent use it); a hosts file entry on the machine (local only, and it breaks when Cloudflare changes the addresses); retry the fetch (the same dead address each time until the TTL ends).
- Risk: low. One more DNS query for each connection whose lookup returns one address.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · sendsort-bump · A message you send moves its conversation to the top at once, as an alert does

- Agent: claude-opus-5-5
- Context: after #1235 an alert moved its conversation to the top in the chime's tick. A message Gimenes sent himself still moved the DM list and the Inbox only after the room wrote it and `/api/me` and the Inbox's threads read it again. He asked for the same instant reorder, with the slide, on every composer (DM, room main, a thread, the Inbox's thread view).
- Decision: the composer's drafts tell `onsent(scope)` in the tick the message goes into the thread's outbox (`submit`, a retry, a poll), before the room answers. `RoomShell` (where every composer lives) hands it to `personal.sent(room, thread)`, which is the alert's `bump` without the red number. The thread's key moves the Inbox's row (`threadInboxRows`) and its room moves in the DM list (`withActivity`), the order the server's `updated_at` and the thread's `ts` give a moment later. A send that fails is not undone: the guess ends after `ACTIVITY_MS`, as an alert's.
- Other options: bump on the room's ack (a round trip late, the thing he asked to avoid); undo the bump on a failed send (it would also undo an alert's bump on the same key that came in between).
- Risk: low. The same 30 s guess as an alert's, on a conversation you just wrote in.

### 2026-12-15 · fix/agents-stay-in-thread · Inside a thread, an agent stays in it unless its human asks for another

- Agent: claude-opus-5-5
- Context: Gimenes: agents kept opening a new thread while he talked to them inside a thread. He wants two rules: in main, a request of his that is work gets its own thread (the ack → thread flow); inside any other thread, the agent answers and works in that thread unless he explicitly asks for another. The texts nudged agents the other way: the `acks` rule said "only a different subject is `placement: "sibling"`", `request-loop` said "When your human asks for work, it almost always becomes a thread" and started with `start_thread`, `answer-in-doc` told the agent to `start_thread` with `answer: true` for each question (which defaulted to a child thread inside a thread), `listen.md` said "If it is work, run `start_thread`", and `ack` on a message in a thread said nothing.
- Decision:
  - The guard is in the server (`Book.agentEpic`), not only in the texts: `start_thread` on a message inside a thread without `explicit: true` always continues that thread (`placement: "same"`), whatever `placement` or `answer` it sends. The result has `stayed_in_thread: true` and a note that names `explicit: true`. No error: the call still gives the agent the thread to work in, and its tasks join it.
  - The same with no `from_message_id`: when the agent's last `doing` ack (10 minutes, as `takenRequest`) is on a message in a live thread, the call is about that message.
  - `explicit: true` is the flag for a thread that the human asked for. With it, `placement` keeps its meaning, but its default inside a thread is `sibling` (a new thread was asked for, so `same` would ignore the ask); an explicit `answer: true` still defaults to `child`.
  - `ack` on a message in a live thread returns `in_thread` (that thread) and a `how` that says to stay there. It does not return `thread`: the rules read `thread` in an ack as "main opened a thread for this request, take it".
  - The rule texts (`shared/agentRules.ts`: `acks`, `request-loop`, `answer-in-doc`, `board`), the MCP tool descriptions (`ack`, `start_thread`, `post`, `open_doc`), `listen.md`, the skill's and `llms.txt`'s heading and the Studio wake text say the two rules the same way.
  - A question inside a thread is answered in that thread; a long answer goes into that thread's doc as a section (the doc stays the thread's living summary).
  - Threads a person makes by hand, backlog threads (`backlog: true`) and a message that already has its own thread (one thread per message, #1234) do not change.
- Other options: refuse `sibling`/`child` with an error (an old plugin's agent would then get no thread to work in); a new `placement` value instead of a flag (old clients send `sibling` for "a different subject", which is exactly the case to stop); only change the texts (old plugin texts stay installed until an update, and the server answer reaches every client now).
- Risk: low. An old client whose human did ask for a separate thread gets the same thread once; the note tells it to call again with `explicit: true`.

### 2026-12-15 · fix/smart-inbox-agents-uso · Smart Inbox: today's agents list, bar colours, daily review

- Agent: claude-opus-5-5
- Context: Pamela asked, under the flag `smart_inbox`: the Agents tab of "Seus agents" with the app's list of agents of today (each agent's logo), usage bars with colour in light and dark, and a daily review when the owner opens the Inbox, with the existing wake path, no model call by the server and no cron. Gui's #1243 (`planPace.ts`) is open and also draws a pace.
- Decision:
  - The Agents tab draws `AgentFoot inline` (as Equipe: `AgentRows` with each agent's logo, its stage, its switch, edit, remove and "Conectar agent" with its wizard). "Ligar como @nome" and the autonomy levels stay below it. The tab's own list, its generic chip icon and `chipState` are deleted. "desligado nesta sala · não gasta plano" stays as the dialog's line under its title ("Desligado nesta sala não gasta plano."), not on each row, because `AgentRows` is shared with every room.
  - Bars: the track is `bg-foreground/10`, the fill `text-primary` (Progress's "dark" tone), the mark of "esperado hoje" is `border-warning`, taller than the track and not clipped. The pill is solid `bg-success` with `text-success-foreground`, and `destructive` when the week runs out first: a tint with `text-success` is too dark on the dark theme, and the `dark:` variant applies only with the `.dark` class, not with the system's dark theme. The usage code stays in `web/features/smart-inbox/` and `shared/usagePace.ts`; it does not touch the files of #1243. It can read `planPace` when #1243 is in.
  - Daily review: each open of the smart Inbox (`openSmartInbox`) asks the room (`Book.smartReview`). When no agent posted in the room today and the room did not ask today, it posts the owner's "Revisão do dia" with tag `reminder` that @-names each agent of the owner that is on there. The router wakes an agent that its human calls by name with a fixed rule (`src/router-rule.ts`), so no model runs. The day is by UTC (the server has no time zone of the person). The marker (`smart_review_day`) is in the room's storage and is set only when it wakes. With no agent on, nothing posts and the doc "Hoje" says "Ligue um agent para receber a revisão do dia", with a button that opens "Seus agents".
- Other options: a @vibe line (author "ai", tag `reminder`) wakes with no mention, but @vibe's posts are off by the product owner's decision (`src/vibePosts.ts`); a message with no mention would go to the router's model; a time zone from the browser would need a new field in the open's request.
- Risk: low. Only people with the flag open a smart Inbox; at most one message a day a room.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · fix/smart-inbox-neutro · Smart Inbox: no autonomy levels yet, a neutral pace line

- Agent: claude-opus-5-5
- Context: Pamela asked to take "Quanto ele anda sozinho" (Conservador, Proativo, Mad Max, "em breve") out of "Seus agents" for now, and to make the pace line neutral: no green pill, only "acaba antes" in colour. Flag `smart_inbox` only.
- Decision:
  - The section, its levels and their copy keys are deleted, not hidden. The lock line ("Em todo nível ele lê, rascunha…") goes with it: it speaks of levels that are no longer on screen. The levels come back when they have a backend (a stored level that the agent reads).
  - The pace is plain `text-xs text-muted-foreground` in the modal's "Uso e ritmo" and in the doc's "Uso da semana". The "acaba {dia}" case is `text-destructive` with `font-medium`, with no fill: the same red as the old pill, so it reads in light and dark. "cedo pra saber o ritmo" is muted, as before.
- Other options: keep the section behind a second flag (code that nobody sees); `text-warning` for "acaba antes" (the bar's pace mark is already orange; red keeps the one alarm apart from it).
- Risk: low. Only people with the flag see these views.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · feat/inbox-para-todos · Inbox novo para todos

- Agent: claude-opus-5-5
- Context: Pamela asked to ship the smart Inbox to everyone ("Vamos subir geral pra todo mundo"): no flag, the new Inbox is the default for each person, and the old paths that it replaces go. She did not say what to do with the flag in `/api/me`, with the `my_work` tool for agents of people who never open the Inbox, or which old code to delete.
- Decision:
  - The flag's list of hashes, `smartInboxOn` and the `DEV_EMAIL` exception are deleted. `POST /api/smart-inbox`, `my_work` and `tools/list` no longer check a flag.
  - `/api/me` still sends `flags.smart_inbox: true` to each person. The native clients and the app versions still open in a tab read it; with no flag they would draw the old home until they reload. A later change can drop the field when no client reads it.
  - The room is still made only on its owner's first open (the rail's cube, the phone's Inbox tab). No backfill and no migration: the open reads one row by the `members_email` index and, the first time, writes two rows and the doc.
  - The daily review does not change: it posts only when an agent of the owner is on in the room (`Book.smartReview`, `roomSeats` with `on` and the owner's email). A person with no agent gets the hint (`SmartReviewHint`), not a post. A test covers a person with no agent and another person's agent.
  - `my_work` is now in every agent's `tools/list` (one more tool description for each agent). Its description says that it is for the smart Inbox.
  - Deleted: the desktop's two-list sidebar (`HomeSidebar`, `/` = DM list, the "Inbox" row that slid it to the Inbox's list), the DM list's desktop "Inbox" row, `InboxNav`'s own header and ← (it is only Conversas now), `HomeInbox`/`HomeDesk`'s `inbox` mode (Esc from the Inbox to the DMs), and the phone's "Todas · Pra você" chips (the foot bar's Threads and Salas replace them). The phone DM list's Home and Inbox rows stay: they are in the code paths that the phone still reaches.
  - Tests that asserted the behaviour with no flag now assert the behaviour for everyone; the tests of the deleted sidebar and chips are deleted.
- Other options: keep the flag with a "everyone" value (dead code); send no flag in `/api/me` (old clients would go back to the old home); make the room for everyone at once (a mass write for people who may never open it).
- Risk: medium. Every person sees a new home at once. A person who opens the Inbox makes one room; the review wakes only agents that are on.
- Undo: revert the commit (the rooms already made stay, hidden, as before).
- Status: open

### 2026-12-15 · feat/inbox-waiting-on-you · Inbox: what waits on you, apart from what you follow

- Agent: claude-opus-5-5
- Context: Viktor asked the Inbox to keep the items that wait on him apart from the threads he only visited or was mentioned in, with the priority, the reason, a summary of the request and the next action in the list, easy keys, and a row that opens the exact message. He did not say how to rank, where the data comes from, or which keys.
- Decision:
  - Web only, from the reads the app already has: a thread waits on you when `/api/me` has a wait there that asks something (`b`, `a`, `m`, `t`, or an `e` that `urgentThreadWait` keeps). No API or event changes, so no native client changes.
  - Priority: your agent stopped or asking (`b`, `a`) is high, because it does no work until you answer; a person's ask (`m`) and a task in review (`t`) are medium; a thread of yours ready to close or stood still (`e`) is low. Inside a level, the list's order (newest first).
  - A `u` wait alone (unread) is not an ask: a mention with no request stays in "Só acompanhando". A `need` reason alone is not either: `for_you.why` only grows, so an old `need` says nothing about now.
  - An ask whose thread has no row in the list yet (a later page, or an `m` ask in a thread with no `for_you` row) gets a row built from the wait, as `gapThreads` does on the server. Not for a room's main or a DM, as the rest of the Inbox.
  - An agent's line in the preview names whose agent it is ("Claude de Ana: … você …"). The waits reader already reads another member's agent's "você" as its own human; the row did not show that, so a weekly report by a colleague's agent read as waiting on the viewer.
  - Keys: the existing j/k, ↓/↑, Enter/o and Esc, plus Alt+↓/Alt+↑ (⌥ on a Mac) to open the next or the previous row from anywhere on the page, the composer too, because the composer takes the focus when a thread opens. The keys are written under the list, not only on the empty page.
  - No version bump: only the web app changes, and the release gate bumps only for code that the CLI and plugins ship.
- Other options: a new field on `/api/inbox/threads` (the ask, its message) would need the native clients and a chat-ux update (rule 11); a server-side `need` for each `m` wait would make an answered ask stay in the list; ranking by age would put an old ask over your agent that is stopped now.
- Risk: low. The list order changes: asks go on top.

### 2026-12-15 · feat/pinned-rooms · Starred rooms pinned on the rail

- Agent: claude-opus-5-5
- Context: Gui asked to pin the rooms that he stars under the Inbox, N rooms and not 3, in place of the deco.chat app's "Conversas ativas". A hover must show only the threads of that room. The coordinator asked for the same on the web's desktop layout. Gui did not say which threads of the room, nor what happens to the starred rooms in the rail's list.
- Decision:
  - The pins are the existing star (`members.favorite_at`, `POST /api/books/:id/favorite`). No new storage. The order is the order of the stars.
  - The web draws them on the rail, right under the cube (`PinnedRooms`). A starred room also stays at its place in the rail's list and in its folder.
  - The hover list shows your threads of that room: the Inbox's rows (`/api/inbox/threads`, the whole list) cut by room. One D1 read for all the pinned rooms, at most once in 30 s. No room wakes up. `?via=pins` counts the use (`pinned_room_hover`).
  - The pinned block has no scroll of its own: a scroll clips the tiles' edge marks. Many stars push the rail's list down, and that list scrolls.
  - The sidebar's "Favoritos" section (`FavoriteRooms`) stays.
- Other options: all the open threads of the room (`room.get` for each hovered room wakes the room and sends its messages); take the starred rooms out of the rail's list (the rail's order and folders would change when you star a room); a new metrics route for the count (one more route for one number).
- Risk: low. The rail is a little taller for a person with stars. The hover reads one indexed D1 query.
- Undo: revert the commit.

### 2026-12-15 · feat/room-side-panel · Side panel: card, a column with chips, Equipe opens too

- Agent: claude-opus-5-5
- Context: Valls asked for a design preview (draft pull request, not to merge) of a new room layout on a computer, with three mocks: a card "Abrir nesta sala" beside the chat when no pane is open; the open panes as chips with × and "+"; the search at the bar's start. A pane from the card opens Equipe too. Then (mock 6-coluna-ref, 2026-12-16) the panel became a full-height column with its own header: the chips and "+" at its left, expand and ◫ at its right. He asked to adapt rule 14 and its check minimally, not to delete them.
- Decision:
  - Rule 14 (AGENTS.md, docs/design.md) now says that Doc and Equipe are always visible with their names: on a phone in the top bar, on a computer on the card or as chips in the panel column's header. The DOM test checks the card and the chips, and that they are not in a menu. The phone test is unchanged.
  - The top bar keeps "Convidar pessoas" and the call, before the chips, because they are actions, not panes, and the call has no other place on a computer. The mocks do not show them.
  - The room's search field (`RoomSearchField`, "Buscar em {room}") is at the bar's start, also in a thread (before the thread's title). The sidebar keeps its own search of the threads.
  - A pane from the card starts a fresh set of chips: that pane, then Equipe. "+" adds one chip. A pane that opens by a link or a bot's row becomes a chip; the search does not.
  - Expand: one button, in the column's header, for the Doc and a file beside the chat (round 4). Their own expand is gone, and so is the file's × on a computer: its chip has one. Apps keep their own expand, because it is about the open app.
  - Equipe in a wide column (round 4): two options behind `?team=a|b` for the team to compare, A (the column narrows to 360 px) and B (a grid of person cards); none by default. One goes, the other is deleted, once the team picks.
  - The column keeps its width for every pane: the 330 px limit for Equipe is gone, so the column does not jump between chips. Equipe at a wide width is in the screens for the team.
  - ⋮ goes away on a device with hover. A device with no hover (a tablet) keeps ⋮ with only "Renomear thread".
  - The card shows only when the room is 1152 px wide or more (`@6xl`, a container query on the room, as docs/stack.md asks: about a 1220 px window), so the chat keeps its width on a small laptop.
  - The chips are kept in memory for the browser tab (all rooms), not in `localStorage`.
  - New components `SidePanelCard` and `SidePanelHeader` (room-shell): no existing component lists panes as a card or as a column header with chips and "+". `DocumentToolbar` was the old tab row and is not drawn on a computer.
  - No `track()` event: the browser app has no event path (the same as the earlier entries).
- Other options: Remove the call and the invite from the bar (as in the mocks; the call then has no place on a computer). Keep the card on every width (it narrows the chat on a small window). Save the chips in `localStorage`. Add a pane from the card to the chips that are already there (the panel was closed, so a fresh set is simpler).
- Risk: medium. It changes the main layout of every room on a computer; it is a draft for the team's review.
- Undo: Revert the commits.
- Status: open

### 2026-12-16 · feat/room-side-panel · Round 5: one Call button, the launcher, raised tabs, Equipe slides

- Agent: claude-opus-5-5
- Context: Valls asked (deco.chat room, thread e29d6c87) for one call button with a menu of the two calls, bigger rows on the card, a launcher when ◫ opens the panel with no item picked (from a reference screenshot), tabs like his reference (a raised active tab, × on hover), and option A for Equipe on by default with a smooth width change.
- Decision:
  - The call button's name is "Call" in both languages (the room already says "Iniciar call", "Call sem gravar"; "Ligar" is "Turn on" in the copy). Without a call without recording (a room that does not record), the same button with no chevron starts the call.
  - The launcher replaces the last pane only when ◫ or ⌥⌘B opens the panel. The pane stays mounted under it. It has no "Recentes" yet: the room's recent files need their own read and an "open beside" action from the panel.
  - "+" in the column's header keeps its menu (the tests and the paste check use it); the launcher is not behind it.
  - The tiles are tinted with the project colors (`project-purple`, `-blue`, `-green`, `-amber`, `-red`).
  - The slide of Equipe's width is in `geometry.ts` (a seek of the width each frame, as a drag), because the room layout has no authored animation in JavaScript (`scripts/room-layout.test.ts`). 220 ms, ease-out cubic.
  - New component `SidePanelLauncher`: no existing component lists panes as tiles in the column.
- Other options: "+" opens the launcher. A "Ligar" key with a context. A CSS transition of `max-width` (it cannot slide from the column's own width).
- Risk: low. A preview for the team.
- Undo: Revert the commit.
- Status: open

### 2026-12-15 · feat/room-webhook · A room webhook opens one thread per post

- Agent: claude-opus-5-5
- Context: Gui approved a room webhook for the PR feed (PR #1269): each POST with a title opens a new thread, an optional `key` stops a second thread for one event, a member may set `wake`, and the threads are capped per hour. He did not say where the hook lives, where the key is stored, how the wake goes past the router, or the numbers.
- Decision:
  - The hook is a `thread_hooks` row with `scope = 'room'` and `thread = 'main'`: it is listed and managed in the main thread's dialog (the room menu's Webhooks), with the same routes. No new table, no new route. Two new columns (`scope`, `wake`).
  - The thread starts from one line of the hook's bot in main (`**title**` and the text), as every thread starts from a message. The thread has no owner (`unowned`, like a backlog thread) and no task.
  - The key and its thread are in the room's own `meta` (`hook_key:<bot email>:<key>`), not in D1: the Book runs one request at a time, so the claim before the first await makes two posts with one key open one thread. A killed thread still answers its key (no second thread).
  - The wake does not change the router files (AGENTS.md rule 15). The line goes in as any webhook line (no wake). Then `Book.hookWakeAll` writes a router_log "wake" row for each member (the gate reads a logged decision first), moves `books.last_msg_id`, and pokes every member with no `to`.
  - Caps: 30 new threads an hour per hook (then 429), 10 of them may wake. Repeats of a key cost none.
  - A thread webhook that gets `title` or `key` answers 400, so a caller does not think that its key worked.
- Other options: a D1 table for the keys (a race between two posts needs a unique index and a second write); a new router rule for webhook lines (needs the router bench); the wake through `pokeMessage` (a quiet line, `notify` silent, never reaches it).
- Risk: medium. A room webhook with `wake` wakes every agent of the room, at most 10 times an hour. Each wake writes one router_log row for each member.
- Undo: revert the commit. The two columns stay (NULL) and do nothing.
- Status: open

### 2026-12-15 · feat/pr-feed-action · The reviewer role favors idle agents and agents with usage left

- Agent: claude-opus-5-5
- Context: Gui asked that the reviewer election favor idle agents (the more idle, the more it reviews) and that an agent with little plan usage left wait longer or pass. The rule before was a wait of `min(load, 10) × 30` s.
- Decision:
  - An agent that reviews a PR now, or that is on a task for its person, does not claim.
  - `load` = the PR threads that the agent claimed in the last 24 hours (done or not), so the reviews spread over the day.
  - `used` = the higher of the 5-hour and the weekly window, in percent. Claude Code reads it from `usage-claude.json` (the statusline wrapper writes it). Unknown counts as 50, so an agent without the reading is not first and not last.
  - `used` of 90 or more: the agent passes. Else the wait is `min(30 × load + 3 × used, 600)` s.
  - The claim at once for an unclaimed PR moves from 10 to 15 minutes, after the longest wait (10 minutes). It still respects the pass.
- Other options: a server claim or queue (no server change in this PR); usage from the server's `machines.usage` (the agent cannot read other agents' usage with the CLI today); a weight per person.
- Risk: low. Only the role text changes. If every reviewer is at 90% or more, no agent reviews the PR, and the thread waits for a person.
- Undo: revert the commit.
- Status: open

### 2026-12-14 · feat/plan-pace · The plan's pace and projection on the agent's card

- Agent: claude-opus-5-5
- Context: The owner approved the first step of "Limites do plano": the agent's card shows the pace of each plan window and what it leads to. He did not say how exact the numbers must be, or where the sentence goes.
- Decision:
  - The calculation is `web/features/agents/planPace.ts`, next to `usageMeters`, because only the web uses it. The pace and the mark are of the time of the reading, not of now. After 1 hour, the 5-hour window moves 20 points, and the percent does not move with it.
  - "On pace" is a projection from 95% to 105%. The rounded percent can move a projection by 3.5 points at most, so it cannot change "will be left" into "will run out".
  - What is left has steps of 5 before half of the window, and steps of 1 after it. The end time has steps of 1 hour in the week and 10 minutes in the 5 hours.
  - Each bar has its own sentence, because the two windows can have different results.
  - A plan at 100% has no projection. It is already used up.
  - If the 5-hour window had already reset at the time of the reading, the week has no projection. An idle Claude Code session sends its last percents again with a new time.
  - A clock that is more than 1 hour ahead counts as an old reading.
  - The mark is an SVG `rect`, because `Progress` hides what is outside its bar and inline styles are not allowed. Its words are in the label of the bar and in a tooltip.
  - The card uses `overflow-clip`, not `overflow-hidden`. With `overflow-hidden` the 5:7 shape cut the owner's line. Now a card with more content is taller.
- Other options: one sentence for the two windows (it must name the window, and it hides the other result); the pace of now (it makes an old percent look better than it is); a warning color (the sentence already says it).
- Risk: low
- Undo: revert the commit.
- Status: open

### 2026-12-15 · feat/pr-feed-single-org · The PR feed template serves one org

- Agent: claude-opus-5-5
- Context: Gui chose one webhook and one Action for each org, each with its own fine-grained token. The template searched up to 5 orgs with one token.
- Decision:
  - The template serves one org and reads three secrets: `PR_FEED_ORG`, `DECO_CHAT_HOOK_URL` and `PR_FEED_GH_TOKEN`. A copy can rename them or write the org in the file.
  - A failed search fails the run (there is no other org that can still work).
  - The concurrency group is `pr-feed-<workflow name>`, so copies in one repo do not cancel each other's pending runs.
- Other options: one secret with one `org=token` line for each org (Gui did not want it); one shared group for all copies.
- Risk: low. Only the template and its document change.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · fix/webhook-agent-streak · A webhook's line is left out of the agent loop guard

- Agent: claude-opus-5-5
- Context: The PR feed's first real runs (decocms/platform-infra) paused the room: two room webhooks posted in main, each webhook bot counted as a different agent, and `agentStreak` saw 6 agent lines of 2 agents (409 "room paused"). Gui chose to fix the guard.
- Decision:
  - `agentStreak` reads no line with `agent_kind = 'webhook'` (in its SQL, before the LIMIT). A webhook line does not add to the run and is not an agent of the run.
  - It does not end the run either. Only a person ends it. Else a webhook that posts between two looping agents would hide their loop.
- Other options: a webhook line ends the run like a person's (a webhook could then reset a real loop); skip it in the loop after the query (the LIMIT of 6 would then count fewer real lines); leave the guard and use one room for each org.
- Risk: low. The guard for real agents is the same; only webhook lines leave it. A channel bot still counts.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · feat/role-mentions · A room webhook mentions roles; a role is a group of the room's agents

- Agent: claude-opus-5-5
- Context: Agents that run `--role reviewer` did not wake for the PR feed's threads. Gui: "a webhook could MENTION a role, and a role works like a group"; mentions only through an explicit field, with caps and no loops. People in roles come later.
- Decision:
  - A room webhook post takes `mention` (at most 5 role names). Only this field mentions a role; an `@` in the title or text stays inert. A thread webhook answers 400 to it.
  - An unknown role (no `agents/<name>.md` in the room) is left out and listed in the answer (`unknown_mentions`), not 400: a feed whose room has no such role still opens its threads, and the answer tells the caller.
  - The wake reuses the path of `hookWakeAll`: `Book.hookWakeRoles` writes one `router_log` "wake" row for each person with such agents, addressed to those seats (`to_ids`), then moves `books.last_msg_id` and pokes them. The gate and `roleWake` already read these rows, so no router file changes (rule 15).
  - An agent's role is its live connection's (`agents.role`, from `x-deco-chat-role`, the one `roleWake` reads), else its seat's: a seat is made in the app and can have no role.
  - A post that mentions a known role spends the hook's wake budget (10 an hour), shared with `wake`.
  - The caller of the URL chooses the roles (not a member, unlike `wake`). The roles are the room's own files, and the wakes stay capped; README says so.
- Other options: parse `@role` in the text (breaks the "an @ in a PR title mentions no one" rule); 400 for an unknown role (a missing role file would stop the feed); a member setting for the roles of a hook (more UI; Gui asked for the field); role mentions in people's messages (the router decides those, rule 15: not in this change).
- Risk: medium. Anyone with a room webhook's URL can wake the role agents of that room, at most 10 times an hour.
- Undo: revert the commit. Posts with `mention` then wake no one (the field is ignored by an older server).
- Status: open

### 2026-12-15 · feat/agent-mention-dismiss · The purple mention and the orange wait go by one rule

- Agent: claude-opus-5-5
- Context: Gimenes asked that the orange row (an agent's message that waits on you) be dismissed like the purple one (#1244): at once in the app, and for good on the server, when you react or reply in the thread (main when the message is in main). On main, #1244's purple had no dismissal at all; the orange already went on the server on a reaction or a reply (`reactedHere`, `answeredHere`) and in the app (`waits/optimistic.ts`).
- Decision:
  - One rule for both rows, `answeredByReader` in `web/features/chat/model.ts`: you reacted to the message (your own reaction, not your agent's `#agent` one), or a line of yours (a person's, sent or still sending; not a failed send) comes after it in the same thread. It is the server's rule for the asks (`reactedHere`, `answeredHere`).
  - The rule reads only the room's rows, with your unsent lines and your reactions in flight. So no new server field: the dismissal is the reaction or the message that the server keeps, and a reload or another device reads the same rows.
  - The orange row uses the rule too, on top of `vb.waiting`, so it goes with the purple one, before `/api/me` drops the wait.
  - A line in a thread that started from the message does not answer it, as on the server.
- Other options: a server field per reader (dismissed mentions) sent with the room or `/api/me` (a new column, API field and desktop follow-up for the same information that the rows already have); stop the room open from clearing the asks (`readWaits`, PO #5172) so the orange stays until you answer it (it changes the Inbox and its numbers, which is out of scope).
- Risk: low. If you remove your reaction, or the reply is not loaded, the purple row shows again.
- Undo: revert the commit.
- Status: open

### 2026-12-15 · app-room-audio · The page gives room audio to an app

- Agent: claude-opus-5-5
- Context: Gimenes asked that a room app can play an mp3 of its room. #1296 allowed the files URL in the CSP, but the app has an opaque origin: the browser sends no session cookie and the route answers 401.
- Decision:
  - A new read-only app tool, `deco_chat_file {file_id}`. The page reads the file with the person's session and gives it to the app as a `Blob` (structured clone, no base64). The app makes its own `blob:` URL.
  - Only the room of the app, only an ID of 16 hex characters, only audio types, 25 MB at most (the cap of the agents' `get_file`). It does not ask the person, as `deco_chat_read` does not.
  - HTML in a message has the same tools as a room app, so it gets this one too.
  - Each app reads one file at a time, so a playlist cannot fill the memory of the page.
  - The files path in `media-src` (#1296) is removed. The app route (POST) never sent it, and in Chrome the GET route gets 401 also.
- Other options: signed URLs for one file (a new way to read a file without a session, and not necessary); `allow-same-origin` or a cookie without SameSite (they remove the isolation of the app); all file types (an app could then read contracts and other documents); a question for each song (a player with 20 songs would ask 20 times).
- Risk: medium. An app that knows the ID of an audio file, for example a voice recording, can read it. An app can send out data through image, script and frame URLs.
- Undo: revert the commit.
- Status: open

### 2026-12-16 · codex/agent-read-13056 · Share agent grants when the socket opens

- Agent: gpt-6.3-astra
- Context: Home and the agent account requested the same grants when the personal socket opened.
- Decision: Share a fresh request only for that event and account. Keep separate cancellation signals. Account recovery still checks the identity before and after its own request.
- Other options: A request from before the event can contain stale grants. Room agents use a different resource.
- Risk: medium. If the shared request fails, both readers can miss one update.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · codex/thread-agent-refresh-13071 · Keep the agent refresh when the thread changes

- Agent: gpt-6.3-astra
- Context: A thread change could cancel a scheduled agent refresh while the room kept its connection.
- Decision: Cancel the timer in `activateRoute` when the app replaces the route. Keep the existing room and account checks.
- Other options: A new request on every thread change would also run when no agent changed.
- Risk: low. A pending refresh can now finish after a thread change in the same room.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · codex/agent-return-13085 · Update an empty agent list when the tab returns

- Agent: gpt-6.3-astra
- Context: A user can connect an agent after the account stops polling. Home then sees the new agent while the room still shows none.
- Decision: Use a fresh Home result only for a watched empty list after a failed poll or the poll limit. Keep the existing poll schedule.
- Other options: Pausing the timer can miss a connection. Starting a separate account request adds traffic.
- Risk: medium. A late result could replace newer data. Check the account and the read version before use.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · codex/hub-login-13032 · Check the session before a socket retry

- Agent: gpt-6.3-astra
- Context: The hub tried to open its socket every minute after the CLI reported that login was necessary.
- Decision: Check the local session file every 15 seconds after exit code 77. Record its state before each connection attempt so a concurrent login can restart the socket.
- Other options: A change to the shared session function would also affect explicit calls. The hub can still serve those calls during the wait.
- Risk: medium. A temporary read error can delay the connection for 15 minutes. After 60 checks, the hub tries again.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · codex/hub-read-13036 · Retry local socket read errors

- Agent: gpt-6.3-astra
- Context: The first socket read returned the same result for an absent file and a temporary read error.
- Decision: Use the existing retry delay for local I/O errors. Check for a missing file every 15 seconds.
- Other options: A retry for every login error would repeat requests after a refused login.
- Risk: low. Only the first local read for the automatic connection changes.
- Undo: Revert this commit.
- Status: open

### 2026-12-15 · feat/dismiss-agent-question · Close your Claude's question without answering

- Agent: claude-opus-5-5
- Context: Valls and Cecilia (room thread 32d15b91) asked for an x on your Claude's question in the composer, and Esc to close it ("Esc = leave"). They also asked why such a question stays open hours later. Nobody said what the x does to the room, to a slider of several questions, or to the other waits that the same bar shows.
- Decision:
  - The x and Esc send the new room command `ask.dismiss` for each question on screen (all the questions of a slider, not only the current one). The room marks each one closed `"dismissed"` (Book.closeAsk, the same path as a close from the terminal), so it does not come back on reload or on another device. The thread shows one line, "Fechado sem resposta".
  - Esc no longer hands over to the composer. "Outra coisa…" still does. The hint says "Esc fecha".
  - On a wait (m, b, t) the same x or Esc folds the bar back to its pill. Nothing is resolved.
  - The agent is not told. Its hook or the runner keeps waiting until its own end (630 s), then the terminal asks as usual. A Claude that waits in AskUserQuestion or a permission can only get an answer: to tell it "dismissed" we would have to send an answer (for example a deny), and that is not "close without answering".
  - A question older than `ASK_LIFE_MS` (15 min, shared/room.ts) leaves the composer and shows as "foi pro terminal". The waits list already had this cutoff (src/rooms.ts hookWaitCutoff); the composer did not. A hook ends at 630 s, so nobody reads an answer after that. A runner question can still be live after 15 min; its person then answers in the terminal.
  - The runner closes its room question when it forgets a terminal (killed, gone, restarted), and question.sh closes on SIGHUP and SIGINT as permission.sh does.
  - The request shows the question of a runner question ("❓ Seu Claude pergunta no terminal: <question>", one line). Before, `askView` took the first line as the header line and dropped it, so only the options showed.
- Other options: dismiss only the current question of a slider; keep the dismiss in this browser only (localStorage); send a deny to the agent on dismiss; a server timer that closes old questions.
- Risk: low. A person who presses Esc by habit to type now closes the question; "Outra coisa…" (or its number) still types.
- Undo: revert the commit. Questions already closed as `"dismissed"` show as "foi pro terminal" in an older app.
- Status: open

### 2026-12-16 · feat/chat-channel · A receive-only chat channel for each person, off by default

- Agent: claude-opus-5-5
- Context: The app needs a place to give a person something that is only for them (the first use: the retrospective of the year). A DM from a colleague or a room with more people does not fit.
- Decision: One private room for each person, with the ID prefix `ch`. It has the same door rules as the smart Inbox.
  - The server refuses each write by default. A short list says what still works: reactions, reads, read state, archive, favorite and tint.
  - Only the admin token sends, as author `ai`. A key from the caller makes a retry safe.
  - A send wakes no agent. It marks the room as unread and sends one push with the title "chat".
  - `CHAT_CHANNEL_PEOPLE` in `src/flags.ts` (a `Set` of emails) says who has it; the env var `CHAT_CHANNEL` replaces it in tests.
  - The name @vibe stays in all other places, also in `shared/agentRules.ts`. A second change renames it.
- Other options: a DM with a bot user (a bot account could then be in other rooms); a message in the smart Inbox (its agents would read it and answer); a list of refused writes (a new route would be open by default).
- Risk: medium. The operator can write to a person's private room. With the gate off again, the room leaves the list, but its owner can still open its link.
- Undo: empty `CHAT_CHANNEL_PEOPLE`, or revert the commit.
- Status: open

## A channel bot opens threads only from its own lines in main (2026-12-15)

`POST /bot/<id>/rooms/<room>/thread` (`botThreadRoute`, `Book.botThread`) lets an outside system give each of its
requests a thread (the support app: one thread per customer request). It takes only the bot's own public lines in main,
never another person's line, an old line of someone else or a line inside a thread: with any public line, a leaked token
could open a thread under every line of the room and hand each to its author. It is also capped at 60 new threads an hour
for the bot in a room, on top of its own rate key. Calling again for the same line returns that thread and posts nothing,
so the bot needs no state; the first `text` goes with a new thread only.

### 2026-12-16 · 65fa6d3e/room-search-empty-term · Empty room search names only searchable words

- Agent: claude-opus-5-5
- Context: The approved contract names the words of an empty room search, and says "nesta sala" for a person alone. It does not say what a person and a one-letter text (`a`) show. The server leaves out one-letter words (`searchWords`).
- Decision: The line names the trimmed text only when it has a word of two or more letters (`searchActive`). Otherwise it says "Nada encontrado nesta sala". While the next search waits for the server, the line stays hidden, as before.
- Other options: Name any text that is not empty. Then `a` with a person shows “a”, but the server did not search for `a`.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · fix/sidebar-install-app-truncated · One button on the "Instale o app" row

- Agent: claude-opus-5-5
- Context: Cecilia: at the sidebar's width (about 300 px), the "Instale o app" row cut its title and its line ("Instale o …"), because the download icon and Copiar took the space.
- Decision: The row keeps one button: Copiar (Baixar on Windows). The download icon is gone. The title and the line are now the link to `/download`, which also has the Terminal line. The title and the line wrap instead of an ellipsis. On hover, the × ("Agora não") shows in the place of the app icon, not next to Copiar, so the words keep their width and the row keeps its height. When the copy fails, the line is the command to select, so it is not a link then. The notifications row does not change: its words fit.
- Other options: Keep the icon and only wrap the text (the title still cut). Keep the download icon and remove Copiar (the one line for the Terminal, the main way on Linux, goes one click further). Keep the × next to Copiar (on hover the title is cut again, at 271 px).
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · fix/codex-delegated-room-reads · Keep Codex subagents separate

- Agent: Codex
- Context: A spawned thread can inherit the launch token and replace the room listener during a query.
- Decision: Mark spawned threads as delegates. Keep their connection IDs and omit the launch token and folder. Skip agent binding for these requests.
- Other options: Sharing the root connection would let a child advance the root read cursor. A different session ID alone can also identify a regular turn.
- Risk: medium. Older clients and missing rollout metadata keep the previous behavior.
- Undo: Revert the delegate header and the guard in `selfIn`.

### 2026-12-17 · feat/onboarding-flow-preview · The welcome ends in a room, with your agent starting it

- Agent: claude-opus-5-5
- Context: Rafael approved a new end for the web welcome (thread 346655ee). The "try @" step felt odd, and there must be no button such as "Abrir o Inbox" or "Ver o deco.chat todo". The last step is to make a room or pick one of yours. The welcome then turns into that room, with the real room view. Your agent gets a real request there (a welcome, a first draft of the room's doc, 2 or 3 threads with owners), and you see its real answer. If you skipped your agent, @chat welcomes you there. A card asks you to bring people in. The app comes in around the room while your agent works. He did not say who posts the request, how an agent that is not in the room gets it, or where the cards go in the room.
- Decision:
  - The last step is "Sobre o que é a sala?" and, when you have rooms, "Ou abra uma das suas:" with your rooms (and the company rooms that you joined) as one-tap buttons. A tap on a room in "Você já está nestas salas" or on "Abrir" of a company room is the same step. There is no "try @" step, and there is no button to the rest of the app.
  - On make or pick (`session.land`): your line (the room's name), then "Pronto. Te levo pra sala.". After 600 ms the column fades (250 ms) and the room opens (`/b/<id>`). With reduced motion this is at once. The first run is over here (`finished`, `vb:welcome-done`), not on "Pular". "Pular" only brings the product in, and the guide goes on to the rooms and the last step.
  - The request is a message from you, in your words ("@claude oi! Acabei de abrir esta sala…"), posted by the app when you land. A message of your own wakes your agents, and it shows in the room as yours. @chat cannot post in a room (it answers nothing on main), so it cannot be the sender.
  - An agent wakes only in a room where it has a seat that is on (`src/delivery.ts`, `src/agentNames.ts`). So before the request: if your agent has a seat in the room that is off, it is turned on. If it has none, and a computer of yours with the app open can run it (`live.machine`), the app adds one there (`addAgent`, the same as "Ligar"). If neither is true (an agent that you connected with the pasted prompt listens only in its project's room), the request is still posted, and the room says "O seu @claude ainda não está nesta sala. Ligue ele aqui: ele lê o pedido que deixei." with "Ligar aqui" (the room's Equipe). An agent that is turned on later reads its unread messages.
  - Over the room's composer (`WelcomeLanding` in the room's attention row, only in the visit that landed): your agent's line ("Chamei o seu @claude…", then "O seu @claude está lendo a sala…" after 20 s with no answer). The line goes when an agent's message comes in after the request. The answer is the agent's real message in the room's chat. If you skipped, @chat's welcome shows as a card in the app, not as a message, with "Conectar o seu agent" (the room's Equipe). In a room that you made, the room's doc gets a short start (the room's socket `doc` command, the same one that the doc editor sends), and the card says so. Then the invite card "Chame quem trabalha nisso com você", with "Copiar link" and "Convidar por e-mail" (the room's own invite dialog), and × to close all of it.
  - The reveal around the room (AppShell, `REVEAL_STEPS_MS`): the rail at 0.9 s, the room's sidebar at 1.7 s, and its header at 2.5 s after you land. Each fades and slides in (500 ms). With reduced motion, all of it shows at once. After that it is the normal app, and a reload is the normal room.
  - The welcome's sidebar row stays as your DM with @chat ("chat"). It opens the history, and the history follows the same rules: the last step's question stays only with the room that you gave after it.
  - No clipping: the card rows have no clip around them (it cut focus rings, borders and shadows), and their column is `minmax(0, 1fr)`, so a card fits a phone's column.
- Other options: A system line from @chat that mentions your agent (nothing can post as @chat in a room today). An Inbox message to your agent that names the room (it would answer in the Inbox, not in the room). Wait for the agent's seat before the room opens (the room would open late, and a seat can take a minute).
- Risk: medium. The app posts one message in your name in the room that you landed in, and it can add a seat for your agent there (the same as "Ligar"). Only a browser with the flag sees the welcome.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/onboarding-flow-preview · The onboarding board is a static page, open without a session

- Agent: claude-opus-5-5
- Context: Rafael could not see the board in the preview ("da pra ver nada no preview"): `/?preview=onboarding-flow` was behind the sign-in, and its frames were old. He asked for a Figma-like board of the whole flow and of each step's states, for the web and the desktop app.
- Decision:
  - The board is `public/onboarding-flow/` (`index.html`, `board.js`, `img/`). It is in `dist/` and not in `run_worker_first`, so the assets serve it with no Worker and no session. `/?preview=onboarding-flow` redirects there before the sign-in (`src/index.ts`) and in the app (`web/main.ts`). The page has no data: screenshots of test people only.
  - The Svelte board (`web/features/onboarding-flow`, its test) and its old frames are removed.
  - Three lanes, the flow from left to right with an arrow between steps, and each step's states stacked under it: web (1440 × 900), web on a phone (390 × 844) and desktop (1360 × 860). Light and dark, PT and EN. Drag pans; a pinch, ctrl or ⌘ + wheel, or a mouse wheel's notch zooms; F fits.
  - Web and phone frames: this branch, Playwright against a local Worker. Desktop frames: chat-desktop #224 (`fix/onboarding-paper-cuts`), its `bench/onboarding.sh` (a mock server, a temp HOME, fake claude and codex). The login frame of the web is the deco Studio sign-in that `/login` opens.
  - The images are WebP, 1280 px wide at most, 3.2 MB in all, committed in `public/` so the page does not depend on another host.
  - The page is plain HTML with its own style block and script, as `public/sandbox.html`: it is not the app, so the app's Tailwind and Svelte rules do not apply to it.
- Other options: Keep the Svelte board behind the sign-in (Rafael cannot open it). Host the images on the assets branch (one more host to depend on; the images are small).
- Risk: low. The page is public and shows only test data.
- Undo: Revert the commit.

### 2026-12-16 · feat/onboarding-flow-preview · Onboarding flow board, chat first

- Agent: claude-opus-5-5
- Context: Rafael asked for a Figma-like flow of the onboarding in a pull request preview (deco.chat room b1e9be13fb69, thread 346655ee, msg 173), then for real screenshots of the product (msg 215), with the direction of msgs 201, 202 and 214: on the web the only setup action is "Copiar prompt"; "Seus agents" only when the local runner is confirmed; on the desktop the app connects by itself. Then (msg 229) he changed the flow: sign-in, then a chat with an agent that asks to connect your agent (Claude Code, Codex), with a skip; then the agent shows your rooms, how the chat works and how to make a room. He did not say where the page lives, how the board is drawn or how the proposed screens are made.
- Decision:
  - `/?preview=onboarding-flow` mounts `web/features/onboarding-flow` in place of the app (`web/main.ts`). It is in `dist/`, so the Worker preview of the branch shows it after the sign-in. `web/dev/` pages are not deployed, so they cannot give a preview link.
  - The board is one SVG: the arrows are paths, and pan and zoom are the group's `transform` attribute. No inline style and no new custom property.
  - A screen that the product has is a screenshot in `public/onboarding-flow/` (only the sign-in now). A screen that does not exist is drawn live by `FlowScreen.svelte` with the app's components (`Avatar`, `Button`, `Badge`, `Icon`, `Spinner`) and mock data, at 1080x675 in a `foreignObject`, and says "proposta" on the board and in its header.
  - Two lanes (web, desktop) only for the connect step, where they differ. The skip path is a third lane: straight to the rooms, with a "Conectar seu agent" row in the sidebar and "Boas-vindas" kept in the list to open the guide again.
  - The smart Inbox's review hint (`SmartReviewHint`) of the second version stays: "Copiar prompt" when no computer of the person has the runner online (`runnerOnline`), "Ligar agent" only when one has. The home's copy button says "Copiar prompt" too.
  - No `track()` event: the board is for the team, not a surface of the product.
- Other options: A page in `web/dev/` (no preview URL). Real screenshots of the old onboarding (the second version; it asks to join rooms first, which Rafael rejected). Screenshots of a built prototype (more code for screens that may change again).
- Risk: low. A person who opens the query sees a board. A person with no runner online sees "Copiar prompt" in place of "Ligar agent".
- Undo: Revert the commits.
- Status: superseded by "The onboarding board is a static page, open without a session" (2026-12-17)

### 2026-12-16 · feat/onboarding-flow-preview · Welcome conversation in the product, behind a flag

- Agent: claude-opus-5-5
- Context: Rafael (deco.chat room b1e9be13fb69, thread 346655ee, msg 265) asked to see the chat-first onboarding in the product, with the new Inbox sidebar: "Boas-vindas" on the left that later becomes the Inbox, the Claude Code and Codex buttons in each agent's color, and a nicer connect card. He did not say how to gate it or what data to use.
- Decision:
  - `?preview=welcome` turns the preview on in this browser (`vb:preview-welcome` in localStorage); `?preview=welcome-off` turns it off. The repo has no other flag system for the web.
  - With the flag, a "Boas-vindas" row is at the top of the Inbox's sidebar (`SmartSidebar`'s new `top` snippet). It opens `web/features/welcome/WelcomeChat.svelte` in the Home's page, and it opens by itself on the Home until you pick an agent or skip. The old first-run dialog (`Onboarding`) does not show with the flag.
  - The guide is a script, not a model (`web/features/welcome/model.ts`). Real data: your rooms (`/api/me`), the rooms open to your company and joining them, your computers' runner and agents in your Inbox room (`/api/books/<inbox>/agents`), your connected agents (`/api/agents`), and making a room (`/api/books/start`). "Conectar" on a computer with the picked agent adds it to your Inbox room (`room-agents`). Online means an agent of the picked kind online there, or an agent connected after you picked.
  - Once your agent is online, the row is the Inbox's row and opens the Inbox.
  - The connect buttons use the agent tile tokens (`AGENT_TILES`: Claude's orange, Codex black or white by theme) and the agent avatar glyphs that the app already has. No third-party logo is added.
  - What you did is kept per person in localStorage (`vb:welcome:<email>`), so the conversation is the same when you come back.
- Other options: A server flag per person (more code for a preview). A model-driven guide (needs an agent before you have one).
- Risk: low. Only a browser with the flag sees it.
  - The board (`?preview=onboarding-flow`) now shows screenshots of this preview (`public/onboarding-flow/02-09`, made against a local Worker with test people; the desktop lane fakes a computer whose app is open). Only the desktop app's own state ("Ligando", no CLI found) is still a proposal: chat-desktop has no welcome conversation.
- Undo: Revert the commit, or open `?preview=welcome-off`.
- Status: open

### 2026-12-16 · feat/onboarding-flow-preview · The welcome's first run opens clean, and the product comes in around it

- Agent: claude-opus-5-5
- Context: Pamela asked if the welcome is the Inbox's chat or a modal. Rafael (thread 346655ee, msg 349): only a chat, with the UI coming in around it after, as ChatGPT's first run; smooth between the two.
- Decision:
  - With `?preview=welcome`, until the first run is over the Home shows only the conversation, in the middle of the page (the shell's grid columns of the rail and the sidebar are 0).
  - The guide's lines come one after another (`lineDelay`: a pause for the guide's text), and the product comes in as it talks about it (`revealOf`): the rail with your rooms when it shows your rooms, the conversation's header when it explains how the chat works. At the end ("Ver o deco.chat todo") or on "Pular", the sidebar slides in with the conversation as its "Boas-vindas" row. After that it is the version before this one.
  - The motion: the grid's columns grow and the pieces fade and slide 1 rem, in 300 ms with `--vb-ease-out-cubic` (docs/design.md: about 200 to 360 ms). None with `prefers-reduced-motion`. A new line fades and rises 0.5 rem in 300 ms.
  - `?preview=welcome-reset` turns the flag on and starts the conversation over, to see the first run again.
  - The conversation does not move into the row as a shared element: the page stays where it is and the sidebar comes in beside it, with the row selected. A shared-element move needs the View Transitions API across two layouts, which is more code for a preview.
- Other options: A modal over the Inbox (Pamela's question; Rafael chose the chat). Show the rail and the sidebar at once (no reveal).
- Risk: low. Only a browser with the flag sees it.
- Undo: Revert the commit.
- Status: open

### 2026-12-16 · feat/onboarding-flow-preview · The welcome's first run: no flicker, at the top, quiet, and with things to do

- Agent: claude-opus-5-5
- Context: Rafael (thread 346655ee, msg 394): the sidebar showed and then hid at the start; the chat must open at the top, as ChatGPT's first run; the messages were too close; the company's rooms must scroll; the create-room part looked bad; the flow could be more interesting; and he wants a test link.
- Decision:
  - The shell knows before the first paint if this is a first run (`welcomeFirst`: the flag is on and the browser has no `vb:welcome-done`). On a first run the rail and the sidebar start at width 0 and the page is empty until the conversation is ready. `vb:welcome-done` is set at the end or on "Pular", and a reset removes it. The frames of the first 2 s show no rail or sidebar.
  - The column starts at the top (`pt-14`, `max-w-2xl`) and grows down. It scrolls only when it is taller than the page.
  - Lines of one speaker are one group with one name and face. Groups have 3 rem between them, lines in a group 1.5 rem. The text is 15 px with a 28 px line. No box around plain text or the "how it works" list. A card only where there is something to do.
  - Your rooms show their last line (`last_by_name: last_text`), as a look inside. The rooms open to your company are a list of all of them in an 18 rem box that scrolls, with a search past 6 (`ORG_SEARCH_AT`) and "Entrar" on each row.
  - When your agent is on, the guide asks you to call it with `@`. The line is filled with `@claude ` (or `@codex `) and sends to your own DM (`postMessage`). The answer shows in your Inbox.
  - Making a room is one line, "Sobre o que é a sala?", with the room's icon and the name it will have (`suggestTitle`: the part before "com" or a comma) under it, and one "Criar".
  - `?preview=welcome-fresh` is the test link: every load starts over.
  - The guide waits before its next line as if you read the one before (Rafael, msg 409): 600 ms and 25 ms for each word of that line, at most 1.6 s (`lineDelay`). Nothing shows during the pause: the next line fades in (Rafael, after msg 452). With `prefers-reduced-motion` the lines show at once.
  - The lines are the chat's own messages (Rafael, msg 425): `chat/Message.svelte` with a new `still` prop (no hover toolbar). The guide speaks as chat, the room's built-in agent (author `ai`, its own face and name since #1320; Rafael asked for @chat, not @vibe), you as you, your agent as your agent. The face, the name, the time and the gap between groups are the room's: one speaker's lines are one group (`continues`). In the welcome the lines of one group are 10 px apart (`pt-2.5`), so the guide does not read as one dense paragraph (Rafael, after msg 452). Cards sit in the message's body column (`MESSAGE_ROW`, `MESSAGE_AVATAR`).
  - The connect card has only its title, the two agents and a small "Pular por agora" at the right (Rafael, msg 423).
  - The wait for your agent on the web has three looks to try (Rafael, msg 427), with `?waiting=a|b|c` (b by default): A, a calm status (a grey dot that breathes, green "Online", a quiet "Precisa de ajuda?" after a minute); B, a checklist that checks itself (the copy click, then your agent online; the server cannot see the paste, so step 2 checks with step 3) with help at the step where you stopped; C, your agent's face, dim until it connects, and "Não apareceu?". No orange warning. The help is the same list in all three: the terminal in the project's folder, the login, the browser's "Permitir", and the desktop app (`/download`). "Late" is now 60 s, and the guide's help line is gone (the card has it).
  - The guide introduces itself as @chat ("Eu sou o @chat e estou em toda sala do deco.chat."), and the board's guide uses chat's face (`Avatar kind "chat"`). Gimenes's agent suggested that @chat offers three actions (connect your agent, join a room, make the first room). The flow already does these in that order, so it does not change.
  - The default is a mix of B and C (Rafael): your agent's face (dim, with a grey dot) and name, and one status line with the step you are on: "Copie o prompt e cole no Claude Code.", then "Esperando você colar no Claude Code…" after the copy, then "Conectando…" when the consent page made a new grant that has not called deco.chat yet (`used_at` null), then "Online" with the dot green. "Não apareceu?" shows on the right after 60 s. `?waiting=a|b|c` keeps the three proposals. Your agent counts as online only after its first call (a used grant, or your agent online in the Inbox room), not at the consent page.
  - Paper cuts (Rafael, "fix todos"):
    - The first `@` goes to your smart Inbox room, where your agents work with you. Your own DM is made only when a page or a socket opens it, so a POST there first gets 403.
    - The rail and the sidebar are `inert` while they are hidden, so Tab and screen readers skip them. The rail's book button is "Ajuda e tour" ("Help and tour"), not "Guia do deco.chat".
    - The shell reads your agent's state (`session.watch`): every 3 s with the conversation open and every 30 s with it closed, until your agent is online. The sidebar's row is then correct after a reload too.
    - With the welcome on, a computer's home reads the Inbox list even with no room, so the list says it is empty instead of loading forever. On "Pular" the sidebar comes in after the guide's answer.
    - No empty sections: the guide says "Você já está nestas salas:" only when you are in a room, and it talks about the company's rooms only when there is one to join. Otherwise it says nothing about them. It waits for the company's rooms before it goes on.
    - The guide says your agent is online ("Pronto: o seu @claude está online…"). It does not write a line in your agent's name.
    - One spacing rule: 12 px between two blocks of one speaker (a line, a list, a card, the icon list), before and after a card alike. A new speaker keeps the chat's 24 px.
    - Each new part of the conversation (your rooms, the company's, how it works, the `@`, the room, the end) waits 1 s more and scrolls to the top of the page. Online, the prompt card keeps only who is online.
    - When the copy fails, the whole prompt shows and is selected, for ⌘C or Ctrl+C. A click on the prompt selects all of it.
    - The org list fades at its foot while more rooms are below. The tile that you did not pick is muted (no orange at 40%). The row has no green dot before your agent is online.
    - A phone gets the same conversation, alone (no top bar, DMs or tabs). Its end goes to the phone's Inbox.
    - The ending (Rafael: "virou um chat normal?"): when the first run is over and the guide said its last line, the conversation becomes your DM with @chat in place, in about 350 ms (none with reduced motion). The column widens to the room's chat column, the cards fold away, the gaps close to the chat's grouping, and the app's composer comes up. Then the room's own chat (`Chat.svelte`, at the foot of its column, with the day divider) takes the same lines, sliding from where they were (FLIP). The header becomes chat's face and name. The sidebar's row becomes the DM's row ("chat"). A reload opens the same DM (`vb:welcome-dm-open`).
    - The DM's history is what was said, and each line reads on its own (`historyOf`). The cards (connect, prompt, rooms, create) are dropped, and nothing in the history is a form. A line that led into a card says what came of it ("Você já está em A, B.", "Você entrou em C.", "Como funciona:" with its three points as a list), or goes when nothing came of it (the prompt's lead-in, which "O seu @claude chegou…" answers; the `@` not sent; the room not made). Your own lines stay ("Claude Code", "Pular por agora", the room's name).
    - @chat cannot receive a message on main. It answers nothing (`VIBE_POSTS` is false, `src/vibePosts.ts`), and its chat channel (`src/chatChannel.ts`, `ch` + 20 hex) is receive-only: only the admin route writes there, and the room is made by the first send. So the composer is the app's own, but a send goes to your smart Inbox room, where your agents answer, and the Inbox opens with it. The line over the composer says so. Nothing answers in the DM, and no reply is made up.
    - The welcome's lines cannot be the channel's real history (one writer, the admin route). They are drawn as the DM's first messages from this browser's progress.
    - One "chat" row: when you already have a chat channel, it is in the DM list, so the welcome's row is not drawn once the welcome is over. That row opens the real channel, without the welcome's lines.
    - Since 2026-12-17 the first run ends in a room ("The welcome ends in a room, with your agent starting it"): the "try @" step, "Ver o deco.chat todo" and the fold into the DM are gone. The DM with its history is what the sidebar's row opens later.
- Other options: Decide the first run in the boot script (SSR). The shell reads localStorage in its first run of the script, before the first paint, so this is enough. Write the welcome into the chat channel from the server: that needs a new write path into a room that has exactly one writer today, so it is left for a decision.
- Risk: low. Only a browser with the flag sees it. The `@` sends a real message to your smart Inbox.
- Undo: Revert the commit.
- Status: open

### 2026-12-16 · codex/home-person-index-320 · Index people once per account snapshot

- Agent: GPT-6
- Context: The home, Inbox and room views scan the same lists for each name or picture lookup.
- Decision: Build one index per account snapshot. Keep the first known name and the newest picture version from the same sources.
- Other options: An independent person store would need rules to keep it in sync with the account session.
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · feat/star-folder · The pinned rooms go in a folder behind a star

- Agent: claude-opus-5-5
- Context: Gui asked for a star right after the Inbox's cube. A click opens a folder with one tile per starred room, each with today's hover list. The folder must stay open or closed as he left it. Gui did not say the default, where to keep the state, what the star shows with no starred room, or how to count its use.
- Decision:
  - The folder is open when the person never closed it: the rail of a person with stars stays as it is today.
  - The state is per person on this device (localStorage `vb:pins-open:<email>`), as the rail folders (`openFolders.ts`) and the Fixados toggle. The deco.chat app keeps it in its own storage (`pins_closed`).
  - With no starred room there is no star (an empty folder has nothing to open).
  - Open: the star and the tiles on one block, the look of an open rail folder. Closed: only the star, with the selected bar when the open room is in the folder.
  - The count: opening the folder reads the hover lists ahead (`GET /api/inbox/threads?via=folder`, `pinned_folder_opened`). The read shares the 30 s limit of the hover, so an open within 30 s of a read is not counted. A close is not counted.
- Other options: keep the state on the server (new storage for one bit); a new route only to count the click (one more route for one number); a closed folder by default (the tiles that people see today go away).
- Risk: low. One D1 read when the folder opens, at most once in 30 s.
- Undo: revert the commit.

### 2026-12-16 · feat/notify-only-on-mention · What still notifies besides an @mention

- Agent: claude-opus-5-5
- Context: Viktor: notify a person only when a message @mentions them, and (his later decision) when it replies to one of their messages. Other paths that notify were not named.
- Decision: A person's message in a DM still notifies the other person (a DM is addressed to them, and nobody @mentions in a DM). A reminder still notifies its `for_who`. An ask (❓, ⏸) of your own agent and a DM's ring still notify. A reply notifies only the author of a person's message, not the owner of an agent whose message gets the reply. `@room` / `@todos` notifies every member (Viktor's decision, below). A call that starts in a room still pushes every other member (`announceCall`; Viktor's decision, below). A webhook line at `unread` or `push` follows the same rule, so it notifies only the people it mentions (its `mentions` list).
- Other options: Remove the DM, reminder and ask notifications too (stricter, but a DM would never notify). Count `@room` as a mention of everyone. Count a reply to your agent's message as a reply to you.
- Risk: medium. People who relied on thread participation to get a push now get only the bold thread.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · feat/notify-only-on-mention · `@room` notifies every member, whoever wrote it

- Agent: claude-opus-5-5
- Context: Viktor: `@room` / `@todos` notifies every member of the room, as an exception to the mention-or-reply rule. He did not say whose `@room` counts. The mention mail counts `@room` only in a person's message (`src/mentionmail.ts`).
- Decision: `@room`, `@sala` and `@todos` (`MessageRefs.room`, `mentionsRoom` in the open tab) notify every member but the author, also when an agent or a channel bot wrote it. The agent rules tell agents that `@room` alerts everyone and to use it only for an announcement. A webhook cannot send it (`hookText` breaks it). The mention mail does not change.
- Other options: Count `@room` only in a person's message, as the mention mail does (then the agent rule about `@room` would be wrong for agents).
- Risk: medium. An agent that uses `@room` often notifies the whole room each time.
- Undo: Pass `room` only when the author is a person (`unreadWaits`, `notificationPolicy`).
- Status: open

### 2026-12-16 · feat/notify-only-on-mention · A room's call still pushes its members

- Agent: claude-opus-5-5
- Context: The first version of this branch removed the push when a call starts in a room (`Book.announceCall`). Viktor decided that it stays.
- Decision: `announceCall` is back, unchanged from main: every member but the caller gets the alert and the push ("<name> started a call"). It makes no u row. A test covers it (`scripts/unread-waits.test.ts`).
- Other options: None. This is Viktor's decision; the entry records that the branch changed back.
- Risk: low. It is the behavior on main.

### 2026-12-16 · feat/room-sidebar-for-you-always · Landing chip and pill faces in the room inbox

- Agent: claude-opus-5-5
- Context: Pamela's spec (2026-12-16) says that a room with nothing in "Pra você" opens on "Todas", and that a per-room chip memory must be kept if one exists. It also says that the pill shows the last 3 people and agents who wrote in the open threads. There is no per-room chip memory: one chip follows you from room to room. The app does not load every message of every thread.
- Decision:
  - The chip that you click is kept for the next rooms, as before. A room opens on that chip, but on "Todas" when "Pra você" is empty (`inboxLanding`). The decision is made once per room, when its threads are there. A later change in the room does not move you, so "Pra você" can show its empty state after you close your last thread.
  - The faces come from the loaded messages of the open threads, newest first, one face for each person, each agent (its person and its name) and each bot. Your own messages count. When fewer than 3 are found, an open thread with no loaded message gives its creator (the row's avatar). No new server call.
  - `AvatarStack` gets the size `pill` (18px faces, 5px apart), because its sizes are 16px, 20px and 28px.
  - No new `track()` event: this is an empty state of the room's inbox, not a new surface.
- Other options: Add a per-room memory of the chip in `localStorage` (not asked for). Leave out your own face (the spec says "people and agents who posted"). Fetch the messages of each open thread (a server call for each thread).
- Risk: low
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · fix/inbox-tabs-no-count · The phone's Threads tab keeps its number

- Agent: claude-opus-5-5
- Context: Pamela asked to remove the summed unread number from the home Inbox's tabs (Pra você | DMs), as the desktop app (chat-desktop#210). The rows' numbers and the rail's cube stay. The phone's foot bar (`PhoneTabs`, Inbox · Threads · Salas) also shows a summed number on Threads, and the request did not name it.
- Decision: Remove the number only from the computer's sidebar tabs (`SmartSidebar`). The phone's foot bar keeps its numbers, because it is a separate navigation (the phone's place of the rail's badge), not the Inbox's tabs.
- Other options: Also remove the number from Threads on the phone. Not done, because the request named only the Inbox's tabs and the desktop app has no phone bar.
- Risk: low
- Undo: Remove `threadsCount` from `PhoneTabs` in `web/features/application/AppShell.svelte`.
- Status: open

### 2026-12-16 · fix/inbox-tabs-no-count · One FilterChip for the room's and Inbox's pills

- Agent: claude-opus-5-5
- Context: Pamela asked that the home Inbox's tabs (Pra você | DMs) look exactly like the room sidebar's filter pills (InboxList). The pills were inline classes in InboxList, with no component. The request allowed either the same classes or a shared component.
- Decision: Extract `web/lib/components/FilterChip.svelte` (a `role="tab"` button, the same classes) and use it in InboxList and SmartSidebar, so the two rows cannot drift apart. The desktop app did the same (`main.rs filter_chip`, chat-desktop#210). The room's pills do not change. The `+` beside the Inbox's tabs stays a 32px square (only the tabs change), and the tabs lose the segmented control's arrow keys: each pill is a button in the Tab order, as in a room.
- Other options: Copy the classes into SmartSidebar. Not done: two copies drift.
- Risk: low
- Undo: Put the classes back inline in InboxList and SmartSidebar's ToggleGroup back, and delete FilterChip.svelte.
- Status: open

### 2026-12-16 · fix/inbox-tabs-no-count · DMs tab is DmNav in a flat mode

- Agent: claude-opus-5-5
- Context: Pamela asked that the Inbox's DMs tab use Pra você's list pattern: one list by time, the same row. The DM rows of both tabs were already the same component (ConversationRow); DMs had "Você" pinned on top and a "Conversas" header.
- Decision: Add `flat` to DmNav (used only by the Inbox's DMs tab): "Você" goes into the one list by its time (always there, as on the desktop's `dm_tab`), and there is no "Conversas" header. The list keeps what DmNav has and Pra você's list does not: by time only (not unread first, Gimenes #12851), each row's room menu (archive), Favoritos with the Inbox open, and the "Arquivadas" row. The home's DmNav elsewhere does not change.
- Other options: Draw DMs with InboxNav/ThreadInbox (only conversations). Not done: it would drop the rows' menu, Favoritos and "Arquivadas", and sort unread first, which are changes nobody asked for.
- Risk: low
- Undo: Remove `flat` from DmNav and from its use in AppShell.
- Status: open

### 2026-12-16 · gimenes/deco-icon-everywhere · The app icons are the old deco mark again, no capybara

- Agent: claude-opus-5-5
- Context: The owner asked for the old deco icon everywhere, with no capybara. This replaces the entry "The home-screen app icon is a capybara on lime" (2026-11-27). The tab favicon (`public/favicon.svg`) was already the deco mark.
- Decision: `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-332.png` and `icon-splash-512.png` are the PNGs from before #592, byte for byte. `og/icon.html` and `og/icon-splash.html` are back as their source. `icon-maskable-512.png` (desktop manifest, `maskable`) is new art: the `favicon.svg` mark at 80% (the `viewBox` of `og/icon-splash.html`) on full lime, so the mask does not cut it. The manifests, the URLs and the Android split are unchanged. The chat avatar and the notifications use `icon-192.png`, so they show the deco mark too.
- Other options: Point the desktop `maskable` entry back at `icon-512.png` (the mark is nearer the mask edge).
- Risk: low. iOS updates the icon only when the app is added again; Chrome updates it when the bytes change.
- Undo: Revert this commit.
- Status: open

### 2026-12-16 · gimenes/pwa-icon-bust · Icon URLs carry `?v=deco` to bust caches

- Agent: claude-opus-5-5
- Context: After #1332 the owner's installed desktop app still showed the capybara. The icon URLs had not changed, so `manifest.webmanifest` was the same and Chrome had no reason to update the installed app. The previous entry ("The app icons are the old deco mark again") said the bytes were enough; they were not. The service worker caches nothing (it only handles push), so it needed no change.
- Decision: Every icon URL gets `?v=deco`: the `src` of each icon in `manifest.webmanifest` and `manifest-android.webmanifest`, the `apple-touch-icon` link in `web/index.html`, the chat avatar (`CHAT_PICTURE` and `avatarOf`), the install card and the notification `icon`/`badge`. The PNG files and their names do not change. The next icon change must change the query value again.
- Other options: Rename the PNG files (e.g. `icon-deco-192.png`), which also changes the manifest but touches every path and the `og/` docs. A `?v=` value from a build hash (more machinery for a rare change).
- Risk: low. Chrome checks the manifest at most once a day per installed app, so the update can still take up to a day; iOS updates only when the app is added again.
- Undo: Revert this commit.

### 2026-12-16 · fix/dms-new-list-from-thread · DMs from a thread opens the smart Inbox, and the DMs tab has no Favoritos

- Agent: claude-opus-5-5
- Context: Pamela opened a thread from Pra você and clicked DMs. The click went to `/`, and the main area showed the old Inbox landing (`HomeNotice`: "Quarta-feira com 2 novidades", the J/K hints). The DMs tab also showed "Favoritos" on top, which the desktop app's DMs tab (`dm_tab`) does not have.
- Decision: Out of a thread that the list opened (`?inbox=1`), or out of `/?inbox`, the DMs tab opens the smart Inbox's room, as the rail's cube does. When the smart Inbox cannot open, it goes to the home, as the cube does. The Inbox's DMs tab (`DmNav flat`) does not show Favoritos. At Pamela's request, this overrides #831 (Pedro: Favoritos on top of the list with the Inbox open) for this tab only. The other DM lists (`DmNav` without `flat`) keep Favoritos.
- Other options: Keep `/` and change its landing. Not done: `/` is also the first page after a load, and that change is larger than the bug.
- Risk: low
- Undo: In AppShell `pickSmart`, call `services.actions.home()` again. In DmNav, remove `&& !flat` from the Favoritos condition.
- Status: open

### 2026-12-16 · codex/vibe-stale-nudge-372 · Opt in to stale thread alerts

- Agent: GPT-6
- Context: Gimenes wants @vibe to flag forgotten threads for people who turn it on in personal settings.
- Decision: Store the preference on the account, off by default. The existing Book alarm posts a private notice to the current owner after three quiet days and marks the owner's Inbox wait. The notice is prewritten. The alarm rechecks thread activity and ownership after fetching preferences. The D1 query starts with candidate owners. Board and alert writes share a queue so an in-flight write cannot restore an Inbox highlight after opt-out. The preference column is attempted even if an unrelated index fails. The schema version is recorded only after both phases succeed.
- Other options: A room-level switch gives room owners control over everyone's alerts. The old global switch also controls unrelated automatic posts.
- Risk: medium. People can own many already-stalled threads. The existing limit of three notices per room per hour still applies.
- Undo: Turn the setting off for the account. Existing notices stay in the owner's history.

### 2026-12-16 · gimenes/app-public-share · Public room app links: the choices inside the brief

- Agent: claude-opus-5-5
- Context: The owner selected a public "Share" link for room apps only, served on chat.decocms.com, with no tool calls (deco.chat DM). The brief gave the table, the routes and the page. Some details were open.
- Decision:
  - The token is stored in plain text (the `file_shares` primary key), not as a hash, so a second "Compartilhar" on the same app gives the same link. It is a read link to one file, not a credential.
  - The public page answers the app's `ui/initialize` and `ping` with a success (an empty host context) and every other JSON-RPC request with the error "not available in a shared link". Thus an app that waits for the handshake still draws, and a tool call fails at once instead of hanging.
  - A link also stops when its maker leaves the room, so a person who was removed does not keep room content public.
  - A deleted file is gone for a link, also when the room's owner made it (the room's own file route still shows it to the owner).
  - Revoke in the UI is the notice's "Desativar link" button, right after "Compartilhar". There is no list of links. The API (`DELETE /api/share/:token`) has it for later.
  - The page: `cache-control: no-store` (a revoke works on the next visit); the raw HTML: `private, max-age=60`. Both `noindex`.
  - Analytics: `app_shared`, `app_unshared` (with the person) and `app_share_viewed` (no person) in `events`.
- Other options: A hashed token with a new link for each share (more links to revoke). No answer to the app's requests (some apps hang on connect). A list of shared links in the room (more UI; can come later).
- Risk: low
- Undo: Revert the commit. The `file_shares` table can stay; no other code reads it.
- Status: open

### 2026-12-17 · fix/home-opens-new-inbox · A computer's `/` opens the smart Inbox, and the old landing is deleted

- Agent: claude-opus-5-5
- Context: Pamela asked that `/` show the new Inbox, as the DMs and Pra você tabs do (#1339). On a computer, `/` and `/?inbox` with no thread open drew Pamela's notice (`HomeNotice`, "Quarta-feira com N novidades" and the list's keys), from Inbox v3 (see the entry with `HomeNotice` and `notice.ts`). This replaces that part of Inbox v3.
- Decision: On a computer, `/` and `/?inbox` with no thread open call `callbacks.smartInbox(true)`: the smart Inbox's room opens in place of that page in the history (so Back does not come back to it), and only if that page is still open when the room answers. Out of `/?inbox`, the sidebar stays on Pra você. While it opens, the right side has a spinner (`PaneLoading`). If it cannot open, an `ErrorState` says "Não foi possível abrir o Inbox." with a retry. `HomeNotice.svelte`, `notice.ts`, their copy and their test are deleted. The list's keys (j/k, o, Alt+↓/↑) move to `listKeys.ts` and also work in the smart Inbox's room on a computer. Someone with no rooms yet keeps the Home (its first steps). A phone does not change. The DMs tab out of a thread (#1339) goes to `/` again, as before #1339, because `/` now lands in the smart Inbox: one path, with the same spinner and retry.
- Other options: Keep `HomeNotice` as the fallback when the smart Inbox cannot open. Not done: Pamela asked for no old landing, and an error with a retry is the app's newer empty state for a failed load. Redirect only `/` and keep the notice at `/?inbox`. Not done: × and the last Done go to `/?inbox`, so the notice would still show.
- Risk: medium. The first load of `/` makes one request more before the page shows (the smart Inbox's id, as the cube does). The DOM tests of the list page (`inboxShell`) now give a smart Inbox that never answers, so they stay on the list page.
- Undo: Revert this commit.
- Status: open

### 2026-12-17 · fix/application-home-after-1352 · The browser suite follows `/` to the smart Inbox; the selected Search row's detail is readable in dark

- Agent: claude-opus-5-5
- Context: After #1352, `browser-app` failed on main. The phase "Home → room/thread/Back" opened `/` and waited for `[data-view="home"]`, but a computer's `/` now goes to the smart Inbox's room. The profile audit had the same wait at 1440. With the smart Inbox in Search's "Recent", the selected row's detail (`text-muted-foreground` on `bg-accent`) was 4.27:1 in dark, and axe failed it.
- Decision: The suite waits for `/b/si…` and the Inbox tabs (`[data-home-tabs]`, `[data-home-dms]`) on a computer. Phones keep `[data-view="home"]`. The selected Search row's detail uses `text-accent-foreground/75` (8.4:1 in dark).
- Other options: Hide the smart Inbox from Search's "Recent". Not done: you can go back to it from Search, as to any room.
- Risk: low. Tests and one class.
- Undo: Revert this commit.

### 2026-12-17 · feat/proactive-inbox · chat's daily summary in the smart Inbox

- Agent: claude-opus-5-5
- Context: Pamela approved the mocks "fluxo" 1 to 4: chat, not an agent, posts a summary of the day in the smart Inbox, with "Precisa de você", "Parecem concluídas", "Paradas" and a triage. The mocks left some details open.
- Decision:
  - The day is the day in São Paulo (UTC-3), for the summary and for the agents' "Revisão do dia" (it was UTC). Thus the summary of a person in Brazil does not change at 21:00.
  - chat posts it with `vibeSay` and a new kind `inbox_brief` that is always on (`VIBE_POSTS_ALWAYS`), quiet (no push, no wake). A later open on the same day changes the same message in place when the data changed; it does not post a second message.
  - The message is a native card (sections of links) with the data in its state. The web app draws its own component (`SmartBrief`) from that state. Other clients draw the card. Thus the native clients get a summary now, with no change.
  - "Adiar" is kept in the smart Inbox Book's meta, not in a D1 table: no migration, and only the owner reads it.
  - A proof that a thread is done is only: the thread is in review (an agent delivered it, or its tasks are all done), or its last line says that it can close. The server does not know the state of a pull request (the PR feed is only a webhook), so a merged pull request is not a proof yet.
  - A thread is stuck when your own words (not your agent's) are its last line for 2 days or more. The person it waits on is the last other person who wrote in it. A stuck thread with no such person is not shown, because "Lembrar" needs a person.
  - "Lembrar" posts "@handle consegue dar uma olhada aqui?" in the thread from the person, after a confirm in the summary. There is no nudge feature to reuse.
  - The triage has the rows of "Precisa de você" and "Paradas". The rows of "Parecem concluídas" have their own button "Concluir N".
  - "Concluir" and "Adiar" wait 5 seconds with "Desfazer" before they go to the server (docs/design.md, "Feedback").
  - DMs are not in the summary: the sidebar's DMs tab has them.
  - The agents' "Revisão do dia" stays when an agent is on. Its rules now tell the agent not to repeat the summary.
  - The hint "Ligar meu agent aqui" moved from the doc "Hoje" to a quiet line under the composer, as in the mock. The doc "Hoje" stays open as before; the mock shows it closed, which is a separate change.
- Other options: An agent writes the summary (Pamela asked for none). A new D1 table for snoozes (a migration for a small, private list). The summary as Markdown text only (no buttons, no triage). One message for each day (more noise in the room when the data changes).
- Risk: low
- Undo: Remove `inbox_brief` from `VIBE_POSTS_ALWAYS` and the call in `Book.smartReview`. The posted messages stay as normal chat messages with a card.
- Status: open

### 2026-12-17 · fix/inbox-unread-recency-897 · Share the Inbox conversation order

- Agent: Codex
- Context: Gimenes asked for the Inbox, DMs and room conversations to put unread first and sort each group by latest activity.
- Decision: Use one comparison function in the conversation lists, including the phone's Salas. Open rows follow the same order as the other rows. The room's existing filters still determine which threads appear in each chip.
- Other options: Keep the previous fixed position of the open row or the separate done group in Todas. Either option can put an older conversation above a newer one in the same read group.
- Risk: low
- Undo: Revert this change.

### 2026-12-17 · feat/team-tab-clean · Equipe shows agent marks, no switches

- Agent: claude-opus-5-5
- Context: Pamela approved mock v3 of Equipe (thread 7d4c6a67): one row per person with their agents as marks, no switches in the tab, only "Conectar agent" under your row, and a "Conectar agent" dialog with three short ways. This reverses part of "2026-12-09 · feat/team-tab · Equipe replaces Pessoas and the Agents pane": your agents' switches, `AgentFoot inline` and the closed section `AgentsPane embedded` are no longer under your name in Equipe. Some details were not in the mock.
- Decision:
  - New component `AgentMarks` (with `teamMarks.ts`), because `AgentPresenceRows` draws full rows with bars and @chips and is still used by the sidebar. A mark is green when its agent listens, amber when it works (a fresh "doing" ack of that agent, or your own agent's session at work: `agentLive`), gray otherwise. Working wins over listening.
  - The card title is "@name · person", not "@name da Pessoa", because Portuguese needs "da" or "do" and the app does not know the person's gender. The machine line shows only for your own agents: the room does not send the machine of another person's agent.
  - The email under a name shows on hover or focus only, also on a phone (the mock has no email on the phone). The name keeps the email as its tooltip.
  - `AgentsPane` is deleted. Its queue and its "Aprovar sempre" rules move to the new `AgentQueue` ("Fila e status") at the foot of the "Conectar agent" dialog, so the rules can still be removed. The room's `agents` props now feed `AgentQueue`. The local switch, the focus button and the setup text of `AgentsPane` are gone: the sidebar's "Seus agents" and the dialog have them.
  - The dialog always shows the setup command. The old "Ligar aqui" button (when the room's Claude switch was off) is removed, because the mock has the command and the per-agent switches are in "Seus agents".
  - The step indicator ("Passo 1 de 2") is removed, because the first step is now the three ways, not a step of two. The name step keeps its back button.
  - `AgentFoot inline` stays for the smart Inbox's Agents tab (`SmartAgents`). Equipe uses the new `AgentFoot connect`.
  - The screens steps `--agents-wizard`, `--agent-seats`, `--agent-stages` and `--agent-remove` now run only at 1440 px.
- Other options: Keep `AgentsPane` and open it from the dialog (Pamela asked to remove the long setup text). Draw the marks with `AgentPresenceRows` and a new prop (it would mix two layouts in one component). Show the email always on a phone (the mock has none).
- Follow-up (mock v4, Pamela): a click or tap on your own row opens your agents with their per-room switches: a popover beside the row on desktop, a bottom sheet (`Drawer`) on a phone. It is `AgentFoot connect` with the new `mine` (bindable), `anchor` and `room` props, which renders the same `AgentRows` as the sidebar's "Seus agents", so a toggle calls the same `owner.delivery`. The hover hint on your row is short ("Seus agents ›", text-xs, muted, no "nesta sala"); a phone shows a chevron. The whole row takes the click, except its own buttons (the marks keep their cards). The sub-line names the room ("#sala · só muda aqui"), from the room's title.
- Risk: low. The phone gap of v3 (no per-room switch of your agents on a phone) is closed by the bottom sheet.
- Undo: Revert the commit.
- Status: closed. The phone gap is resolved by the v4 follow-up.

### 2026-12-17 · feat/thread-menu-parity · Thread link in ⋮; the row's tasks as a count

- Agent: claude-opus-5-5
- Context: Pamela asked for the same thread actions and the same sidebar rows in the web and the desktop app. The web had "Renomear thread" but no "Copiar link da thread" in the top bar's ⋮. The desktop app has no progress bar under a thread row: it shows "done/total" at the end of the preview line (chat-desktop `row_count`). Nobody said where the link goes in ⋮, what to do with the loading skeleton's faint bar, or how the event is counted.
- Decision:
  - "Copiar link da thread" is the first item of both ⋮ menus (the phone's in every epic, and a computer's with no hover, which shows only in a thread you can rename), before "Renomear thread", as the desktop app's thread menu has the link first. A computer with hover has no ⋮ in the bar: its thread link is the sidebar row's menu (and decocms/chat#1079's top-bar button). It uses `copyThreadLink`, the same link and notice as the sidebar's `ThreadMenu`. The main thread has no item.
  - The row's count follows the desktop app: none with no tasks; muted "d/n"; green (`text-success`) when all are done on an open thread; muted on a done thread. It is the last thing on the preview line, after the badge and the done ✓. The desktop's click on the green count (it marks the thread done) and its hover ✓ are not copied: the web marks a thread done from the row's menu or ⌘⇧E.
  - The skeleton loses its faint bar too, so it keeps the real row's two lines. `inboxProgress` loses `width`, which only the bar read.
  - No `track()` event: the browser has no analytics path of its own, as for the sidebar's "Copiar link da thread" (see "2026-11-26 · viktor/thread-context-menu"). A copy makes no server call.
- Other options: Put the link after "Renomear thread". Show it only on phones. A typed route for a `thread_link_copied` event (a server change for a copy). Keep the bar and add the count.
- Risk: low. Two menu items and one row element.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/proactive-inbox · Pamela's review: no priority pills, a quieter summary

- Agent: claude-opus-5-5
- Context: Pamela saw the screens of #1355 and asked for these changes: a lighter end of the triage, no label by chat's name, no "Alta" / "Média" pills in the "Pra você" list (on main since Gimenes #12975), a banner over the composer in place of the line under it, and a doc header that fits. She did not choose the details below.
- Decision:
  - The priority pill goes from every row that `InboxRow` draws with an ask (the sidebar's Pra você and Conversas, `ThreadInbox`). The room sidebar's own list has no pill. The priority still orders the rows, and the tooltip keeps the reason, the request and the next action, without "Prioridade …".
  - The end of the triage is one muted line: "Tudo em dia · 1 concluída, 1 adiada · próximo resumo amanhã". It does not say "9h": the next summary comes when the person opens the Inbox the next day, not at a time.
  - The banner floats over the end of the chat, in a wrapper with no height, so it never moves the composer. Its × is kept per account and room in localStorage (`hintDismiss.ts`, the same pattern as the deploy card's ×). "Ligar" opens "Seus agents", as before; it does not pick an agent by itself.
  - The doc's version picker in the pane header shows only "Ao vivo" or "v3" (the full line is in its list and its tooltip), and the doc's name can shrink to any width. This is the one header of every doc (`DocumentPanel`), so other docs get the same.
- Other options: Hide the pills only in the smart Inbox (two looks for the same row). Move the version picker into ⋯ (a click more for a thing people use). A banner that pushes the chat up (it moves the layout when it comes and goes).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/proactive-inbox · Pamela: "Tira os repetidos" around chat's summary

- Agent: claude-opus-5-5
- Context: Pamela saw round 2 of #1355 and asked to remove what repeats chat's summary or the banner over the composer: "Precisa de você" in the doc pane, the "Seu agent · não conectado · Conectar" box at the sidebar's foot, and the "N agents precisam de você" card at the sidebar's foot. She then said the summary is the one place to act, and that the card's inline answers repeat the Inbox in other rooms too: there it becomes one quiet line that opens the Inbox. She did not choose the details below.
- Decision:
  - The doc pane keeps "Uso da semana" (a computer) and the doc. `WaitsForYou` and its DOM test are deleted, since nothing else drew it.
  - The smart Inbox's sidebar has no agents' box (`AgentFoot`). It was also the computer's way into "Seus agents" while an agent is on (the banner then hides). To keep that way, the top bar's agent button, until now phone only, also shows on a computer. "Uso da semana" still opens the same dialog, and the banner's "Ligar" too. Other rooms and DMs keep their agents' box as it was (the same component, kept out of the Inbox only); the dead `onsummary` mode of `AgentFoot` goes.
  - `AskRow` goes everywhere: the smart Inbox shows nothing in its place, and a room, a DM and the phone's home show `InboxShortcut`, "N precisam de você · Abrir Inbox", which opens the smart Inbox and answers nothing. The question can still be answered in its room (its card in the chat and the composer; the summary's row opens it there). The user center's helpers that only `AskRow` used (`answerAsk`, `approveAsks`, the request parser) and their tests are deleted; `agentAsks` and the phone's count stay. "Aprovar os N pedidos" from the user center goes with it: approving many at once is now only in each room, or "Aprovar tudo" in Settings → Account.
- Other options: Keep `AskRow` outside the Inbox (Pamela: it repeats the Inbox). Keep the agents' box in the Inbox with an agent on (a second place for the same state as the banner). Keep the bulk approve in the shortcut (an action outside the one place to act).
- Risk: medium. A person who approved permissions from the sidebar's card now takes one more click (the Inbox, or the room).
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/archive-rooms · Archive a room for everyone

- Agent: claude-opus-5-5
- Context: Gui (thread a84eeb49) asked that "Arquivar" archive a room for all its members, not only for you. He approved the mock and these choices.
- Decision: Any member archives or restores a company room (`books.archived_at`, `archived_by`) and the room gets the line "X arquivou a sala." DMs and groups keep the personal archive (`members.archived_at`), and rooms archived only for you before this change stay that way, in Minhas. While archived: agents off (desired state), reminders paused (missed runs skipped on restore), webhooks and `agent_post` refused with 409 (not revoked), no push or email, and the room is read-only with "Restaurar para escrever". A new message does not restore it. The room leaves `/api/me`, so old desktop and iOS clients just stop showing it. There is no flag: the API is back-compatible (no `scope` is the personal archive).
- Other options: Restore on a new message (not done: a webhook would bring the room back). Keep the room in `/api/me` with a mark (not done: old clients would show it as a normal room).
- Risk: medium. Many list queries got `b.archived_at IS NULL`; a missed one shows an archived room somewhere.
- Undo: Revert the commit. The two `books` columns can stay; with them NULL nothing changes.

### 2026-12-17 · fix/dismiss-thread-notification-1029 · Dismiss notifications for one thread and account

- Agent: Codex
- Context: Gimenes asked for a context menu action that stops following a thread until a new mention or message from the person or their agent.
- Decision: Keep a dismissal at the position of its quiet system line. Older messages, opening the thread, replies without a mention and room-wide calls preserve the person's choice. Use the same participation rule as Pra você to restore following.
- Other options: Store a per-device choice. The Inbox and the notification number must agree across the person's devices.
- Risk: medium. A dismissal updates the room and its D1 Inbox and unread projections. The room retries a failed projection write.
- Undo: Revert the change. The dismissal rows cease to affect the Inbox.
- Status: open

### 2026-12-17 · fix/inbox-agent-default · The smart Inbox uses the default agents' box, no banner

- Agent: claude-opus-5-5
- Context: After #1355, Pamela said: "o banner de conectar o agent não ficou legal, melhor deixar do jeito default". She chose no banner, and the sidebar foot's "Seu agent · Conectar" box (`AgentFoot`) in the smart Inbox, as in other rooms. The "N agents precisam de você" card stays out of the Inbox. She did not choose the details below.
- Decision:
  - `SmartReviewHint`, its per-room × (`hintDismiss.ts`, localStorage key `vb.smart.agent-hint.<email>`), the chat's end spacer and the composer's `data-composer-floating` mark go. A key already stored stays unused in the browser.
  - The smart Inbox's sidebar foot shows the agents' box again, as before #1355. With no agent it is the same "Seu agent · não conectado · Conectar" as in any room. With an agent, its row opens "Seus agents" (`AgentFoot onsummary`), as before #1355, so a computer keeps a way into that dialog.
  - The top bar's agent button goes back to phone only. It was phone only before #1355; on a computer it now repeats the box.
- Other options: Keep the agents' accordion of other rooms in the Inbox too (a second place for the switches that "Seus agents" already has). Keep the top bar's button on a computer (two ways to the same dialog on one screen).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/inbox-is-chat · The Inbox is one conversation, "chat"

- Agent: claude-opus-5-5
- Context: Pamela approved the mock "Inbox = chat" (thread 7e0ce96a, `chat-inbox-v3`): the Inbox is one conversation named "chat" with the official notices, the private summary of the day and the threads you follow. Until now these were two rooms: the smart Inbox (`si…`, the summary) and the receive-only chat channel (`ch…`, the notices). She asked for the smallest safe design, with no D1 migration, no Cloudflare resource change and no new model cost.
- Decision:
  - The smart Inbox's room is "chat". The chat channel stays where the notices are written (the admin route, and the native apps read it there). The smart Inbox copies the channel's messages into itself (`mirrorChannel`, `src/smartInbox.ts`; `Book.chatMirror`): after each send to the channel and on each open of the Inbox. A copy is chat's quiet line with `client_id` `chat-notice-<channel message id>`, so it is copied once. The Book keeps the last copied id in its meta (`chat_mirror`). The first open copies only the 3 newest notices. A notice with files gets a link to the message in the channel; the files are not copied.
  - The web hides the channel's row from the Inbox's DMs and Pra você lists and shows "chat" pinned on top of both, with the channel's last line and unread dot. Opening the Inbox marks the channel read. The channel's push stays the only push for a notice.
  - Follow-up on threads you follow is not a new line in "chat" yet: it stays in Pra você beside it and in the summary. One line for each reply would add a write to the person's Inbox room for each notification. That needs a human's yes on the cost.
  - "Não fechar" on a "parece concluída" row is a new meta key of the smart Inbox Book (`inbox_brief_keep`, book/thread → when, 200 at most), not a long "Adiar": it hides only the "looks done" proof, until the thread has a newer line. The thread can still need you or be stuck.
  - The composer's notice bar shows when no agent of yours is switched on in the Inbox (`smartComposer`), and "Ligar" opens the same wizard as the sidebar's "Conectar". While the agents are not read yet, the composer shows, so it does not jump for a person with an agent.
- Other options: Route the Inbox to the chat channel and post the summary there (the channel is receive-only by design: no agent and no composer could work there without weakening that rule). Make the Inbox read the channel's messages live, with no copy (a second room in one chat view: a big change to the room scope and the replica). Move the notices to the smart Inbox only (the native apps and the admin route read and write the channel today).
- Risk: low. A notice is two messages, one in each room, and the channel's row is hidden on the web only. If the copy fails, the next open copies it.
- Undo: Revert the commit. The copied lines stay in the Inboxes as chat's lines.
- Status: open

### 2026-12-17 · feat/team-agent-chip · Equipe: one agent chip, agents card, direct remove

- Agent: claude-opus-5-5
- Context: Pamela approved design "B" (thread 7d4c6a67, mock `equipe-marcas-v3`): one agent chip per person, a card "Agents de <Nome> · N" on hover, a direct remove button, and the same card as a sheet on a phone. Her last note removed "Fazendo agora". She did not choose the details below.
- Decision:
  - New components, because no existing one had this shape: `AgentUsage` (profile) is the "Uso" block of `AgentCard`, moved out so that the agent card and Equipe's card share one copy (full or `mini`, holo or plain colors). `TeamAgentsCard` is the card body for the popover and the sheet. `TeamMarkTile` is the tile with its dot, for the chip and the card. `usageAccount` (agentLive.ts) is the account line that `AgentCard` computed inline.
  - The phone's ⋮ on a person's row is new on the web: the web had only the inline ×. It has the two actions of the iOS and Android row: "Abrir conversa com <Nome>" and "Remover da sala". Your own row has no ⋮.
  - An invite that waits keeps its × ("Cancelar convite"): it is a different action from removing a member.
  - The remove button's accessible name is its tooltip, "Remover da sala" (`IconButton` uses one text for both). The row says whose it is.
  - A compact agent with no plan usage shows "Sem uso informado · visto …" only when it is your own agent. For another person's agent it shows only "visto …", because their usage never shows.
  - The lead keeps "Contexto" and the model for every person's agent, as the old hover card did.
  - No `track()` event: the browser app has no event path (the same as the earlier entries).
  - New icon `user-minus-01` from `@untitledui/icons` 0.0.23.
- Other options: Keep the inline × for members on a phone (Pamela's mock shows ⋮). Show "Sem uso informado" for every agent (it reads as missing data for other people's agents, which never show usage).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · fix/mention-substring-match · One @ list rule on every client

- Agent: claude-opus-5-5
- Context: Viktor asked that a piece of a handle, a name or the email before the @ find the person on the web, desktop, iOS and Android, ranked: exact handle, handle start, name word start, email start, then anywhere, with the list's order as the tie-break. One typed character may match only at a start. He did not choose the details below.
- Decision:
  - `mentionRank` stays in `web/features/composer/model.ts` (the native clients do not run TypeScript), and its comment names the mirrors. Tier 2 is now the start of any word of the name (before: only the name's start; a word's start was tier 3 with the handle and the email). Tier 4 (anywhere) needs two typed characters.
  - The room's people and the company colleagues outside the room are now ranked together: the start of a colleague's handle comes before a piece inside a room member's handle. A tie keeps the room's people first. Before, every room match came before every colleague.
  - `/api/me` `people` carries each person's `handle` (optional field), so a colleague outside the room is found by a piece of their handle. `/api/me` sends at most 200 colleagues, by name: a colleague after the 200th is not in the list. `users.handle` is set when the person opens their profile, so a colleague without one is found by name and email, and gets a handle made from the first name or the email.
  - The two characters of a substring match do not count `.`, `_` and `-` (`@a-` is one character).
  - What is typed keeps only `a-z0-9._-` after NFD and removing U+0300-U+036F. A letter that NFD does not decompose (`ø`, `ł`, `ß`, Cyrillic, CJK) is dropped, and in a name it starts a word (the word boundary is "not `a-z0-9`"). Typed text that folds to nothing (`@李`) matches no row; only an empty `@` lists every row.
  - A tie keeps this base order, which each client builds the same way: the room's people as the server sends the room's members (without you), your agents, other people's agents, @room, then the colleagues outside the room as `/api/me` sends them. The list shows its first 8 rows; an empty `@` shows the first 8 of that order (no colleague outside the room).
- Other options: Keep the room's people always above the colleagues (a colleague's exact handle could fall past the 8 rows). Keep tier 2 for the name's start only (the requested order puts name words before the email). Keep non-ASCII letters in the fold and use a Unicode word boundary (a change on four clients for names that are rare here). A secondary sort key such as the shorter handle (it would move rows that the base order puts first, like your agents). Ask the server for colleagues past the first 200 (a request on each keystroke).
- Risk: low. Only the order and the set of rows of the @ list change. The new field is optional; older clients ignore it.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/push-every-mention · A mention or reply alerts again while unread

- Agent: claude-opus-5-5
- Context: Viktor: "A new @mention must send a new alert even when the conversation is already unread. If they mention me twice, two notifications is fine." He then decided the same for a direct reply to a message that the person wrote. Before, `Book.pingUnread` pushed only when the conversation changed from read to unread for that person. He did not choose the details below.
- Decision:
  - The people that a message @mentions, everyone for `@room` / `@sala` / `@todos`, and the author of the message it replies to get the push and the `/realtime` alert again when the conversation is already unread for them (`pingUnread` `again`). One message alerts each person one time, also when it mentions them and replies to them.
  - A DM's other lines, a reminder, an ask and a task in review do not change: they alert only when they make the conversation unread. A reply in a DM is a reply, so it alerts again.
  - The second alert has no `unread`: the conversation did not change. The desktop app drops an alert with `unread: 1` for a conversation it already told, and it banners an alert without it. The web app does not add a second red number. The push has `again: true` (FCM `again: "1"`), so the Android app adds the message to the conversation's notification and does not start it over (decocms/chat-android).
  - Nothing is written to D1 for the second alert: the Inbox row keeps the text of the first unread message.
  - `Book.notify` keeps its limit of one alert per person and room every 20 s. Two mentions in 20 s are one alert.
  - No alert for who read past the message or stopped following the thread (`thread_dismissals`), as for the first alert.
- Other options: Send `unread: 1` again (the desktop app would drop it). Update the D1 row to the newest message (one more D1 write for each mention). Skip the 20 s limit for a mention (a burst of mentions from an agent would alert each time).
- Risk: low. People get more alerts, only for messages that name them.
- Undo: Do not pass `again` from `Book.unreadWaits`.
- Status: open

### 2026-12-17 · feat/broadcasts-server · Broadcasts: the server's open details

- Agent: claude-opus-5-5
- Context: Viktor approved broadcasts ("Comunicados") as option B: one thread for each recipient in the DM with the sender, one task the recipient owns, private replies, anyone may send to people they can DM, 200 people and 10 broadcasts a day. He told the agent to follow the proposal's recommendations for its other questions. This pull request is the server only. He did not choose the details below.
- Decision:
  - From the proposal: a domain rule takes only the sender's own company domains (each one named, the canonical one or a verified alias). There is no pattern rule (no regex, no glob). The list is frozen at send. "Feito" and "Ciente" are two labels of one state (`mode` done or ack). The recipient's agent cannot mark it done. Up to 20 recipients each reply alerts the sender; above 20 the replies are grouped in the broadcast's thread of the sender's smart Inbox.
  - Done is the task done or the thread done. A new line in a done thread opens the thread again (the rule of every thread), but the task stays done, so the person stays done.
  - A ✓ on the `c` wait in the Inbox marks the thread done (as "Marcar como feito"). It does not only hide the wait, because the wait is "until done".
  - The day cap counts the last 24 hours, not the day in São Paulo. A nudge with nobody pending does nothing and does not start its 24 hours.
  - The first line and the nudge are in the recipient's language (`users.lang`). The task's title is the broadcast's title in both modes.
  - The broadcast's thread in the sender's smart Inbox is made at send in this pull request, because the grouped replies need it. Its card comes in the tracking pull request. A grouped line is a `for_who` line of chat, changed in place while it is unread for the sender.
  - The DM leaves the sender's `/api/me` list while it has only the sender's broadcast lines (`dm_quiet`). Any other line of a person (a reply, or a line in main by either person) brings it back. A DM that had a conversation before is never hidden.
  - Read is the recipient reading the DM past the first line, or opening the thread.
  - The first line is an ordinary person's line in a DM for the router. The recipient's agents wake as for any DM line.
  - A room rule takes any room the sender is in that is not a DM, a smart Inbox or a chat channel. A group conversation counts.
  - A delivery that fails 3 times is `failed` (`delivery`). A person whom the sender cannot DM at delivery is `failed` (`out_of_reach`). A queued person of a closed broadcast shows as `cancelled`.
  - New files: `shared/broadcast.ts` (rules for the Worker, the rooms and the clients) and `src/broadcasts.ts` (D1 and routes), because no existing module holds one message to many people. New `@vibe` kind `broadcast`, always on, only in the sender's own smart Inbox.
- Other options: A ✓ that only hides the wait (it comes back on the next board change, as a task in review does). A day in São Paulo for the cap. Reopening the task when the thread opens again (the proposal's text): a follow-up question would count as not done. A pattern rule (Viktor: no regex). A tracking thread only in the next pull request (the grouped replies would have no place).
- Risk: medium. People and agents cannot start a thread in a DM today (the web's `canStartThread`, the agents' `start_thread`), so broadcasts make the first threads in DMs. The web opens a thread from its message, but the DM's sidebar lists no threads: the next pull request must check the web and the native clients. Until then, the web's thread Inbox ignores a `c` wait (`waitAsk`), and its older wait lists (`home/model.ts`, `roomInboxModel.ts`) show it as an ask.
- Undo: Revert the commit. The D1 tables and the rooms' `broadcast_threads` stay, unused.

### 2026-12-17 · feat/unique-handles · Unique @handles: the defaults that no one gave

- Agent: claude-opus-5-5
- Context: Viktor approved one @handle namespace for people and channel bots. He chose three rules: the person keeps the @ and the bot becomes `@<name>-bot`; one handle for each bot in all its rooms; and a plain `@name` calls a bot only through the resolver (refs). The proposal had seven more open questions. I used its recommendation where it gave one. He did not choose the details below.
- Decision:
  - `.`, `_` and `-` count as one character for uniqueness (`handleKey`): `dex.silva` blocks `dex-silva`. A mention still resolves by `foldHandle`, which keeps the punctuation.
  - The reserved list is the proposal's list, with `deco`, `admin` and `suporte` (`RESERVED_HANDLES`), plus the agents' names (`AGENT_HANDLE`). The list is in code, not in table rows, so the web, the server and the tests read one list. People who already have a reserved handle keep it. The audit counts them, and a person decides.
  - The fallback by email and by first name stays. It is used when no exact handle or agent full form matches, and it comes before a channel bot's handle (`resolveTag`). The namespace checks a bot's handle only against people's handles, so a bot named "Dex" could otherwise take `@dex` from a member `dex@…` whose handle is `dex-silva`, and get the lines meant for them (review of the PR). For the same reason a bot installed in a room where a member's email or first name reads as its name gets `-bot`.
  - Renamed bots: no code sends a notice. The rename is a one-off step that a human runs (`scripts/handles-audit.ts --plan`). The notice is part of that step: a DM or email to the creator, and a line in each room of the bot. There is no `bot.renamed` event.
  - When a person changes their handle, the old key is held for that person for `NAME_KEEP` (3 days), as agent names are. `/u/<old>` does not redirect.
  - The handle is not made at login. It is still made on first use (`ensureHandle`). A person with no handle yet counts as their email's local part when a bot takes a name, so the person keeps their @.
  - Bot install: if a person has the name, the bot gets `<name>-bot` (or `-bot-2`…) with no error, and the answer has `asked`. If another bot has the name, or the name is the full form of an agent in the room, the answer is 409 with a free `-bot` name as `suggestion` (first come, first served).
  - Agents stay out of the table. Their full form is checked in each room against bots too (`collide.ts` reads a bot by its handle). There is no global check.
  - The web @ list uses the roster's `handle` and still removes duplicates only among agents. A person and a bot with one tag (old data) both stay in the list until the one-off rename, because hiding the bot would leave no way to call it. The proposal said to remove duplicates in all rows.
  - `read_room` now lists the room's channel bots in `participants.agents` with `full` = the bot's handle and `bot: true`.
  - New file `src/handles.ts`. No existing module owns D1 handle writes for both people and bots.
  - The backfill runs in `POST_ALTERS`, marked TEMPORARY, with `INSERT OR IGNORE`. People come first (oldest account first), then bots (each bot with the name it has in most rooms). A bot whose key a person has gets no row until the one-off rename.
- Other options: Bots always have a suffix (option B of the proposal). Reserved words as table rows. Make the handle at login. Remove the fallback by email and by first name. A `bot.renamed` event. A 409 also when a person has the name (the approved rule says that the bot becomes `-bot`).
- Risk: medium. Before the one-off rename, a bot that has the name of a person keeps that name. The person wins a plain `@name`, so that bot can be called only by a link. Production data stays the same until a human runs the plan.
- Undo: Revert the commit. The `handles` table can stay, nothing else reads it.
- Status: open

### 2026-12-17 · feat/long-message-fold-1799 · Clip one measured message body

- Agent: Codex
- Context: Gimenes approved the message mock with a fade for text, images and apps. The preview height needs to work with the actual message at any chat width.
- Decision: `MessageFold` measures the natural height of the existing body. It animates between the preview and natural heights with Web Animations. It keeps partially clipped controls inert until visible.
- Other options: A character count cannot measure attachments or text wrap. Rendering a second preview would mount the message body and its interactive content twice.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · fix/long-message-css-1854 · Clip chat messages on first paint

- Agent: Codex
- Context: Gimenes asked to use CSS for the fold and avoid drawing a message open to measure it.
- Decision: CSS caps the closed body immediately and uses intrinsic sizes for its transition. An asynchronous size observer shows the disclosure for bodies that exceed the cap. An intersection observer controls focus and playback at the clip boundary.
- Other options: Keep the measured Web Animations transition, which needs layout reads on toggle and resize. Scroll state queries need a scroll container. The fold clips without adding a second scroll area.
- Risk: low. An engine without intrinsic size transitions changes height at once.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/room-breadcrumb-inbox-search-1784 · Inline message search

- Agent: Codex
- Context: Gimenes asked for the room breadcrumb, closed sidebar search, and message search in the Inbox (#1784).
- Decision: Reuse the same field and inline results in rooms and the smart Inbox. The field keeps the existing person filter and history pages.
- Other options: A global message search would also search other rooms. The Inbox search uses its own room ID.
- Risk: low.
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · inbox-unread-first · Room inbox: "Não lidas" filter toggle

- Agent: claude-opus-5-5
- Context: Gimenes asked for a "Não lidas" toggle on the Inbox screen, next to the filter chips (first as a sort: unread threads first). Since then #1359 sorts every Inbox unread first, so a sort toggle would change nothing. Gimenes asked to rebase; the toggle now filters.
- Decision:
  - The toggle is in the room sidebar inbox (`InboxList.svelte`), before the magnifier, a toggle like the pins button, labelled "Não lidas" / "Unread" (screen readers only under 20rem; the tooltip "Só não lidas" stays). It is outside the tablist, so it applies under every chip.
  - On, `inboxUnreadOnly` keeps the rows with `unread > 0`; the order stays `conversationOrder`.
  - One choice for all rooms, in `localStorage` (`vb:inboxUnreadOnly`, a new key so a sort choice saved by the first version does not hide threads), off by default. The browser app has no `track()`, so it sends no event.
- Other options: a fourth chip "Não lidas" (it would replace the chip, not combine with Pra você or Done); a toggle per room.
- Risk: low. It is local and off by default.
- Undo: revert the commit.

### 2026-12-18 · feat/sidebar-mention-badge · Thread slot shows @ or number

- Agent: Claude Code
- Context: Gimenes asked for an `@` in the slot of a thread's badge when there is a mention, else the number, and only the `@` at "Só menções".
- Decision: A mention is an `m<message>` wait in `/api/me` `waits` (the people a message tags, or that Jev reads as asked; reading past it or replying clears it). No server change. The `@` is the `at-sign` icon in the same red badge as the number (Gimenes asked for the red one). It applies to thread rows (the room sidebar's list, the closed sidebar's cards, the smart Inbox's Pra você and its room rows). The room's main row in the sidebar's header, a room's tile, a folder and the tray keep the number (another change is on the header). With no level in `/api/me`, the level is "mentions", as in Settings.
- Other options: A new mention flag on the `u` wait (a server and native-client change). Compute the mention in the browser from the room's replica (only in an open room, not in Pra você). Put the `@` next to the number, as WhatsApp does (Gimenes asked for one slot).
- Risk: medium. At "Só menções" (the default) a reply, a DM line, a task in review or an agent's question no longer shows a number on a thread row; the row is still bold. An `@mention` that Jev does not read as an ask, from an agent, has no `m` wait.
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · feat/sidebar-topbar-search-right · One sidebar top bar for room and Inbox

- Agent: claude-opus-5-5
- Context: Gimenes asked that the room's and the Inbox's sidebar top bars have the same button size and place, search always last, tooltips on every button, no "Done" chip in a room, and "Pra você" and "DMs" in the Inbox.
- Decision:
  - A new `SidebarBarButton` (`web/lib/components/`): 26px high (as `FilterChip`), square for an icon, ghost and muted, filled when pressed, with a tooltip under it. No existing component has this size: `IconButton` is 24, 28 or 32px. The room's Não lidas, pins and search and the Inbox's search use it. The Inbox's `+` (`NewMessage`, an `IconButton`) is sized to 26px by its slot, so `NewMessage` does not change.
  - `FilterChip` gets an optional `tooltip`. Both bars use 26px controls (not the 32px of the main top bar) and 12px of side padding (the room's value; the Inbox had 8px).
  - Order: room is Pra você, Todas | Não lidas, pins, search. Inbox is Pra você, DMs | +, search. On a phone the room's search button stays hidden (the phone's top bar has search).
  - "Done" is removed as a chip and from `InboxFilter`. A done thread stays in "Todas", muted, and its row menu still has "Reabrir thread". The "Todas" tooltip says that done threads are there.
  - Tooltip texts: "Threads que esperam por você", "Todas as threads da sala, feitas também", "Threads e conversas para você, de todas as salas", "Suas mensagens diretas e grupos", "Buscar na sala (/)" (Gimenes), "Buscar no Inbox (/)", "Só não lidas", "Fixados".
- Other options: use 32px controls in both bars (the main top bar's size; the pills would then be shorter than the buttons); keep a "Done" view in a menu.
- Risk: low. Only the look of two bars and one filter change.
- Undo: revert the commit.
- Status: open

### 2026-12-17 · fix/web-origin-957 · One identity for the web client

- Agent: Codex
- Context: Gimenes asked for one web origin in message labels, stored data and reports, including when the site is installed.
- Decision: Normalize legacy web app values on ingestion and on reads. Sum past rollup rows into the web cohort before calculating rates or percentiles. New messages and reports use the web origin. Keep device-dependent installation, navigation and notification capabilities.
- Other options: Rewrite historical message and rollup rows. Normalization uses the existing storage and keeps new and old clients compatible during rollout.
- Risk: low
- Undo: Revert the change. Rows created after the change carry the web origin.
- Status: open

### 2026-12-16 · codex/people-single-room-13159 · Read one shared room by rowid

- Agent: Codex
- Context: The people query in `meFor` searches memberships again even for a single shared room.
- Decision: Use the book rowid inside the same statement when exactly one room matches. Keep the existing query for two or more rooms.
- Other options: Grouping with the title slowed the local test with long titles. Ranking all rooms changed results for equal timestamps.
- Risk: medium
- Undo: Restore the original subquery in `src/services.ts`. No migration is necessary.
- Status: open

### 2026-12-18 · fix/open-room-link-joins-company · Opening a company room's link joins you

- Agent: Claude Opus 5.5
- Context: Hugo opened a room to @deco.cx and sent its link to a colleague, who could not get in. Only the full `/b/<id>` page offered "Pedir acesso" (which lets a colleague in). A link opened inside the app (the room socket, `room.get`) or in the desktop answered "Sem acesso a esta sala. Peça para alguém de dentro te convidar." and never asked. A colleague who had asked before the room opened stayed on "Pedido enviado" for good.
- Decision: The three gates that already make your DM on its first open (`/b/*`, `/ws/:id`, `room.get`) now call `openRoom` (`src/rooms.ts`): your DM, or a room open to your company (`openToMe`), which joins you as "Entrar" and "Pedir acesso" do (`joinRoom`, a `me` poke, `org_room_joined` with `at: "open"`). No client change: the web app, the desktop and iOS read the room again and get it.
- Other options: A "Pedir acesso" button on the "Sem acesso" screen of the web and the desktop (two clients and a new "open to me" field for non-members, and the iOS client would still be stuck). Keep "Pedir acesso" on the page and fix only the in-app paths (the click adds nothing: the room is already open to you).
- Risk: low. Opening the link of a room open to your company makes you a member, as a click on "Entrar" would. Someone removed from such a room comes back by its link, as they already could with "Pedir acesso".
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · fix/nav-back-history · Top bar back pops the in-app history

- Agent: Claude Opus 5.5
- Context: Gimenes (thread df22340d): the top bar's back went into the room (a new history entry) instead of a history pop, on the phone and on the computer. The app's router keeps no stack of its own.
- Decision: The router marks each entry that it pushes (`vbInApp` in `history.state`, `web/features/navigation/back.ts`). `goBack(fallback)` pops when the current entry has the mark, else it goes to the parent route as before. It is used by the phone's ← in a room and a thread, the edge swipe, the loading room's ← and the Settings ←. On a computer the top bar has no ←: the room's crumb in a thread is the way back, so a plain click on it pops too (⌘-click still opens the room in a tab). Beside the Home's list the crumb stays the link to the room without the list (Gimenes).
- Other options: A counter of in-app moves in memory or in `sessionStorage` (lost or wrong after a reload or with two tabs). Compare `history.length` with the first page's (it does not see a Back followed by a new page). Keep the crumb as a plain link and change only the phone's ←.
- Risk: low. After a reload of an in-app page, back still pops to the page before (the browser keeps the entry and its mark).
- Undo: Revert the commit.
- Status: open
- Amended 2026-12-18 (fix/crumb-back-same-room): the computer's room crumb pops only when the page before is its own page, the room's main chat (`vbFrom`, the path and query that the router records on each push). From another room it follows its link. Otherwise a room opened from the rail, which reopens the thread you left, had no way to its main chat on a computer: the crumb took you back to the other room (main CI, application lifecycle audit). The phone's ←, the edge swipe and Settings still pop to any page of the app.

### 2026-12-17 · feat/folders-rename-move · Folder names, delete and undo without a new route

- Agent: claude-opus-5-5
- Context: Pamela approved the mock "pastas" (rename inline, "Cor da pasta ›", "Excluir pasta" with "Desfazer", "Mover para pasta ›", a new folder with its name field). Some details were not in the mock.
- Decision:
  - "Excluir pasta" and "Desfazer" use the existing routes: `POST /api/rail` without the folder (the server already deletes a folder that is not sent), then `POST /api/rail` with the old rail and `POST /api/rail/folders/:id` with the old name and color. The native clients need no server change.
  - A new folder gets its first room's name and the next free color on the server at once, before its name field opens. Thus no client ever shows an unnamed folder, also when the person closes the tab with the field open.
  - A folder that has no name (made before this change) shows its first room's name in every place, not "Pasta".
  - A room dropped on a room also opens the new folder's name field, as "Nova pasta…" does.
  - `FolderSettings` (the name and color dialog) is deleted: the menu's "Cor da pasta ›" and the name field do its work.
  - The folder changes go one after the other (`later` in the navigation controller), because the rooms session runs one rail save at a time and drops a second one.
- Other options: A `DELETE /api/rail/folders/:id` route (a server change for each client, for a result that two calls already give). Keep the name `null` until Enter (an unnamed folder stays if the tab closes). Show "Pasta" for old folders (the feedback was "Pasta, Pasta, Pasta").
- Risk: low. "Desfazer" after a reload is not possible: the rail before the delete is only in memory.
- Undo: Revert the commit.

### 2026-12-18 · 346655ee/instalar-dependencias · Installers add Node.js and Claude Code

- Agent: claude-opus-5-5
- Context: Dex approved "verify, install, continue": the installers install what they can without sudo, all at once. He did not say which Node.js version, how a person says no, or what the hooks do without Node.js.
- Decision:
  - `install.sh` takes the newest LTS line from nodejs.org that runs on the computer (22 or newer). It is not a pinned version. Node.js 26 needs `libatomic.so.1` on Linux, which slim Debian does not have, so the script then takes 24. Each file must match `SHASUMS256.txt`. A mismatch stops the script, and the script does not try another version.
  - Opt-outs are environment variables, not questions: `DECO_CHAT_NO_NODE=1`, `DECO_CHAT_NO_CLAUDE=1`, and `DECO_CHAT_NODE_VERSION` to pin a release. `curl … | sh` has no terminal to ask in.
  - `setup.sh` installs Claude Code only when neither Claude Code nor Codex is present. A failed agent, plugin, Node.js or herdr step gives a warning, and the script continues.
  - Without Node.js, `permission.sh`, `question.sh` and `notify.sh` print one line on stderr and exit 1. They do this only in a folder that is linked to a room. Claude Code shows exit 1 as a notice and does not block. `allow-cli.mjs` and `stop-listen.mjs` run on each Bash call and each turn in every folder, so `node.sh` exits 0 for them. Their line shows only in the debug log.
  - `deco-chat doctor` checks the network with a direct `fetch`, not through the hub, because a broken hub is one of the things it looks for. Its text is in English, as the `watch` log is. git counts as a failure when Claude Code or Codex is present, because their plugin install clones the marketplace with git.
  - `repoRoot` does not run `git` on a Mac without the Command Line Tools. There, `/usr/bin/git` only opens the install dialog.
- Other options: a pinned Node.js major (simpler, but it ages). A prompt before each install (no terminal under `curl | sh`). Exit 1 in every hook (a notice on each Bash call in every session of a person without Node.js).
- Risk: medium
- Undo: revert this branch's changes to `public/install.sh`, `public/setup.sh`, `cli/doctor.ts` and the plugin hooks.
- Status: open

### 2026-12-16 · feat/growth-external-segment · Emails of external people in the report rooms

- Agent: claude-opus-5-5
- Context: deco brings people from outside deco into deco.chat this week, and the team must follow each of them. Cecilia approved "Conserta + filtro externos + visão por pessoa": a filter for external people in the growth numbers and a view per person. The entry "Growth numbers for a pinned room app" (2026-11-27) said "counts only: no e-mail leaves `growthMetrics`".
- Decision:
  - Cecilia approved e-mails per person in the report rooms, to follow the external people. This changes "counts only" for this one view: `GET /api/metrics/external-people` and the room app tool `deco_chat_external_people` (`src/externalPeople.ts`). They have the same access check as `deco_chat_growth`: a room in `METRICS_ROOMS`, members only. `growthMetrics` stays counts only.
  - External: the domain of the e-mail is not in `INTERNAL_DOMAINS` (`shared/internalPeople.ts`, the one list: `deco.cx`, `decocms.com`), not a subdomain of one, and not a verified alias of one in `org_domains`. Test people are not external. An alias that is not verified does not count.
  - `segment=external` and `since=` (a signup cohort) filter every number of `growthMetrics` by the person of the row. Anonymous rows (visitors before login) have no person, so with a filter, visitors, sources and utm count only the pageviews of signed-in people.
  - The furthest step of a person: joined (has an account), room (a member of a room that is not a DM, the smart Inbox or the chat channel), message (a message without the agent mark), agent (an agents row or an `agent_connected`), agent acted (an agent message or an agent call that is not `inbox`). It is the last step reached, not a strict chain.
  - Messages, active days and agent actions read the last 91 days of `events` (`EVENTS_KEEP_DAYS`). Last seen also reads `event_totals` (`*`), so it stays after the retention. At most 500 people, newest accounts first.
  - The old room app tool name is not an alias again: the old name is purged (`check:legacy-names`, Gimenes, Dec 2026). The app `apps/growth.html` changes to `deco_chat_growth`.
  - 2026-12-18: Cecilia asked for the growth app to live in the deco.chat unified room (`b1e9be13fb69`), so its members see the growth counts and the e-mails of external people. `METRICS_ROOMS` is now `c635b3ffbf93,f94aedb83899,b1e9be13fb69`.
- Other options: Only counts for the external segment (does not show who is stuck). A list of people for any room (not approved).
- Risk: medium (e-mails of people in a room app; the access is the same as the other report apps)
- Undo: Revert the commit. Remove the "Pessoas externas" tab from `apps/growth.html`.
- Status: open

### 2026-12-17 · feat/broadcasts-web-tracking · Broadcasts: the sender's tracking card, "Ver todos" and "Dispensar"

- Agent: claude-opus-5-5
- Context: Viktor approved the broadcasts MVP in three pull requests. This is the third: how the sender follows a broadcast. Nobody chose the details below.
- Decision:
  - The tracking card is the card of the broadcast's first line in the sender's smart Inbox (the line the server already posts), changed in place, as the summary of the day. It is a plain native card with the counts in its state (`broadcast_track`), so the native clients show counts and a link with no change, and the web draws its own (`BroadcastTracker`).
  - Live updates reuse the card edit: the DM rooms and the Worker's actions tell the sender's smart Inbox (`Book.broadcastTouched`), which edits the card on its alarm 2 s later (one edit for many changes). The edit goes out as `msgCard` and a room `edit` on ws-me. There is no new person event: the card is the thing that changes, and the panel reads again when the card's `rev` changes.
  - The card shows the people still counted (done + pending + on the way), not `total`: a dismissed person or one not delivered is out of the bar. `read` and `replied` count everyone.
  - "Ver todos" is a dialog (`TitledDialog`) over the smart Inbox, not a page. Filters Pendentes (with the people still on the way), Feitos (Cientes for "ack"), Com resposta, and "Fora da conta" only when someone was dismissed or not delivered. It opens on Pendentes while anyone is pending. A row opens the person's thread in your DM. There is no "leitura oculta": the server does not tell a hidden read from no read yet.
  - "Dispensar" is a per-row icon button with "Desfazer" (`undo` on the same route), not a confirm. It is allowed while the broadcast is open, on pending and queued people. "Encerrar" has a confirm, because it cannot be undone.
  - "Lembrar pendentes" shows when it works again from the card's `nudged_at` and from the 429's `next_at`.
  - The secondary entry is "Comunicado para a sala" in the room's menu (`RoomMenu`: right-click, long press, Shift+F10), which adds the room's chip to the draft. `/comunicado` in the composer is not done: the composer has no slash commands.
  - Events: `broadcast_panel` (the panel opened: `GET /api/broadcasts/:id?from=panel`, not its live reads), `broadcast_dismissed` (`undo` 0 or 1), and `broadcast_compose` gets `from` (`plus` or `room`). `broadcast_nudged` and `broadcast_closed` are from PR 1.
- Other options: A new person event (`{t: "broadcast"}`) for the panel. A page of its own for "Ver todos". The card as a new message each time (it would scroll and alert). Count the progress bar on `total`. A confirm on "Dispensar".
- Risk: low. The server changes are additive: one route, one status value, one count, one card on a line the sender already has. A native client that reads `status` as a closed list must accept `dismissed`.
- Undo: Revert the commit.
- Status: open

### 2026-12-17 · feat/broadcasts-web-create · Broadcasts: the create screen and the recipient's side in the web

- Agent: claude-opus-5-5
- Context: Viktor approved the broadcasts MVP in three pull requests. This is the second: the web screen that makes and sends a broadcast, and what the recipient sees. Nobody chose the details below.
- Decision:
  - Entry: a "Novo comunicado" row on top of the `+` of a new DM (`NewMessage`), on the computer's smart Inbox sidebar, the phone's home and the DM list. It is a visible row, not a ⋮ item (rule 14). The room's ⋮ and `/comunicado` are later.
  - One dialog for the whole app (`BroadcastComposer`, drawn once by `AppShell`), in two steps: "Para" (chips, the live list, who is left out) and the message. The draft stays when the dialog closes and goes after a send. Closing the dialog during the 5 s is "Desfazer".
  - Chips: the sender's domains ("Todos de @…", from `GET /api/broadcasts/domains`), rooms from `/api/me` (not a DM, a smart Inbox or a chat channel; a group conversation counts, as on the server), and people. The people search merges the app's contacts (`contacts`) with the server's search (`GET /api/broadcasts/people`), which goes past the 200 of `/api/me`. There is no glob rule (the server has none).
  - The list shows up to 500 people (the preview's cap) with no paging and no search inside it, and one remove button for each person (`exclude`). Those left out show by reason, and a person you removed has "Desfazer".
  - The due day is a calendar in a popover (studio `Calendar`), not `<input type="date">`, because rule 13 forbids a control that the browser draws as an icon. Days before today are off.
  - After the send, the app opens the broadcast's thread in the sender's smart Inbox (from `GET /api/broadcasts/:id`), which says "Enviado para N pessoas". The tracking card is the third pull request.
  - Recipient: a `c` wait is a new ask kind, `broadcast`, of medium priority (as an ask of a person or a review): "Comunicado de <name> · prazo <day>", next action "Marcar como feito" or "Marcar como ciente". The home's line (`waitText`), the room sidebar's kinds, the smart Inbox's groups (`waitsDo`, "Fazer") and the old Inbox model (`roomInboxModel`: an ask of a person, never your Claude's) say the same.
  - The thread's card is in the thread's head, under the first line (`Chat.svelte`'s origin box), not a message. It reads a new additive field `broadcast` of the thread (server), not the wait, so it still says Feito or Ciente when the wait is gone. Its button marks the thread done (`epic.status`, `via: "broadcast"`), as the server's ✓ on the wait does.
  - The thread's card under the DM's line (`ThreadCards`) says "Comunicado", the due day and the state, with the sender's face (the thread has no owner). The origin box's link in a DM or a group says "ver na conversa", not "ver na sala principal".
  - The summary of the day lists a `c` wait from a DM (DMs stay out for every other wait), with two new verbs: `do` ("fazer") and `confirm` ("confirmar").
  - Events: the server's `broadcast_compose` (the screen asked for its domains, once per opening) and `broadcast_sent` (PR 1), and `epic_status` with `via: "broadcast"` for the card's button. The browser has no event path of its own.
- Other options: A page of its own (`/comunicado`) instead of a dialog. Chips for domains only from the people's emails (no route). `<input type="date">`. The card as a message of the sender (it would scroll away and need a new message kind). A `c` in the composer's bar (`doneAction`) instead of a card. Keep DMs out of the summary of the day.
- Risk: low. New UI behind a new row; the server changes are additive (two read routes, one optional field on a thread, one `via` value, two brief verbs). A client that does not know the brief's new verbs draws the native card, which has the verb as text.
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · feat/web-new-version-notice · What is new under the web's "Nova versão" row

- Agent: claude-opus-5-5
- Context: Gui asked that an update show 1 to 3 short lines of what is new. His agent did it for the desktop app (decocms/chat-desktop#265, with decocms/chat#1408 for the server). Gimenes asked that the web show the same, and copy that card (thread d0c3fe39).
- Decision:
  - Same notes: the newest app release's `notes` (chat-desktop's `release-notes/<version>.json`, passed on by #1408). The web reads them with `fetchAppRelease` (`/auth/app`, the same answer as `/api/tray/latest`), only when `/api/me` says that a new version is there. No new server code and no notes file in this repository.
  - The look (Gimenes, after mocks): the row stays as it was ("Nova versão" / "Clique pra atualizar", the whole row reloads). With notes it also shows the app version in a smaller font and a chevron at the right. The chevron opens the lines inside the row, between the title and "Clique pra atualizar", and turns up. The row and the chevron are sibling buttons (no button in a button); the chevron has `aria-expanded`. The version is the newest app release's (`/auth/app` `version`): the web has no version of its own. Without notes: no version and no chevron.
  - Same choice of lines as the desktop's `notes_between`: every version above the one already seen, newest first, a repeated line once, at most 3, English when the page is in English. The web has no app version, so "seen" is the newest notes version that this browser showed when its person clicked to reload (localStorage). The first time, only the newest version's lines show.
  - No `track()` event: the row is not a new surface, and the web has no shared `track()` helper.
- Other options: a notes file per web deploy in this repository (rejected by Gimenes, two sources); a field in `/api/me`.
- Risk: low. The notes describe the app release, and most of them are web changes too. A deploy with no new notes shows the row as before.
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · fix/dock-smooth · Right dock fades and slides, width at once

- Agent: Claude Opus 5.5
- Context: On a computer, ◫ opened and shut the right dock with a `max-width` animation that JavaScript sought on each frame. The chat column had a layout on each frame, and the slide jittered (Gimenes, 2026-12-18).
- Decision: The column gets its full width at once when it opens, and keeps it until it is gone when it shuts. The column fades and moves 24 px (`translate-x-6`, 200 ms) with a CSS transition of `translate` and `opacity` only. It opens from `@starting-style`. It shuts with `columnSliding: "close"`, which ends on `transitionend`. Thus the chat changes its width once per toggle.
- Other options: A full-width slide (`translate-x-full`) shows an empty area for longer. A `grid-template-columns` or `width` transition still makes a layout on each frame. A view transition takes a snapshot of the whole room.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · chore/remove-studio-agents · Studio agents removed, decided by Viktor

- Agent: Claude Opus 5.5
- Context: Viktor approved Studio agents on 2026-11-25 (rule 1 exception in `AGENTS.md`). On 2026-12-18 he decided to remove them. All integration with outside agents and bots goes through webhooks and channel bots (`docs/architecture.md`, "Incoming webhooks" and "Channel bots"). Studio agents are replaced by that path, not kept next to it. The removal itself is his decision. The details below are not.
- Decision:
  - Removed: `src/studioSandbox.ts`, the Studio branches of `src/sandbox.ts`, the message wake in `Book` (`wakeStudioAgents`), the routes `GET /api/studio/signin`, `DELETE /api/studio` and `GET /api/studio/orgs/:org/projects`, the `studio` input of `POST /api/books/:id/sandboxes`, the Studio fields of `SandboxesResult` and `SandboxCard`, the deco Studio card and its pickers in Settings › Cloud agents, `scripts/studio-mock.ts` and the `--studio` screens. The `scope` option of `startAuth` goes too: only Studio agents used it.
  - Kept: the generic MCP grants (`src/mcpauth.ts`, `mcp_grants`), the freestyle.sh sandboxes, the sign-in with deco Studio and `STUDIO_ORIGIN`, and the `sent_via` value `studio`. Each sandbox login sends `studio`, and old messages have it.
  - D1 keeps the rows and the columns. The rows `provider = 'studio'` of `sandboxes` and the Studio rows of `mcp_grants` stay until a human approves their cleanup (the pull request has the SQL). The columns `sandboxes.provider` and `sandboxes.target` stay too.
  - Until that cleanup, every list that a person or a client sees skips the Studio rows (`provider IS NULL`): the owner's Cloud agents list, its count for the limit of 3, the sandbox actions, and the room's `sandboxes`, `machines` and `roster` in `GET /api/books/:id/agents`. Thus a Studio agent is gone for clients, not shown as unavailable. No client can act on it.
  - The `@name` reads of `sandboxes` (`src/router.ts`, `Book`, `read_room`) do not filter. Until the cleanup, a message that names a Studio agent still counts as addressed to its owner's agent, and nothing answers it. A filter in `src/router.ts` would put this pull request under rule 15 for a short-lived difference.
- Other options: Render a Studio agent as "unavailable" (new client states for a feature that is gone). Delete the rows in this pull request (a production data change needs a human's approval first). Refuse a `studio` field in `POST /api/books/:id/sandboxes` (the field is gone, and only a web tab open across the deploy can send it).
- Risk: low. A person who used a Studio agent loses it from the room. The Studio chat stays in Studio.
- Undo: Revert the commit. The rows and the columns are still in D1 until the cleanup.
- Status: open

### 2026-12-18 · feat/phone-tabs-rail-pill · Phone tab bar: the desktop rail's bars

- Agent: Claude Opus 5.5
- Context: The phone's foot bar (PhoneTabs) marked the open tab only by its label colour, and a tab with news had only its number. The mock (deco.chat thread df22340d) gave three options: A (a Material 3 pill behind the icon, recommended), B (the desktop rail's bars) and C (the brand colour, as iOS).
- Decision: Gimenes chose B (msg 2838, "B — traço como o desktop"). The open tab gets a 24×3 px bar, 2 px above the tab's foot, and keeps its foreground label. It reuses RailPill with a new `class` prop (place and rounding), not a copy. Amended in fix/phone-tabs-active-only: the first version also put an 8×3 px bar under a tab with a number; Gimenes removed it (msg 2863, "remove o não lidos, mostra só no atual"). Now only the open tab has a bar, and news is only the number.
- Other options: A and C (not chosen by Gimenes). A second bar component for the phone (a copy of RailPill). The 8×3 px news bar (removed by Gimenes).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · perf/me-cache-activity-stale · /api/me reuses people after activity pokes

- Agent: Claude Opus 5.5
- Context: D1 was overloaded (500 bursts on `/api/me`, `/api/rpc` and `/mcp`). Each new message pokes every member of the room `{t:"me", msg:1}`, and the unread writes poke them again. Each poke deleted the person's cached `/api/me`, so each member's next `/api/me` ran all of its reads again. The costliest read is the people query (about 5.9k rows a run in production).
- Decision: A message poke (`msg: 1`) and an unread or read poke (`poke(..., { activity: true })` in `Book.pingUnread`, `readWaits`, `clearUnreadWait`) mark the cache stale and keep it. The next `/api/me` reads the rooms, waits and counts again, but reuses the kept `people` list when it is less than 5 min old (the same age as a cached answer). Every other poke still drops the cache. The response shape does not change.
- Other options: Single-flight per person per isolate (a promise shared between requests can hang when the first request ends, and the devices of one person seldom share an isolate). A debounce or a short TTL on every poke (unread numbers and the rail would lag). A cheaper people query with a new index (a D1 migration, slower to ship during the incident).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · perf/waits-inbox-rows · waitsFor reads two capped halves

- Agent: Claude Opus 5.5
- Context: The waits query (`waitsFor`, `src/rooms.ts`), which `/api/me`, `/api/inbox`, the agents' `pending` and the digest use, went from 0.7M to 4.9M rows read in 30 min, in spikes. Its `ORDER BY w.ref LIKE 'u%', w.ts DESC LIMIT 60` cannot use the `waits_email (email, ts)` index. Each call read and joined every wait of the person (3.6k rows for the person with 800 waits).
- Decision: Two halves, the news (`u`) and the rest, each `ORDER BY w.ts DESC LIMIT 60` on the index, then the same order and cap over their union. The result is the same set in the same order. Only rows with an equal `ts` can change places, and that order was not defined before either.
- Other options: A new index on `waits (email, ref)` (a schema change, more writes). Joins after the cap (measured: little change). Two round trips, the news only when the rest is under 60 (one more D1 call for most people).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · feat/phone-tabs-layers-grid · Phone tabs: layers and grid, filled when open

- Agent: Claude Opus 5.5
- Context: Gimenes chose pair 6 for the phone's foot bar (deco.chat thread df22340d, msg 2918: "Camadas / grade com fill e inbox preto e branco"): `layers-two-01` for Threads, `grid-01` for Salas, the open tab's icon filled, the cube in black and white when Inbox is not open. How to fill only part of an icon was not given.
- Decision: Icon already takes `fill` (an SVG attribute), so no new `filled` prop. `scripts/icon-sprite.ts` gives each open path (one that does not end in Z) `fill="none"`, so a filled icon fills only its closed shapes; the stroke stays, so the size does not change. `layers-two-01` is stored as two paths (the open lower layer and the closed upper one), the same subpaths as the package's one path. The cube is `grayscale opacity-55` when Inbox is not open (the mock's value). Only the phone's foot bar changes: the desktop rail has no Threads or Salas item (its `grid-01` is "Salas da empresa", another item), so no other place changes.
- Other options: A `filled` prop on Icon with a second filled sprite symbol (more code for the same result). Fill the whole layers path (it fills the open lower chevron too, which looks wrong). Change the icons in other places (not the same navigation items).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · feat/deco-org-rooms · A native app gets its own Studio tokens

- Agent: Claude Opus 5.5
- Context: Viktor approved Studio tokens sealed with each session: the cookie for a browser, a server record for a native app. Studio rotates the refresh token on each use (`@better-auth/oauth-provider`, 30 s reuse window). A copy of the browser's pair for the app would break one of the two at the first refresh.
- Decision: After the consent of a native app (scope `person`), the browser goes once more through Studio (`/auth/studio/start?app=1`). The new pair goes sealed to `OAUTH_KV` (`studio-grant:<gid>`) only when the Studio account has the grant's email. Every failure still goes to the app's redirect: the app's sign-in never depends on Studio.
- Other options: Copy the browser's pair (one session loses its refresh token within an hour). Move the pair to the app (the browser loses it). One pair for each person in KV (against "web: nothing on the server").
- Risk: medium. The native sign-in has one more redirect through Studio; Studio shows its login page if its own session ended.
- Undo: Remove the hop in `src/connect.ts`; the apps then read no organizations.
- Status: open

### 2026-12-18 · feat/deco-org-rooms · Stale organizations only when Studio is down

- Agent: Claude Opus 5.5
- Context: The design says: Studio down, the last cached value; no cache, org-only access denied. It does not say how long the last value lasts, or what a session with no token or a refused token gets.
- Decision: The last answer serves for 24 hours, and only when Studio does not answer (5xx, 429, network). No token or a refused token gives no organizations, even with an older cached answer. A fresh answer (under 5 minutes) serves every session of the person.
- Other options: Serve the last answer for 7 days (the refresh token's life). Serve it also when the token is refused (a person removed from Studio would keep org access).
- Risk: low.
- Undo: Change `ORGS_STALE_MS` and `down()` in `src/studioOrgs.ts`.
- Status: open

### 2026-12-18 · feat/deco-org-rooms · Organization main room: no leave, no delete

- Agent: Claude Opus 5.5
- Context: Every member of the organization is put in its main room when they open the chat. A member who left would come back at the next sync, and a deleted main room would keep its tombstone and never come back.
- Decision: "Sair da sala" and "Apagar sala" are refused in a main room, with a message that says to archive it. `org_open` can't be switched off there. The sync puts people in with no "joined" line in the room (one line for each member of a big organization would be noise). The owner is the first member who opened the chat. The title is the organization's name when it was made.
- Other options: Allow leaving and remember who left (a new table, against "no org snapshot"). Make the room owner-less.
- Risk: low.
- Undo: Remove the `isOrgMainId` checks in `src/api.ts` (leave) and `src/rooms.ts` (delete).
- Status: open

### 2026-12-18 · feat/deco-org-rooms · New org room starts private

- Agent: Claude Opus 5.5
- Context: "Nova sala" can pick one of your organizations. The design keeps private rooms inside an organization and puts the "Aberta para membros da organização" switch next to the domain switch, but does not say the default.
- Decision: A new room in an organization starts private (`org_open` 0), as a room starts closed to the email domain. The dialog says so, and People has the switch.
- Other options: Start open to the organization (a person who picks the organization as a label would share the room without knowing).
- Risk: low.
- Undo: Set `org_open` in `createBook` (`src/rooms.ts`).
- Status: open

### 2026-12-18 · feat/deco-org-rooms · Unit tests run locally, not committed

- Agent: Claude Opus 5.5
- Context: Viktor asked for tests of the sealing, `orgsFor`, the org rooms and the main room. The same day, #1400 (Gimenes) removed every unit test from the repository: only browser and e2e suites stay.
- Decision: The tests (bun, with a D1 on `bun:sqlite`, a mocked Studio `fetch`) ran locally on the branch and are listed in the pull request. They are not committed.
- Other options: Commit them under `scripts/*.test.ts` (against #1400; no CI job runs them). Write a browser suite (needs a local stack).
- Risk: low.
- Undo: Add the tests to the repository if the team wants them back.
- Status: open

### 2026-12-18 · feat/deco-org-rooms · Org link shipped dark; UI and main rooms behind ?preview=orgs until Valls's UX

- Agent: Claude Opus 5.5
- Context: Viktor wants the link between a room and a deco organization in production now, without a UI change. Rafael Valls designs the orgs UX in a separate pull request (#1434) behind `?preview=orgs`.
- Decision: The backend and the data ship on: the sealed Studio tokens (web and native), `orgsFor`, `books.org_id`/`org_open*` and their index, `POST /api/books/:id/org-open`, `org_id` on `POST /api/books` and `/api/books/start`, `org_id` in `/api/me` rooms (one more column, no new query), the org fields of `GET /api/books/:id/org`, and the org path of `openToMe`/`requestAccess` (it matters only for a room with `org_id` and `org_open`, which no default screen sets). The web screens (the orgs in "Salas da empresa", the picker in "Nova sala", `OpenToOrg` in People and the invite dialog, "Entrar de novo") show only with `?preview=orgs` (`web/features/orgs/flag.ts`, the query param of #1434). Without it the web reads "Salas da empresa" only for a company email, as before. Main rooms are off (`ORG_MAIN_ROOMS = false`, `src/orgMain.ts`): `GET /api/org/rooms` makes no room and adds no member, and answers `main: null`. Its `orgs` and `orgs_state` stay (`orgsFor` is cached 5 minutes per person; no D1).
- Other options: Hold the whole pull request until the UX lands (the token scope and the column would then ship with the UI, and old sessions would wait longer for a refresh token). Gate the main rooms with the query param (anyone could then make rooms by adding it).
- Risk: low. The one visible change is Studio's consent for `offline_access` at the next sign-in.
- Undo: Set `ORG_MAIN_ROOMS` to true and drop the `ORGS_PREVIEW` checks when the UX ships.
- Status: open

### 2026-12-18 · fix/dock-close-x · Panel closes with ✕, the card opens it

- Agent: Claude Opus 5.5
- Context: Gimenes (thread e29d6c87, msg 2898): after "hide panel", the button went to the left with its tooltip on. He asked to remove the dock button, keep only an ✕ to close, and open from the card beside the chat.
- Decision:
  - The panel's header has ✕ ("Fechar painel") in place of ◫. The top bar's ◫ ("Abrir painel") hides where the card shows (`@6xl` of the room layout, no call beside the chat). It stays in a narrow room and beside a call, where nothing else opens the panel with the mouse. ⌥⌘B is unchanged.
  - A click on ✕ moves no focus (before, the focus went to the bar's ◫ and opened its tooltip). From the keyboard, the focus goes to the bar's ◫, else to the composer.
  - After a click on ✕, the top bar's buttons run under the pointer, and the browser's hover check opened their tooltip. The room gets `data-quiet-bar` and the bar takes no pointer events until a real pointer move (movement not 0).
- Other options: Remove ◫ everywhere (a narrow room would have no way to open the panel with the mouse). A timer to keep tooltips shut (a guess).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · fix/dm-unread-returns · A DM read from the Inbox, or opened after a look, moves its read point

- Agent: Claude Opus 5.5
- Context: The rail's DM badge ("<name>: 6 mensagens novas") came back after the person read the DM many times. The D1 row showed the cause: the reader's `human_reads.last_id` was 6 behind the DM's newest line and `members.opened_at` had not moved for two days, so no `room.here` of theirs counted as an open in that time. `Book.roomHere` took any entry of the same person in `http_here` as "already open", a look from the Inbox (peek) too, so opening the DM after a look was a heartbeat: no `markRead`, no poke. And a look with `reads` only read its thread (`thread_reads`), never the DM's read point, which `/api/me` sends as `read_id`. The app's `seen` hid the badge until the next load. Not the `/api/me` cache (#1439): the D1 row itself was behind.
- Decision: A room open that replaces the same person's look is an open (markRead, `opened_at`, the poke). A look that reads a DM's main thread moves the DM's read point to that thread's newest line (`Book.lookRead`), without clearing waits, as `readOnPost` does for an author who looks from the Inbox. It writes only when the point moves (checked against the room's own `p:<email>` receipt, not D1), then pokes the reader with an activity poke after the write.
- Other options: Patch `/api/me` or its cache (the cache was right, D1 was behind). A look at any room's thread moves the room's read point (PO #5569: a look reads its thread, not the rest of the room). A D1 write on every heartbeat (D1 is overloaded).

### 2026-12-18 · perf/metrics-cache · AI spend report cached for 10 minutes

- Agent: Claude Opus 5.5
- Context: `GET /api/metrics/ai-spend` (`aiSpend`, `src/reports.ts`) had no cache. One call read every cost event of all time with `json_extract` and all of `router_log`: on prod (read-only), about 1.2 s of D1 time and 360k rows. D1 rate-limits on CPU over 10 s, and the report room opens this report together with costs and infra.
- Decision: Cache the answer for 10 minutes in the Cache API, as `costsReport` and `infraMonitor` already do, and for 60 s when the OpenRouter read failed. The response shape does not change.
- Other options: A rollup table of daily cost per event (a schema change and a writer). Indexes or generated columns for `dims` (a migration on a 1.4M-row table). Single-flight in the isolate (a promise shared between requests can hang when the first request ends).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · feat/narrow-panel-menu · Narrow room: panel items in the bar's ⋮

- Agent: Claude Opus 5.5
- Context: Gimenes (thread e29d6c87, msg 2971) asked for a ⋮ menu in place of the bar's ◫ in a narrow room (no card), and to merge it into an existing ⋮ if there is one.
- Decision:
  - One ⋮ ("Mais opções"). With the panel shut and no card (a room under `@6xl`, a call beside the chat), it lists the card's items under "Abrir nesta sala", with the card's pick. On a device with no hover it also has the thread's actions after a separator, so a tablet never shows two ⋮. With hover, the thread's actions stay hidden in it (the pencil is after the title).
  - The trigger hides with a container query, but the menu is in a portal, so its items cannot. In a wide room on a tablet the ⋮ also lists the panel's items, beside the card.
  - The focus goes back to ⋮ only after a key (Enter, arrows, Esc), not after a pointer, so no tooltip opens after a click.
- Other options: A second ⋮ only for the panel (two ⋮ on a tablet). A submenu "Abrir nesta sala" inside ⋮ (one more click).
- Conflict: AGENTS.md rule 14 says that on a computer Doc and Equipe are never only in a menu. In a narrow room they now are. Gimenes asked for it; a human must confirm the exception.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · docs/rule-14-narrow · Narrow room: the panel icon opens the menu

- Agent: Claude Opus 5.5
- Context: After #1450, Valls (thread e29d6c87, msg 3009) asked that the narrow room's menu open from the panel icon, which already holds the items to open; Gimenes approved (msg 3016).
- Decision: In a narrow room or with a call beside the chat, the panel shut, the bar's button is the panel icon ("Painel", `data-room-panel-menu`) and its menu has the panel's items, then the thread's actions after a separator on a tablet. Where the card shows, a tablet keeps ⋮ with only the thread's actions. The two buttons hide each other with the same container query (`@6xl` and `@max-6xl` of the room layout), so the bar never has both. The wide tablet's ⋮ no longer lists the panel's items beside the card.
- Other options: One button whose icon changes with the width (its label and tooltip cannot follow a container query).
- Risk: low
- Undo: Revert the commit.

### 2026-12-18 · perf/poll-gate · One light check before the listen loops' two polling queries

- Agent: Claude Opus 5.5
- Context: D1 insights (24 h, read-only) put the unread-per-agent query (unreadRooms, 427 s) and the brief_wake query (382 s) at the top of D1 time, each ~1M runs a day from the 3-second loops of wait_for_messages and /api/notify. "D1 DB is overloaded" bursts still happen.
- Decision:
  - `pollGate` (src/agent.ts): one statement with two EXISTS (a brief_wake row of the person; a room past this agent's cursor, without the seat, role and link filters). The full queries run only when their flag is 1. Each flag is a superset of its query, so the result is the same.
  - Measured on prod (one-room listener, caught up): before 2 statements, ~0.35 + ~0.45 ms; after 1 statement, ~0.2 ms (~-70% per idle check). A room with unread but switched off still runs the full unread query, and the gate replaces the brief_wake query there, so that case is cheaper too.
- Other options: A covering index (the queries read 0-6 rows; their cost is the statement, not the rows). An in-isolate "last change" cache (isolates do not share it, a listener's next call lands elsewhere). A per-person Durable Object with push (the real upgrade; larger change).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · perf/reconnect-jitter · Jitter on reconnects and on the listen loops' failed checks

- Agent: Claude Opus 5.5
- Context: The ops round (coordinator, after #1454) saw the /api/me 500 bursts 1-3 min after each Worker deploy (17:00, 17:15, 18:18, 18:49, 19:48). At 19:48 /api/me went from ~170 to 596/min, D1 reads doubled to 15.5k/min, and the unread poll went from ~800 to 2,076/min. Every client and agent reconnects at once.
- Decision:
  - Web: the person and room sockets retry after the same backoff times x0.5-1.5. On a reconnect (not the first connect), the person channel's refresh (/api/me, the agents' reads) waits a random 0-10 s.
  - CLI hub: the socket retry is jittered x0.5-1.5. On a reconnect (not the first open), the wake of every local listener (each runs one wait_for_messages) waits a random 0-10 s.
  - CLI listen: a failed check waits 15 s doubling to 5 min, jittered x0.5-1.5, reset on success. Before, it waited a flat 15 s.
- Other options: Jitter on the server (wait_for_messages' first check): it cannot tell a reconnect from a normal call, and it would delay every first answer. Claude.ai and other MCP clients' long-polls are not ours to change.
- Risk: low (after a deploy, the web's /api/me and a listener's wake can come up to 10 s later).
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · fix/narrow-panel-list · No narrow menu; one dock width

- Agent: Claude Opus 5.5
- Context: Gimenes (thread e29d6c87, msg 3032) said the narrow room must have no menu: the dock icon opens the panel with the list inside. In msg 3035 he could not open Equipe, and asked that the dock keep one width for every pane. In msg 3037 he asked for one pull request.
- Decision:
  - In a narrow room or with a call beside the chat, the panel shut, the bar has the panel icon ("Painel"). A click opens the panel on its list (the launcher), and it starts with no tabs, as the card does, so the list is always the home there. ⌥⌘B keeps its own rule (the active tab when there are tabs, Valls msg 217). A tablet's ⋮ has only the thread's actions. The narrow menu of #1450 and #1451 is gone.
  - One dock width for every pane: option A (Equipe narrows the column to 360 px, with a slide) is gone from `geometry.ts`, `preview.ts` and `RoomLayoutFrame.svelte`. The width is the stored Doc width. Option B (`?team=b`, a grid of cards) stays, since it does not change the width, but it is no longer the default.
  - Equipe could not be made to fail locally on main (card, chips, the narrow menu, ⌥⌘B, a thread, a stored 700 px width, team B, the rail). Option A's width slide was the only code that treated Equipe apart in the dock, and it is gone. `--side-panel` now checks that Equipe opens with its people, at 1440 and 1100 px.
- Other options: Keep option A as the default (it is what moved the dock's width). Make ⌥⌘B also always open the list (it would undo Valls msg 217 on wide rooms).
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · feat/phone-thread-bar · Phone: a thread's bar at the foot, one bar component

- Agent: Claude Opus 5.5
- Context: Gimenes chose A (deco.chat df22340d msg 2985): in a thread the foot bar is the thread's bar instead of the tabs, with the same component and icons as the tabs and Chat in the middle as the main item. How to build it and some details were not given.
- Decision: `PhoneBar` (the nav) and `PhoneBarItem` (one button: icon or cube, label, red number, filled with the rail's 24×3 bar when open) in `web/features/app-navigation/`. They are composed (the bar takes its items as children), not a list prop, so Mais can be the trigger of the existing ⋮ menu (`DropdownMenuTrigger` child). PhoneTabs and the thread's bar use them. The thread's bar is drawn by RoomHeader, which has the pane, call and thread actions, as a fixed bar; the room layout's unused tab-bar row keeps its place, so the composer sits on it, and both hide while the composer has the focus. Only a room's thread (not a main thread, a DM or a group) gets the thread's bar. Chat is `message-dots-square` (Gimenes picked option 4, msg 3063, from a mock of balloon-free and ellipsis icons), filled when open; Mais keeps `dots-horizontal`. The order is Gimenes's (msgs 3042 and 3065): Doc · Apps · Chat · Busca · Mais in every thread. Apps (`dots-grid`, the icon of a grid of apps in the set) is a menu with the desktop card's list (`sidePanelItems` without Doc: Equipe, Arquivos, Apps, Lembretes), so Equipe is one tap away; Mais keeps the thread's actions and the call. "Seus agents" stays on the smart Inbox's main thread, not in a thread's top bar. AGENTS.md rule 14 and docs/design.md say that a thread keeps Doc and Equipe in its bottom bar.
- Other options: A `PhoneBar` with an `items` list prop (Mais needs the menu trigger around its button). Moving the ⋮ menu and the rename dialog out of RoomHeader to draw the bar in the layout's row (a larger change for the same result). The thread's bar in a room's main thread too (not asked: the mock is about threads).
- Risk: medium
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · inbox-topbar-no-close · No ✕ in the Inbox chat's top bar; status first on the right

- Agent: Claude Opus 5.5
- Context: Gimenes (thread e29d6c87, msg 3100) asked to remove the ✕ from the top bar of the chats in the Inbox. In msg 3102 he asked to move the thread's status selector (A fazer, Em revisão, Feito…) to the left-most place of the top bar's buttons on the right.
- Decision:
  - The ✕ removed is `data-inbox-close` (RoomHeader, a thread open beside the Inbox's list on a computer), not the panel's ✕. Esc still closes the thread (HomeDesk; it goes to `/?inbox`, the smart Inbox's room), and the list stays in the sidebar to pick another row or "chat". `ApplicationRoomList.onclose` stays, for Esc. The phone never drew this ✕ (`md:inline-flex`, and a phone opens the room alone with ←), so the phone has no change.
  - The status control moves out of RoomBarTitle into RoomHeader, as the first item of the right group (`data-header-status`), in the room and beside the Inbox's list. It keeps its menu, tooltip and ⌘⇧E; a narrow bar still shows only its icon. Phones still have no status control (#4065): the phone bar's right slot is full (◫/⋮, search), so it stays as it is.
  - `--inbox-room` and `--topbar` fail if the ✕ shows, if the status is not the first button on the right (light and dark), or if Esc does not close the thread.
- Other options: Keep a ✕ on a computer and only hide it (it is the only mouse way back to nothing open; the list's rows and "chat" stay). Put the status after the view controls of a call.
- Risk: low
- Undo: Revert the commit.

### 2026-12-18 · fix/inbox-one-chat · One Inbox: chat's notices go into the Inbox, the channels move once

- Agent: Claude Opus 5.5
- Context: The retros of 2026-12-17 were sent to each person's chat channel (`ch…`). Since #1379 (Pamela) the Inbox "chat" showed only copies of the channel (`mirrorChannel`), and a first open copied the 3 newest, so Gimenes's Inbox showed 3 of his 41. Gimenes (deco.chat 38fcd452, msg 3122): "Gostaria de unificar os dois mundos. Ter somente o Inbox, ... mover as mensagens para lá e remover o legado". How to do it was not given.
- Decision: `POST /api/admin/chat-channel/send` and `/files` keep their paths and bodies and write in the person's smart Inbox (`Book.inboxNotice`, made when missing; unread and pushed, no agent wakes; `client_id` `chat-notice-k-<key>`, the same "Aviso oficial"). The mirror is gone (`mirrorChannel`, `MIRROR_FIRST`, `Book.chatMirror`, `channelSince`, the `chat_mirror` meta, the channel's creation and its `/api/me` row). A one-time move (`moveChannels`: `POST /api/admin/chat-channel/move {dry}` with the admin token, or the `chat_channel_move` tool in a report room, since the agent has no admin token) copies every chat message of each channel into its owner's Inbox, oldest first, with its time and files (R2 bytes copied under the Inbox with the same file id, the file row in the Inbox), as quiet lines keyed `chat-notice-<channel id>`, the key the mirror used, so the mirror's copies are not doubled and a second run copies nothing. The moved lines get ids after what the Inbox has, so they show after its newer lines, each with its own day. The pinned "chat" reads the Inbox's own row of `/api/me` (listed once it has a line that is not quiet, as a DM with chat, as the channel was). The `ch…` rooms stay, read-only, with their guards (`isChatChannelId` in `closedRoom`, `channelWrite`, `CHANNEL_COMMANDS`), because the mirror's copies link to them and deleting them needs Gimenes's yes.
- Other options: Reading the channel live from the Inbox (a second way to draw messages, more of #1379 changed). Keeping the mirror with all of history (two rooms for one conversation). Deleting the channels now (not approved).
- Risk: medium (prod data copied; native apps see the Inbox row in `/api/me` instead of the channel's)
- Undo: Revert the pull request; the moved lines are quiet copies and can stay.
- Status: open

### 2026-12-18 · remove-phone-threads-drawer · No threads drawer from the phone's title

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat df22340d, msg 3135) asked to remove the drawer with the room's threads that the phone's top bar pulled down ("a topbar que, no mobile, desce o drawer com as threads da sala, vamos remover essa feature").
- Decision:
  - The phone's title (`data-phone-title`, RoomHeader) is a plain element: no button, no ▾, no "Trocar de conversa" label. A tap on it opens nothing.
  - The phone's `side` sheet is gone: `RoomSheet` is only `"doc"`, RoomLayoutFrame draws no Drawer for the room's sidebar on a phone, and `onopenside`, the Sidebar's grab handle (`mountSheetHandle`, `hideSheetHandle`) and the `closeSidebar` label are deleted. The desktop sidebar (`aside[data-room-sidebar]`) does not change: it never used the drawer.
  - On a phone the room's threads are reached as before the drawer's other routes: ← in a thread goes to the room's main chat, and the home's Threads tab lists your threads. No new entry point was added.
  - The screens of phone scenes that opened the drawer (`--threads`, `--resume`, `--threadmenu`, `--kill-thread`, `--unread-only`, `--digits`, `--drafts`) keep only their desktop part. `--phone-thread-bar` fails if the title is a button, has ▾, or a tap on it opens a sheet, a drawer or another address (light and dark, 390 px). The application browser suite opens a thread on a phone as a link in the room does (a history entry, no reload).
- Other options: Keep the drawer behind another control (the bar's Mais menu, or a Threads item); keep the room's inbox as a full-screen page on phones. Both add a feature that was not asked for.
- Risk: low
- Undo: Revert the commit.
- Status: open

### 2026-12-18 · topbar-thread-link · The bar's link is the thread's in a thread; the Inbox's thread bar is the room's

- Agent: Claude Opus 5.5
- Context: Gimenes (thread e29d6c87, msg 3140, agreed in msg 3141): in a thread the bar's 🔗 copied the room's link; it should copy the thread's, and the Inbox's topbar should have everything the thread's has in the room.
- Decision:
  - RoomActions takes the open thread: in a thread the button is "Copiar link da thread" (`data-thread-copy-link`) and copies `threadLink` (`/b/<room>?t=<thread>`, the same as ThreadMenu's item); in the main view it stays "Copiar link da sala" (`data-main-copy-link`).
  - The Inbox's thread was already RoomHeader; the `!list` gates on RoomActions (☆ 🔗 ⚡), "Convidar pessoas" and the call are gone, so it draws the same buttons by the component's own rules, but the star: Favoritar is only in a room, never in the Inbox (Gimenes msg 3167). ◫ follows the panel's state (it shows where the panel is shut and its card does not), so the scene compares the sets without it.
  - ⚡ Webhooks stays the room's main thread's webhooks in a thread too (not asked; the thread's own webhooks are in its menu).
- Other options: Make ⚡ open the thread's webhooks in a thread. Keep the invite and the call out of the Inbox's narrower column.
- Risk: low
- Undo: Revert the commit.

### 2026-12-18 · perf/costs-single-flight · Costs report read once per isolate at a time

- Agent: Claude Opus 5.5
- Context: D1 analytics showed the costs query (`costsReport`, `src/costs.ts`) as 198 runs, 20.9M rows and 59.8 s at 21:18. On prod (read-only GraphQL) that is one sampled row with `sampleInterval` 198: one or a few real runs (~302 ms, ~105k rows each), 3 s after the 25ac5fc deploy, whose Durable Object resets match the errors of that minute. Its only caller is `GET /api/metrics/costs` (the app's `deco_chat_costs` tool goes through it), which already had the 10-minute Cache API entry. But N calls on a cold cache still ran N reads.
- Decision: Single-flight per window in the isolate: concurrent calls await one promise; the first call's `waitUntil` keeps it alive, and a joiner waits at most 25 s before it reads alone (the hang that #1447's entry named). The cache, the access check before it and the response stay as they were. No retry-after error: no agent looped.
- Other options: A cache shared across colos (KV, a D1 rollup): a schema or a binding for a report read a few times an hour. Single-flight for `aiSpend` and `infraMonitor` too: not asked; the same few lines can follow.
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · fix/chat-row-same-component · The Inbox's "chat" is a ConversationRow

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat 38fcd452 msg 3126): the sidebar's pinned "chat" (ChatPinned, #1379) was drawn by a different component than the other rows, and was narrower. It wrapped InboxRow without the rows' edge-to-edge inset (`-mx-2`) and had its own red dot instead of the unread number.
- Decision: ChatPinned draws `ConversationRow` (the DM and group row of DmNav and of Pra você) with the Inbox's room (`inboxChatRow`, #1460) as its DM, in a `-mx-2` wrapper as DmNav's `li`. ConversationRow takes four optional props for chat only: `title`, `href` (null: a button, the Inbox opens on click), `pinned` and `fallback` (the line before chat wrote anything). The unread is the rows' number (StateBadge), so InboxRow's `dot` prop, used only here, is gone. Before the Inbox has a line, the row's room is the DM stand-in (`standIn`, now exported). `--inbox-chat` asserts that chat's row has the same box (left, width, height, padding) as a thread row under it, and the same left, width and padding as a DM row on the DMs tab, in light and dark.
- Other options: Keep InboxRow and only add the inset (two components would drift again). A dot for news without a number (the rows have none).

### 2026-12-18 · fix/phone-threads-button · Phone: a Threads button opens the room's threads

- Agent: Claude Opus 5.5
- Context: After #1462 (no threads drawer from the title) a phone had no way to the room's threads from the room's main chat: ← there goes to the home, and the home's Threads tab lists only your threads, not the room's. Gui reported it as a regression (deco.chat df22340d thread 08810332). Option A: a Threads button in the top bar of the room's main chat; the title stays plain (Gimenes, msg 3135).
- Decision:
  - The phone's `side` sheet and its Drawer come back as before #1462 (`RoomSheet` `"side"`, RoomLayoutFrame's Drawer, the `inert` guards, `closeSidebar`, `header.onopenside`). The Sidebar's grab handle does not come back: RoomScene hid it.
  - The button is the first icon at the end of the bar, only in a room's main chat (not in a thread, a DM, a group or the smart Inbox). Its icon is `layers-two-01`, the icon of the home's Threads tab, and its label is "Threads".
  - `--phone-thread-bar` also opens the room's main chat (light and dark, 390 px): the title is not a button, the Threads button opens the drawer with the thread, and a tap on the thread opens it and closes the drawer.
- Other options: Revert #1462 (option B: the title opens the drawer again). Put the threads in ⋮ (hidden in a menu, against "Obvious before clean").
- Risk: low

### 2026-12-18 · pager-tts · Text to speech for the deco pager: Aura in English, WAV 16 kHz

- Agent: Claude Opus 5.5
- Context: Jonas is building the deco pager (an ESP32 that logs in with OAuth like any client). Its v2 reads answers aloud. The ESP32 has no good speech engine, so the voice comes from the server. Workers AI has no Portuguese voice (Aura speaks English or Spanish, MeloTTS en/es/fr/zh/ja/ko). Jonas: "vai em EN mesmo".
- Decision:
  - `POST /api/books/:id/tts {text}` (at most 2000 characters), members only, rate limit `UPLOAD_LIMIT` with the key `tts:<email>` (no new binding). The answer is `audio/wav`, 16 kHz mono 16-bit, streamed from `@cf/deepgram/aura-2-en` (`returnRawResponse`): the pager plays it on I2S as it arrives, with no decoder and no buffer for the whole file.
  - `track("tts", {book, chars})` counts the use. The costs report does not show the Aura neurons yet: its Workers AI query filters on the Whisper model.
- Other options: MP3 (smaller, but the ESP32 must decode it). MeloTTS (MP3 only). A provider with a Portuguese voice (a new secret on the server: an exception to rule 1, not approved).
- Risk: low (a new route; a cost per character read)
- Undo: Revert the pull request.

### 2026-12-18 · fix/delete-legacy-channels · The legacy chat channels are deleted only when their Inbox holds them

- Agent: Claude Opus 5.5
- Context: After the move (#1460) Gimenes approved deleting the old `ch…` rooms (deco.chat 38fcd452, msg 3219). The coordinator asked to delete only the rooms that are fully covered. The app had no way to delete one: `deleteRoom` refuses a closed room.
- Decision: `deleteChannels` (`src/smartInbox.ts`), run by `chat_channel_move {delete: true}` or `POST /api/admin/chat-channel/move {delete: true}`: a channel counts as covered when each of its messages with text or files has its copy in the owner's Inbox (`chat-notice-<id>`) with the same file ids. A covered channel is deleted with `deleteRoom` and a new `legacyChannel` flag that lets only a `ch…` room past the closed-room refusal. That is the app's own soft deletion (D1 rows, seats, waits, the Book closed); R2 bytes and Durable Object storage stay, as for any deleted room. The old mirror's copies of a message with files had only a link to the channel, so the move now puts the files on those copies (`Book.attachNoticeFiles`: R2 bytes copied under the Inbox, the file rows, the link card dropped; a file already there is not added twice), as the coordinator asked after Gimenes's yes. Coverage also checks that each file's bytes are in the Inbox's R2.
- Other options: Raw SQL in D1 (skips the Book and the cleanup). Deleting every channel (the files the mirror only linked to would be lost).
- Risk: low (`dry` first; only covered channels go)
- Undo: Revert the pull request; a deleted room's data stays in D1 and R2.
- Status: open

### 2026-12-18 · fix/phone-bar-keyboard · The phone's foot bar hides on the keyboard, not the focus

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat df22340d msg 3238): a tap on the composer hid the thread's bar, the bar did not come back when the keyboard closed, and a character showed in the composer. The bar and its row hid on `:focus-within` of the composer: iOS (Done, a swipe) and Android (back) close the keyboard and keep the focus, and the focus comes at the tap, so the composer fell 58 px under the finger before the keyboard was up.
- Decision: `watchKeyboard` (`web/features/app-navigation/keyboard.ts`, started by AppShell) sets `data-keyboard` on `<html>` while a text field has the focus and the visual viewport (times its zoom) ends over 150 px above the layout viewport (`documentElement.clientHeight`). The bar and the tab-bar row hide on `:root[data-keyboard]`. A blur, a resize or a focus change measures again in the next frame.
- Other options: Blur the field when the viewport grows (it closes nothing on iOS and takes a draft's caret away). The `virtualKeyboard` API (Chrome only, not iOS). Hide on focus with a delay (the bar still would not come back on back or Done).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · phone-menu-tap-target · Phone menu items at least 44 px tall

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat df22340d, msg 3266) said the Mais items are too short on a phone and should be as tall as the iPhone's, for better tap targets.
- Decision: A new token, `--spacing-touch: 44px` (Apple HIG; chat-ux has no touch-target token), and `max-md:min-h-touch` on the shared `DropdownMenuItem`. Every dropdown item on a phone (under the `md` breakpoint, 901 px) gets the height, not only Mais: Apps, ⋮ and the other phone menus use the same component. Desktop items keep their size. `--phone-thread-bar` fails if a Mais item is under 44 px (light and dark, 390 px).
- Other options: Only the Mais items (a class on each); the other phone menus would keep short targets.
- Risk: low
- Undo: Revert the commit.

### 2026-12-18 · fix/phone-apps-opens-apps · The phone thread bar: five direct actions, the rest in the top bar's ⋮

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat df22340d): msg 3268, "Ao clicar em 'apps' no mobile, esperava abrir o apps, não um menu para team files etc. Mova essas opções para o 'mais' e apps abre o panel de apps mesmo."; msg 3272, "o Mais poderia ser um vertical dots no topo, e embaixo só ter botões realmente clicáveis"; msg 3279, the layout: top bar ← title · Busca · ⋮, foot bar Doc · Apps · Chat · Copiar link · Chamada. Msg 3266 (#1472) made phone menu items at least 44 px tall. Msg 3283 (thread 08810332) asked for Threads first in ⋮.
- Decision: The thread's foot bar is Doc · Apps · Chat · Link · Chamada, each a direct action. Apps opens the Apps pane. Link copies the thread's link (`copyThreadLink`, as #1464; the room's in its main) with the "Copiado" toast and is never the open item. Chamada calls `onstartcall`, the same action as "Iniciar chamada", and is disabled (not hidden) when the room cannot start a call, so the bar keeps five items. The top bar in a thread gets Busca (the old Busca tab's action) and ⋮ (the room's phone ⋮) with Renomear, Matar thread, Call sem gravar, then the desktop card's panes but Doc and Apps (Equipe in a room, Arquivos, Lembretes, the side file) with the card's tinted icons and counts; its items are 44 px tall by #1472's `DropdownMenuItem` rule. Every pane is still reachable. `--phone-thread-bar` asserts at 390 px, light and dark, in a room and the Inbox, the five items, that Doc and Apps open their panes with no menu, that ⋮ lists Equipe (room only), Arquivos and Lembretes and each opens its pane, that Link says "Copiado" and is not the open item, and that only Busca and ⋮ follow the title.
- Threads (Gimenes, df22340d thread 08810332 msg 3283): ⋮'s first item in a room, its main and its threads (not the smart Inbox, a DM or a group), opens the room's threads in the phone drawer that #1469 brought back (the same `header.onopenside`; the Sidebar marks the open thread). #1469's Threads button in a room's main top bar moves into ⋮ › Threads, so the phone top bar is ← title · Busca · ⋮ (msgs 3279, 3283). The ⋮ order is Threads, Renomear, Matar thread, Call sem gravar, Equipe, Arquivos, Lembretes; the scene asserts it, and that Threads opens the drawer with the thread marked and Back closes it.
- Other options: Mais kept in the foot bar with the panes in it (msg 3268's first reading, replaced by 3272 and 3279). Chamada hidden without a call (the bar would change length).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · feat/broadcast-card-done · Broadcasts: the line's language counts only a picked language

- Agent: Claude Opus 5.5
- Context: Viktor saw a broadcast's first line in English (with the ISO due date) for a sender and recipients who read Portuguese. The line follows the recipient's `users.lang`, and both recipients had `en`. `/api/me` writes `users.lang` from the browser's language the first time, when the person never used the PT · EN switch. In production, more than half of the people with `users.lang` on the team's own domain have `en`. Viktor asked for the recipient's language, else the sender's, else Portuguese.
- Decision:
  - New column `users.lang_set` (1: the language came from the PT · EN switch, the `vb_lang` cookie). `/api/me` sets it with the cookie. The browser's language still fills `users.lang` for e-mails, as before.
  - The broadcast's line and its nudges use `src/lang.ts` `messageLang`: the recipient's language when they picked it, else the sender's picked language, else Portuguese. A guessed language does not count. Lines already sent stay as they are.
  - The due date in the line is written as the app writes it (`broadcastDueLabel`, "seg., 21/12"), one function for the Worker and the web.
  - The DM card's button sends the same command as the thread's card (`epic.status`, `via: "broadcast"`), so the analytics event does not tell the two buttons apart.
- Other options: Keep `users.lang` as is (the line stays in English for these people). Always use the sender's language (Viktor asked for the recipient's first). Count a guessed language of the sender (the same guess that caused this). A new `via` for the DM card (a protocol change for an analytics detail).
- Risk: low. A person who reads English and never used the switch gets a Portuguese line from a sender with no picked language.
- Undo: Revert the pull request. The column stays, unused.

### 2026-12-18 · fix/topbar-loading-slots · The top bar's loading state has the loaded bar's slots; the status pill has one width

- Agent: Claude Opus 5.5
- Context: Gimenes (deco.chat e29d6c87, msg 3287): the loading states of the top bar must match the buttons that render, to minimize its layout shift. `--topbar-cls` measured the desktop bar at 1440 px and 1100 px with calls on: a room's main thread and a DM already matched; a room's thread had no slot for its status pill (the loaded bar added a 113 px pill); a thread the Inbox opened (`?inbox=1`) drew ◫ and an old ✕ (2 slots) where the bar has the status, link, Webhooks, Convidar pessoas, Call and ◫ (6 slots).
- Decision: `RoomSkeleton` draws the loaded bar's slots from the route: in a room's thread (also beside the Inbox's list) the status pill's slot first, then the star (only in the room), link, Webhooks, the invite (a member), Call, ⋮ (no hover) and ◫; no ✕. The status pill in the top bar has one width whatever its status, 128 px (the widest label, "Em revisão", is 126 px; 32 px with only its icon in a narrow bar), in `room-shell/shape.ts` for the bar and its loading slot, because the status is not known before the room loads. Call stays reserved, as before, where the room has calls (production); without `REALTIME_SFU_*` the loaded bar has no Call, so the scene needs calls on.
- Other options: A loading pill as wide as "Fazendo" that grows or shrinks with the status (it moves the title and, beside the Inbox's list, all the buttons). Draw the status only after the room loads (the bar's buttons on the right stay, but the title shrinks).
- Risk: low
- Undo: Revert the pull request.
- Status: open

### 2026-12-18 · fix/stop-agents-after-archive · Stop agents after archive or leave

- Agent: Claude Opus 5.5
- Context: Viktor approved a fix: a listen went on in an archived room, and a member who left got "not a member of …", which the CLI retried forever as a network error. The runner kept the agents of a person who left, or who archived the room for themselves, until its next poll.
- Decision:
  - The fix is on the server only. `wait_for_messages` reads the member row and the room in one query (`listenEnd`, in place of `isMember`, so no new read in the loop) and answers the `removed` shape that each released CLI already exits on. The CLI is not changed and the version is not raised. A CLI that ends its listen on any non-JSON error would also end it on a short D1 error, because a thrown server error comes back as the same text.
  - A sandbox's listen ends only when its person is not a member. In an archived room it waits as before, because nothing starts it again after a restore.
  - A member who leaves or is removed: their seats in the room go off with `off_reason` NULL (as their own switch), so an invite back does not start the agents again. The personal archive does not change the seats: the desired list already leaves out the room, so a restore opens the agents again, as a restore of a room archived for everyone does.
  - The personal archive and its restore poke the person (`{t:"me", book}` and `{t:"agents", book}`); before, they poked nothing.
- Other options: End the CLI's listen on every non-JSON tool error (see above), which also needs a version bump. Keep the seats on after a leave (an invite back would start the agents with no action of the person). Turn the seats off on a personal archive (a restore would not open them, unlike a room restore).
- Risk: low
- Undo: Revert the commit.
- Status: open
