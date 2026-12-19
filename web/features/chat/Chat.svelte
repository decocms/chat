<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { CALL_THREAD } from "../../../shared/call";
  import { onMount } from "svelte";
  import { chatData, chatGone, chatRendered, markBoot } from "../rum/browser";
  import { SvelteSet } from "svelte/reactivity";
  import {
    createArrivals,
    createChipArrivals,
    motionAllowed,
  } from "./arrivals";
  import Message from "./Message.svelte";
  import JumpToLatest from "./JumpToLatest.svelte";
  import UnreadDivider from "./UnreadDivider.svelte";
  import CallLine from "./CallLine.svelte";
  import SystemLine from "./SystemLine.svelte";
  import ThreadCards from "../room-sidebar/ThreadCards.svelte";
  import BroadcastCard from "../broadcasts/BroadcastCard.svelte";
  import { broadcastDoneLine } from "../broadcasts/model";
  import { isGroupBook } from "../room-scope/groupBook";
  import AskLine from "./AskLine.svelte";
  import AskRun from "./AskRun.svelte";
  import {
    approvedPermission,
    askAnswer,
    askDone,
    askLines,
    composerAsks,
    heldByComposer,
  } from "../composer/asks";
  import { replyIndex } from "../chat-interactive/eligibility";
  import { rowKey, withOutbox, type OutboxItem } from "../composer/outbox";
  import { readable } from "svelte/store";
  import { optimisticReactions } from "./optimisticReactions";
  import type { ChatProps } from "../../app/chatTypes";
  import {
    ackStatuses,
    foldMessages,
    newDay,
    dayLabel,
    messageFooters,
    standaloneLines,
    systemFooter,
    threadWorkers,
    prettyModel,
    messageAuthor,
    agentOfPerson,
    answeredByReader,
  } from "./model";
  import { selectedMessages, transcriptText } from "./clipboard";
  import Button from "../../lib/studio/Button.svelte";
  import {
    AGENT_TILES,
    agentMark,
    agentProvider,
  } from "../../lib/components/agent";
  import { productionStatuses } from "./production";
  import { dismissedProds, dismissProd, prodCardShown } from "./prodDismiss";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { startedThread, THREAD_UNDO_MS } from "./threadUndo";
  import Icon from "../../lib/studio/Icon.svelte";
  import ForwardPicker from "../forward/ForwardPicker.svelte";
  import { forwardable } from "../forward/model";
  import {
    clickForward,
    forwardPicking,
    forwardSelection,
    stopForward,
  } from "../forward/selection";
  let {
    room,
    thread,
    list,
    previous,
    more = false,
    origin = null,
    replyCount = 0,
    vb,
    actions,
    onloadolder,
    live = true,
    outbox,
    rum = true,
    below,
    onlatest,
    onmention,
    unread = null,
  }: ChatProps = $props();
  const hidden = readable({ show: false, count: 0, mentions: 0 });
  const jump = $derived(below ?? hidden);
  // The row the "N mensagens não lidas" line goes over: the first one that holds the first unread message.
  const unreadAt = $derived.by(() => {
    if (!unread) return -1;
    const id = unread.id;
    return rows.findIndex((row) =>
      [row, ...(row.group ?? row.system ?? row.approvals ?? [])].some(
        (member) => member.id >= id,
      ),
    );
  });
  const none = readable<readonly OutboxItem[]>([]);
  const unsent = $derived(outbox?.items ?? none);
  let now = $state(Date.now());
  onMount(() => {
    const timer = setInterval(() => {
      now = Date.now();
    }, 30_000);
    return () => clearInterval(timer);
  });
  // Your Claude's questions: one that waits is in the composer (ComposerAsk), not here; an answered one is a compact
  // line (AskLine) that also says your answer, so the answer's own message is left out.
  // Your unsent messages (optimistic send, composer/outbox.ts) come last, dimmed, until the room's copy takes their
  // place: the same row (keyed by client_id), so it neither flickers nor pops in again.
  // Your reactions that wait on the room (optimisticReactions.ts) are drawn over its copy, so their chips move at once.
  // The replies of the room by the message they answer: read once per change, not once per row (each row's askDone).
  const replies = $derived(replyIndex(room.messages));
  const rows = $derived(
    optimisticReactions.apply(
      room.id,
      withOutbox(
        foldMessages(
          list.filter((message) => !askAnswer(room, message, replies)),
          {
            approved: (message) => approvedPermission(room, message, replies),
            held: (message) => heldByComposer(room, message, replies),
            line: askLines(room, replies),
          },
          // A reminder with a reply or a thread keeps its own row; the others fold with the system lines around them.
          standaloneLines(room),
        ),
        $unsent,
        room.me,
      ),
      room.me,
      $optimisticReactions.pending,
    ),
  );
  $effect(() => {
    optimisticReactions.sync(room.id, list, room.me);
  });
  // What you answered (a reaction, or your line after it in its thread, sending included): its purple mention and its
  // orange wait go (model.ts answeredByReader). Read from the thread's own rows, not the folded ones: your answer to
  // your Claude's question is a line of yours there too.
  const answered = $derived(
    answeredByReader(
      optimisticReactions.apply(
        room.id,
        withOutbox(list, $unsent, room.me),
        room.me,
        $optimisticReactions.pending,
      ),
      room.me,
    ),
  );
  // Browser RUM: the first messages drawn of the room the page opened on (only the first call counts), and the
  // switches of room and thread until their messages are drawn.
  // The room's own messages, not your unsent ones: an empty thread with a draft is not painted.
  $effect.pre(() => {
    if (rum) chatData(room.id, thread, list.length > 0);
  });
  $effect(() => {
    if (rows.length) markBoot("room");
    if (rum) chatRendered(room.id, thread, list.length ? rows.length : 0, live);
  });
  onMount(() => () => {
    if (rum) chatGone(room.id, thread);
  });
  // The rows that pop in: appended after the first draw of this room and thread (arrivals.ts). `settled`: their
  // motion ended, so the row is a plain row again (no clip).
  const arrivals = createArrivals(),
    settled = new SvelteSet<string | number>();
  // Rows and chips in one derived: each row's class reads it, so it runs on every change (a lazy one first ran at the
  // first reaction, and that reaction was then already "known").
  const chipArrivals = createChipArrivals();
  const arrived = $derived.by(() => {
    const key = `${room.id}:${thread}`,
      options = { motion: motionAllowed(), live };
    return {
      // An unsent row arrives as if it came right after the room's newest message when it was sent.
      rows: arrivals.see(
        key,
        rows.map((row) => ({
          id: row.outgoing ? row.outgoing.baseline + 0.5 : row.id,
          key: rowKey(row, room.me),
          group: row.group,
        })),
        options,
      ),
      chips: chipArrivals.see(key, rows, { live }),
    };
  });

  // "Encaminhar" (forward): selection mode of this thread, the messages it can pick (oldest first), and the picker.
  const selection = $derived(
    $forwardSelection?.room === room.id && $forwardSelection.thread === thread
      ? $forwardSelection
      : null,
  );
  // A compact line of your Claude's question (AskLine) is not a message to forward.
  const pickable = $derived(
    rows.filter(
      (row) =>
        !row.outgoing && forwardable(row) && !askDone(room, row, replies),
    ),
  );
  const picked = $derived(
    selection
      ? selection.ids.flatMap((id) => {
          const message =
            pickable.find((item) => item.id === id) ?? selection.messages[id];
          return message ? [message] : [];
        })
      : [],
  );
  // Another room or thread (or a room without forward) ends selection mode.
  $effect(() => {
    if ($forwardSelection && (!selection || !actions.forward)) stopForward();
  });
  onMount(() => () => {
    if ($forwardSelection?.room === room.id) stopForward();
  });
  function leaveSelection(event: KeyboardEvent) {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !selection ||
      $forwardPicking
    )
      return;
    event.preventDefault();
    stopForward();
  }
  const acks = $derived(room.acks),
    epics = $derived(room.epics);
  const statuses = $derived(ackStatuses({ acks, epics }, now));
  const footers = $derived(messageFooters(room, thread, now, statuses));
  const workers = $derived(threadWorkers(room, thread, now));
  const epic = $derived(room.epics.find((e) => e.id === thread));
  /** A sub-thread's origin is a message in its parent thread (Gui #6781): the link names that thread. */
  const originThread = $derived(
    origin && origin.thread !== "main"
      ? room.epics.find((e) => e.id === origin.thread)?.title
      : undefined,
  );
  // Work taken from here to an epic: the banner names that epic (and opens it) instead of "on this".
  const moved = $derived(
    workers[0]?.epic && workers.every((w) => w.epic?.id === workers[0].epic?.id)
      ? workers[0].epic
      : undefined,
  );
  const production = $derived(productionStatuses(room).get(thread));
  // The deploy card's × (prodDismiss.ts): hidden for this deploy, on this device; a new deploy shows it again.
  let dismissedNow = $state<ReadonlySet<string> | null>(null);
  const me = $derived(room.me);
  const dismissed = $derived(dismissedNow ?? dismissedProds(me));
  const prodShown = $derived(prodCardShown(thread, epic?.prod, dismissed));
  // "Thread criada · Desfazer" (Gimenes #4310): only in the thread that you just started from a message in main,
  // for THREAD_UNDO_MS, and only while nobody wrote in it.
  const undoable = $derived(
    !!origin &&
      replyCount === 0 &&
      $startedThread?.id === thread &&
      Date.now() - $startedThread.at < THREAD_UNDO_MS,
  );
  $effect(() => {
    const started = $startedThread;
    if (!started || started.id !== thread) return;
    const timer = setTimeout(
      () => startedThread.update((s) => (s?.id === started.id ? null : s)),
      Math.max(0, started.at + THREAD_UNDO_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  });
  async function undoThread() {
    const from = origin;
    startedThread.set(null);
    const outcome = await actions.request({ t: "epic.del", id: thread });
    if (outcome.ok && from) actions.navigate(from.id, from.thread);
  }
  // A copy that takes in more than one message's text (names, avatars, marks,
  // reactions) becomes "[time, date] name: text" lines, as WhatsApp copies
  // (Gimenes #3955), each with only the selected part of the message's text.
  // A selection in one message's text, also one that ends past it, copies only
  // the selected text. Inside one message's text and in a field, the browser
  // copies as usual.
  function copySelection(event: ClipboardEvent) {
    const selection = window.getSelection();
    if (!event.clipboardData || !selection?.rangeCount || selection.isCollapsed)
      return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        "input, textarea, [contenteditable]:not([contenteditable='false'])",
      )
    )
      return;
    const picked = selectedMessages(
      selection.getRangeAt(0),
      event.currentTarget as Element,
    );
    if (!picked) return;
    const byId = new Map(
      list
        .flatMap((m) => [m, ...(m.group ?? [])])
        .map((m) => [String(m.id), m]),
    );
    const only = picked.length === 1 ? picked[0] : null;
    const text =
      only && !only.head && only.text
        ? only.text
        : transcriptText(
            picked.flatMap((part) => {
              const m = byId.get(part.id);
              if (!m) return [];
              return [
                {
                  when: `${vb.hhmm(m.ts)}, ${new Date(m.ts).toLocaleDateString(vb.locale)}`,
                  who: messageAuthor(m, vb),
                  text: part.whole
                    ? m.text ||
                      m.files?.map((f) => f.name).join(", ") ||
                      part.text
                    : part.text,
                },
              ];
            }),
          );
    if (!text) return;
    event.clipboardData.setData("text/plain", text);
    event.preventDefault();
  }
</script>

<svelte:window onkeydown={leaveSelection} />
{#key room.id + ":" + thread}
  <!-- At the foot of the chat (Gimenes, as in WhatsApp and iMessage): with few messages the conversation is next to
       the composer and the space is above it; a new message comes in at the bottom and the others move up. When it
       fills the chat it scrolls as before. `mt-auto` in the column of the scroller (RoomLayoutFrame, data-room-chat),
       not justify-content: flex-end on the scroller, which makes the start of a long chat unreachable. The timeline is
       at least as tall as the chat and puts its rows at its own foot (justify-end inside it, which keeps the start
       reachable: it only grows), so its box does not move when older messages land above a short conversation and the
       rows at the foot stay put (Gimenes, df22340d msg 3296: a DM's CLS). -->
  <section
    data-chat-timeline
    class="mt-auto flex min-h-full shrink-0 flex-col justify-end pb-6 font-sans text-sm text-foreground"
    oncopy={copySelection}
  >
    <!-- Older messages: a quiet line, not a button that stands out (Gimenes #6064). It loads them when it comes into
         view (an IntersectionObserver in chat-viewport/surface.ts, Gimenes #6078); a click does too. -->
    <!-- One line per page of history: older messages land under it, and the next page gets a new line over them, so
         the line never moves (a moved line counts as a layout shift, msg 3296). surface.ts observes the new one. -->
    {#if more}{#key rows[0] ? rowKey(rows[0], room.me) : ""}<div
          class="flex justify-center p-2"
        >
          <button
            type="button"
            id="olderBtn"
            data-chat-older
            aria-label={vb.t("Carregar mensagens anteriores")}
            class="cursor-pointer rounded-md border-0 bg-transparent px-2 py-1 font-sans text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            onclick={onloadolder}>{vb.t("Carregando…")}</button
          >
        </div>{/key}{/if}
    {#if origin}<div
        data-chat-origin
        class="mx-3 mt-3 mb-4 rounded-surface border border-border bg-muted/30"
      >
        <Message
          message={origin}
          origin
          typing={room.typing[origin.id]}
          {vb}
          {room}
          {actions}
        />
        <!-- A broadcast's thread (shared/broadcast.ts): what it asks of whom, and its recipient's Feito/Ciente. -->
        <BroadcastCard {room} {thread} {actions} {vb} />
        <div
          class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground"
        >
          {#if undoable}<span
              data-thread-undo
              role="status"
              class="flex items-center gap-1 text-foreground"
              ><Icon icon="check-circle" size={14} />{vb.t(
                "Thread criada",
              )}<Button
                variant="link"
                size="sm"
                class="h-auto px-1"
                onclick={undoThread}>{vb.t("Desfazer")}</Button
              ></span
            >{:else}<span
              >{replyCount === 1
                ? vb.t("1 resposta")
                : vb.t("{n} respostas", { n: replyCount })}</span
            >{/if}<Button
            variant="ghost"
            size="sm"
            data-origin-id={origin.id}
            onclick={() => actions.navigate(origin!.id, origin!.thread)}
            >{origin.thread === "main" || !originThread
              ? room.book.dm || isGroupBook(room.book)
                ? vb.t("ver na conversa")
                : vb.t("ver na sala principal")
              : vb.t("ver em “{thread}”", { thread: originThread })} ↩</Button
          >
        </div>
      </div>{/if}
    {#if rows.length}{#each rows as message, i (rowKey(message, room.me))}{@const before =
          i ? rows[i - 1] : previous}{@const key = rowKey(
          message,
          room.me,
        )}{@const arriving =
          arrived.rows.has(key) && !settled.has(key)}{@const done = askDone(
          room,
          message,
          replies,
        )}<!-- Each row in a grid of one track: a row that arrives opens its height from 0
             (grid-template-rows), fades in and grows from 96%, as a new row in the user center (arrivals.ts). It is
             clipped only while it opens. -->
        <div
          data-chat-row={message.id}
          data-chat-arrive={arriving || undefined}
          class={[
            "grid grid-cols-[minmax(0,1fr)] origin-top",
            arriving && "animate-row-arrive motion-reduce:animate-none",
          ]}
          onanimationend={(event) => {
            if (event.target === event.currentTarget) settled.add(key);
          }}
        >
          <div class={["min-h-0", arriving && "overflow-hidden"]}>
            {#if i === unreadAt && unread}<UnreadDivider
                count={unread.count}
                {vb}
              />{/if}{#if newDay(before, message)}<div
                data-day-divider
                role="separator"
                class="my-3 flex items-center gap-3 px-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border"
              >
                {dayLabel(message.ts, Date.now(), vb.locale, (text) =>
                  vb.t(text),
                )}
              </div>{/if}{#if message.approvals}<AskRun
                rows={message.approvals}
                {room}
                {replies}
                {vb}
              />{:else if message.system}<!-- System lines (presence lines, chat's reminders, deploy banners and your
                   Claude's answered questions) in a row are one small centered line with the faces of the agents they
                   woke; a hover or a tap opens each line (SystemLine). -->
              <SystemLine
                lines={message.system}
                footer={systemFooter(message.system, footers)}
                {statuses}
                ask={(line) => askDone(room, line, replies)}
                {vb}
              />{#if message.system.length === 1}<!-- A line alone may have started a thread: its card stays under it. -->
                <div class="flex justify-center px-3">
                  <ThreadCards {room} messageId={message.id} {actions} {vb} />
                </div>{/if}{:else if done}<AskLine
                {message}
                {done}
                {vb}
              />{:else if message.tag === "call"}<CallLine
                {message}
                {room}
                {vb}
              />{:else if message.tag === "presence"}<!-- A moved message's trace (shared/presenceLine.ts moveText):
                   reply_to is the message, so it keeps its own line with its link. -->{#if message.text}<p
                  id={`m${message.id}`}
                  data-chat-message={message.id}
                  data-presence-line
                  data-system-row
                  class="m-0 mt-3 px-3 py-1 text-center font-sans text-xs text-muted-foreground [[data-chat-row]:has(>*>[data-system-row])+[data-chat-row]>*>&:first-child]:mt-0"
                >
                  {message.text}{#if message.reply_to}{@const moved =
                      message.reply_to}<Button
                      variant="link"
                      size="sm"
                      data-moved-message={moved}
                      class="h-auto px-1 text-xs"
                      onclick={() =>
                        actions.navigate(moved, message.reply_thread)}
                      >{vb.t("ver mensagem")}</Button
                    >{/if}
                  <time datetime={new Date(message.ts).toISOString()}
                    >{vb.hhmm(message.ts)}</time
                  >
                </p>{/if}{:else}<Message
                {message}
                previous={newDay(before, message) ||
                before?.system ||
                before?.tag === "presence" ||
                (before && askDone(room, before, replies))
                  ? undefined
                  : before}
                typing={room.typing[message.id]}
                {vb}
                {room}
                {actions}
                footer={footers.get(message.id)}
                onpick={(id, shift) => clickForward(pickable, id, shift)}
                chipMotion={arrived.chips.get(message.id)}
                quiet={message.outgoing?.status === "sending" &&
                  rows[i + 1]?.outgoing?.status === "sending"}
                answered={answered.has(message.id)}
                onretry={outbox?.retry}
                ondiscard={outbox?.discard}
              />{/if}
          </div>
        </div>{/each}
    {:else if !workers.length && !list.length && !composerAsks(room, thread).length}<p
        data-chat-empty
        class="m-0 p-6 text-center leading-6 text-muted-foreground"
      >
        {thread === "main"
          ? vb
              .t(
                "Comece a conversa. Os agents ligados nesta sala leem e respondem; o seu age com o seu OK. Ex.: <i>organiza o projeto em threads: site novo, aluguéis e domínio</i>.",
              )
              .replace(/<\/?i>/g, "")
          : thread === CALL_THREAD
            ? vb.t("Chat da call. Fica para as próximas calls desta sala.")
            : vb.t(
                "Discussão desta thread. Os agents leem as tarefas, o doc e a sala principal.",
              )}
      </p>{/if}
    {#if workers.length}<!-- Who is working here, in the agent's own color (a full block, like its tile): the agent is the
         squircle, the person it works for the small round picture on its corner. -->
      <div
        data-chat-working
        data-agent-tile={agentProvider(workers[0].kind || workers[0].who)}
        class={[
          "mx-3 mt-4 flex items-center gap-3 rounded-surface px-4 py-3",
          AGENT_TILES[agentProvider(workers[0].kind || workers[0].who)],
        ]}
      >
        <!-- One squircle per kind of agent (two Claudes are still one ✻), with the people they work for stacked on its corner.
             Not an agent's Avatar: tone on tone, a wash of the bar's own color (an agent's tile sets its own colors over the muted fill). -->
        <div class="flex shrink-0 items-end">
          <span class="flex -space-x-1.5">
            {#each [...new Set(workers.map( (w) => agentProvider(w.kind || w.who) ))].slice(0, 3) as provider (provider)}<span
                aria-hidden="true"
                data-avatar="agent"
                data-agent-kind={provider}
                class="grid size-8 place-items-center rounded-[0.625rem] bg-current/15 text-base leading-none"
                >{agentMark(provider)}</span
              >{/each}
          </span>
          <span class="-mb-1 -ml-2.5 flex -space-x-1.5"
            >{#each [...new Set(workers.map((w) => w.email))].slice(0, 4) as email (email)}<Avatar
                subject={{
                  kind: "person",
                  email,
                  version: vb.avatarVersion(email),
                }}
                size="2xs"
                data-avatar="person"
                class="shadow-[0_0_0_2px_currentColor]"
              />{/each}</span
          >
        </div>
        <p class="m-0 min-w-0 flex-1 break-words font-medium">
          {workers
            .map((w) =>
              agentOfPerson(vb, w.name || prettyModel(w.who), w.email),
            )
            .join(", ")}
          {#if moved}{vb.t(
              workers.length === 1
                ? "está trabalhando em"
                : "estão trabalhando em",
            )}
            <button
              type="button"
              data-working-epic={moved.id}
              class="cursor-pointer border-0 bg-transparent p-0 font-sans font-semibold text-inherit underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-current"
              onclick={() =>
                actions.navigateRich?.({ kind: "thread", id: moved.id })}
              >{moved.title}</button
            >{:else}{vb.t(
              workers.length === 1
                ? "está trabalhando nisso"
                : "estão trabalhando nisso",
            )}{/if}
        </p>
        <span aria-hidden="true" class="animate-spin motion-reduce:animate-none"
          >✻</span
        >
      </div>{/if}
    {#if epic?.done}<div
        data-chat-end
        class="mx-3 mt-4 space-y-1 rounded-surface border border-border p-4"
      >
        <p class="m-0 font-medium">
          ✓ {broadcastDoneLine(epic, vb.t, vb.name) ?? vb.t("Agent fez")}
        </p>
        <p class="m-0 text-xs text-muted-foreground">
          {vb.t("Escreva aqui pra continuar: ele reabre.")}
        </p>
      </div>{/if}
    {#if epic?.prod && prodShown}<div
        data-chat-production
        class="relative mx-3 mt-3 space-y-1 rounded-surface border border-border p-4"
      >
        <IconButton
          label={vb.t("Dispensar")}
          data-chat-production-dismiss
          class="absolute top-2 right-2 text-muted-foreground hover:text-foreground"
          onclick={() => {
            if (epic?.prod) dismissedNow = dismissProd(me, epic.id, epic.prod);
          }}><Icon icon="x" /></IconButton
        >
        <p class="m-0 pr-8 font-medium">
          {production === "changes"
            ? `🚀↻ ${vb.t("Uma versão está no ar · correções em andamento")}`
            : epic.prod.stage === "verified"
              ? `✓✓ ${vb.t("Verificado em prod")}`
              : `🚀 ${vb.t("No ar")}`}
        </p>
        {#if production === "changes"}<p
            class="m-0 text-xs text-muted-foreground"
          >
            {vb.t(
              "Você pediu mudanças depois desse deploy; a próxima versão ainda não subiu.",
            )}
          </p>{:else if epic.prod.stage === "verified" && epic.prod.note}<p
            class="m-0 whitespace-pre-wrap break-words text-xs text-muted-foreground"
          >
            {epic.prod.note}
          </p>{:else if epic.prod.stage !== "verified"}<p
            class="m-0 text-xs text-muted-foreground"
          >
            {vb.t("Falta o agent verificar em prod.")}
          </p>{/if}
      </div>{/if}
    {#if onlatest}<JumpToLatest
        show={$jump.show}
        count={$jump.count}
        mentions={$jump.mentions}
        {vb}
        onclick={onlatest}
        {onmention}
      />{/if}
  </section>
{/key}
<!-- The bar of selection mode is in the composer's place (RoomScene); its Encaminhar opens this picker. -->
{#if actions.forward && (selection || $forwardPicking)}<ForwardPicker
    bind:open={$forwardPicking}
    port={actions.forward}
    messages={picked}
    ranged={selection?.ranged ?? false}
    {vb}
    ondone={stopForward}
  />{/if}
