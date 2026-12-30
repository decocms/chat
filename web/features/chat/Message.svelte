<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { MESSAGE_AVATAR, MESSAGE_ROW } from "../room-shell/shape";
  import { onDestroy, tick } from "svelte";
  import { refusalText } from "../snackbar/refusals";
  import DeferredInteractiveBody from "../chat-interactive/DeferredInteractiveBody.svelte";
  import RichContent from "../rich-text/RichContent.svelte";
  import { jumboEmojiCount } from "./jumboEmoji";
  import { cn } from "../../lib/studio/utils";
  import type { RichAuthor, RichMode } from "../rich-text/types";
  import type { Room } from "../../../shared/room";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import {
    canEditMessage,
    canStartThread,
    threadFrom,
    startsThread,
    continues,
    issueParts,
    messageKind,
    messageAuthor,
    isBot,
    mentionAuthor,
    mentionsReader,
    quoteSnippet,
    newThreadId,
    reminderParts,
    deployParts,
    threadTitle,
    type MessageFooter as Footer,
    type MessageStatus,
  } from "./model";
  import { messageById } from "../../../shared/replica/privacy";
  import { isCallNote } from "../../../shared/call";
  import {
    CHANNEL_NAME,
    isChatChannelId,
    isChatNotice,
    isSmartInboxId,
  } from "../../../shared/dm";
  import { channelBotId } from "../../../shared/channelBot";
  import { sentViaText } from "../../../shared/sentVia";
  import {
    AGENT_NAMES,
    agentProvider,
    agentVia,
  } from "../../lib/components/agent";
  import { briefOf } from "../../../shared/inboxBrief";
  import Badge from "../../lib/studio/Badge.svelte";
  import { botAvatarUrl } from "../../../shared/avatar";
  import { agentPictureOf } from "../../lib/components/avatar";
  import BotTag from "../hooks/BotTag.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import MessageActions from "./MessageActions.svelte";
  import MessageEditor from "./MessageEditor.svelte";
  import MessageFold from "./MessageFold.svelte";
  import { editingMessage } from "./editing";
  import { pinnedToolbar } from "./toolbarPin";
  import MessageFooter from "./MessageFooter.svelte";
  import MessageReactions from "./MessageReactions.svelte";
  import Attachments from "./Attachments.svelte";
  import MessageApp from "./MessageApp.svelte";
  import { messageAppKey, messageAppParts } from "./messageApps";
  import VoiceMessage from "../voice/VoiceMessage.svelte";
  import TweetCard from "../link-preview/TweetCard.svelte";
  import { tweetIds } from "../link-preview/tweets";
  import ThreadCards from "../room-sidebar/ThreadCards.svelte";
  import { startedThread } from "./threadUndo";
  import { classify } from "../optimistic";
  import { swipeMessage } from "./swipe";
  import CardPopover from "../profile/CardPopover.svelte";
  import Checkbox from "../../lib/studio/Checkbox.svelte";
  import { forwardSelection, startForward } from "../forward/selection";
  import { forwardable } from "../forward/model";
  import type { ChipMotion } from "./arrivals";
  import { SvelteSet } from "svelte/reactivity";
  let {
    message: m,
    previous,
    origin = false,
    typing,
    vb,
    room,
    actions,
    footer,
    line = false,
    fresh,
    onpick,
    chipMotion,
    onretry,
    ondiscard,
    quiet = false,
    answered = false,
    still = false,
    liveApps,
  }: {
    message: ChatMessage;
    previous?: ChatMessage;
    origin?: boolean;
    typing?: string;
    vb: ChatBridge;
    room: Room;
    actions: ChatActions;
    footer?: Footer;
    /** It has the 24px line under it, also while nothing is on it (presenceLine.ts). */
    line?: boolean;
    /** The faces on it that came after the first draw (MessageFooter). */
    fresh?: (face: string) => boolean;
    /** Selection mode of "Encaminhar": a click (Shift for a range) or a tap on this message. */
    onpick?: (id: number, shift: boolean) => void;
    /** The reaction chips that pop in or whose count moves, by emoji (Chat.svelte, arrivals.ts). */
    chipMotion?: ReadonlyMap<string, ChipMotion>;
    /** An unsent message of yours that failed (m.outgoing): send it again with the same client_id, or remove it. */
    onretry?: (clientId: string) => void;
    ondiscard?: (clientId: string) => void;
    /** An unsent message right before another one that is sending: only the last says "enviando…". */
    quiet?: boolean;
    /** You reacted to it or wrote after it in its thread (model.ts answeredByReader): its purple mention and its
     *  orange wait go, at once and for good. */
    answered?: boolean;
    /** A message drawn outside a room (the welcome's guide, web/features/welcome): the same look, no actions. */
    still?: boolean;
    /** The chat's apps that open by themselves (messageApps.ts liveMessageApps); the others wait for a click. */
    liveApps?: ReadonlySet<string>;
  } = $props();
  // An app on a line of its own (a doc marker) is drawn in place, where the room's apps can run (actions.apps).
  const appParts = $derived(
    actions.apps && m.text && !m.deleted ? messageAppParts(m.text) : null,
  );
  // Your message before the room's copy of it (optimistic send, composer/outbox.ts): dimmed while it goes, "Não
  // enviada" when it failed, both on its line. It has no actions or reactions: it is not in the room yet.
  const outgoing = $derived(m.outgoing);
  /** Its sound, if it was recorded in the composer: the player takes the place of the file, and its text is the
   *  transcript. */
  const spoken = $derived(
    m.deleted ? undefined : m.files?.find((file) => file.voice),
  );
  /** A failed send's known refusal (refusals.ts), the hint of its "Não enviada"; never the server's text. */
  const refused = $derived(refusalText(m.outgoing?.error));
  // Selection mode (forward, like WhatsApp): a column of checkboxes at the left, the message moves to the right, and a
  // click anywhere on the message picks it. Links, files and buttons in it do nothing meanwhile.
  const selecting = $derived(
    !origin &&
      !outgoing &&
      $forwardSelection?.room === room.id &&
      $forwardSelection.thread === m.thread,
  );
  const pickable = $derived(selecting && forwardable(m));
  const picked = $derived(pickable && !!$forwardSelection?.ids.includes(m.id));
  function pickClick(event: MouseEvent) {
    if (!selecting) return;
    event.preventDefault();
    event.stopPropagation();
    if (pickable) onpick?.(m.id, event.shiftKey);
  }
  let actionController = $state<
    { copy: (link?: boolean) => Promise<void> } | undefined
  >();
  // The hover toolbar (8 reactions, reply, copy, link, each with a tooltip) was most of the time to show a room:
  // about 200 of 300 ms for 60 messages. It mounts on the first pointer or focus in the message.
  let toolbar = $state(false),
    article = $state<HTMLElement>(),
    // The phone's actions sheet (Gimenes #4402): a long press on the message opens it.
    sheet = $state(false);
  // "Criar thread" (Gimenes #4310): one click makes the thread and opens it. No title step: the title is the start
  // of the message (rename it later). A thread from a message in main offers "Desfazer" for a few seconds.
  let threadBusy = false,
    threadError = $state("");
  const threadable = $derived(!origin && !outgoing && canStartThread(room, m));
  // A message with a thread offers "Abrir thread" instead (Gimenes #5068).
  const hasThread = $derived(
    origin || outgoing ? undefined : threadFrom(room, m),
  );
  const editable = $derived(!origin && !outgoing && canEditMessage(room, m));
  // Edited in place (like Discord): the text is a box until Enter or Esc; no toolbar meanwhile.
  const editing = $derived(
    editable &&
      $editingMessage?.room === room.id &&
      $editingMessage.id === m.id,
  );
  async function startThread() {
    if (threadBusy) return;
    threadBusy = true;
    threadError = "";
    // One id per click: a retry of the same create (a lost answer) does not make a second thread.
    const id = newThreadId();
    const title =
      threadTitle(m.text ?? "") ||
      threadTitle(quoteSnippet(m, vb, vb.t("votação"))) ||
      vb.t("Thread");
    // Optimistic (root-room/session.ts): the room draws the thread as soon as the request goes, so it opens now, not
    // after the server's answer. A refused create takes it away again and brings you back to this message
    // (room-scope/controller.ts request).
    const outcome = actions.request({
      t: "epic",
      title,
      from: m.id,
      id,
    });
    actions.openThread?.(id);
    const answer = await outcome;
    threadBusy = false;
    if (classify(answer) === "refused") {
      threadError = vb.t("Não deu para criar a thread.");
      return;
    }
    // From inside a thread the server also writes a line in main, and an undo would leave it there: no undo.
    if (answer.ok)
      startedThread.set(m.thread === "main" ? { id, at: Date.now() } : null);
  }
  /** "Pedir de novo" (Pamela, thread 3a2c316c): a reply to your request that mentions the agent that stopped on it.
   *  A reply to your own agent wakes it (chat#969); the footer reads the reply as a try (model.ts resumeStatuses). */
  async function askAgain(status: MessageStatus) {
    if (!status.resume) return false;
    const answer = await actions.request({
      t: "msg",
      thread: m.thread,
      text: vb.t("@{agent} retoma isto?", { agent: status.resume.tag }),
      // A run has one line, at its end: the request can be a message before this one.
      reply_to: status.on?.id ?? m.id,
      client_id: crypto.randomUUID(),
      sent_via: "web",
    });
    return classify(answer) !== "refused";
  }
  // Also while the message is still sending: the bar renders only once the room has it (below), and the room's copy
  // keeps this element, so a mouse that came in while it was sending gets no second pointerenter.
  function showToolbar() {
    toolbar = true;
  }
  /** Keyboard and screen readers: one cheap stop stands for the toolbar. Focus or a click mounts it and moves
   * focus into it: to its last button when focus came backwards (Shift+Tab) from after the message. */
  async function enterToolbar(event: FocusEvent | MouseEvent) {
    const from =
      "relatedTarget" in event ? (event.relatedTarget as Node | null) : null;
    const backwards =
      !!from &&
      !!article &&
      !article.contains(from) &&
      // 4 = Node.DOCUMENT_POSITION_FOLLOWING: focus came from an element after this message.
      !!(article.compareDocumentPosition(from) & 4);
    showToolbar();
    await tick();
    if (!active) return;
    const buttons = article?.querySelectorAll<HTMLElement>(
      "[data-message-toolbar] button",
    );
    (backwards ? buttons?.[buttons.length - 1] : buttons?.[0])?.focus();
  }
  // A click on the message pins its toolbar (toolbarPin.ts), so the mouse can leave the message on its way to it.
  const pinned = $derived(
    $pinnedToolbar?.room === room.id && $pinnedToolbar.id === m.id,
  );
  function pin(event: MouseEvent) {
    // A touch has the long-press sheet, not the bar; Enter/Space on a button (detail 0) has focus-visible.
    if (event.detail === 0 || (event as PointerEvent).pointerType === "touch")
      return;
    if (origin || outgoing || still || selecting || editing) return;
    showToolbar();
    pinnedToolbar.set({ room: room.id, id: m.id });
  }
  function unpin() {
    if ($pinnedToolbar?.room === room.id && $pinnedToolbar.id === m.id)
      pinnedToolbar.set(null);
  }
  $effect(() => {
    if (!pinned) return;
    // The bar's emoji picker and ⋯ menu render in a portal, outside the article: while one is open (its trigger in the
    // bar says data-state=open), a press is taken as in it, as the desktop counts them part of the bar.
    const press = (event: PointerEvent) => {
      if (article?.contains(event.target as Node)) return;
      if (article?.querySelector('[data-message-toolbar] [data-state="open"]'))
        return;
      unpin();
    };
    // Capture: a bar button's tooltip takes Esc for itself. The click that pinned left focus in the message, and a key
    // makes it focus-visible (which shows the bar too), so Esc lets go of that as well.
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      unpin();
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && article?.contains(focused))
        focused.blur();
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key, true);
    };
  });
  let active = true;
  onDestroy(() => {
    active = false;
    unpin();
  });
  // A wait on you (the orange row) goes once you answered it, like a mention (answeredByReader): at once, before the
  // server's copy of your waits drops it (src/book.ts reactedHere, answeredHere).
  const waiting = $derived(!answered && vb.waiting(m.id));
  const fireHot = $derived(
    !origin &&
      m.kind === "agent" &&
      m.author === room.me &&
      actions.fireCard?.id === m.id &&
      actions.fireCard.hot,
  );
  let attention = $state(false),
    flash = $state(false);
  $effect(() => {
    if (!waiting) {
      attention = false;
      return;
    }
    attention = true;
    const timer = setTimeout(() => {
      attention = false;
    }, 1800);
    return () => clearTimeout(timer);
  });
  function highlight(node: HTMLElement) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      if (timer) clearTimeout(timer);
      flash = true;
      timer = setTimeout(() => {
        flash = false;
      }, 1800);
    };
    node.addEventListener("vb:message-highlight", show);
    return {
      destroy() {
        node.removeEventListener("vb:message-highlight", show);
        if (timer) clearTimeout(timer);
      },
    };
  }
  // A reply always opens with its own header (and the quote line above it), like Discord.
  const continuous = $derived(continues(previous, m));
  const kind = $derived(messageKind(m));
  // Reactions go on people's and agents' messages, not on chat notices, issues or reminders.
  const reactable = $derived(
    !origin && kind !== "issue" && kind !== "notice" && kind !== "reminder",
  );
  // A chip whose last reaction just left stays until it folds away (MessageReactions), and its row with it.
  const left = new SvelteSet<string>();
  const reacted = $derived(
    Object.values(m.reactions ?? {}).some((who) => who.length) ||
      [...(chipMotion ?? [])].some(
        ([emoji, move]) => move.gone && !left.has(`${emoji}:${move.seq}`),
      ),
  );
  // Only the faces of who saw it (and the agents that passed) under the message: no chips, no "doing / done" line.
  // They sit under the message, right-aligned, in the gap to the next message, instead of taking a row (Valls).
  const facesOnly = $derived(
    !origin &&
      !editing &&
      !reacted &&
      !!footer &&
      !footer.statuses.length &&
      footer.readers.length + footer.passed.length > 0,
  );
  const quote = $derived(
    m.reply_to ? messageById(room, m.reply_to) : undefined,
  );
  const timestamp = $derived(
    vb.dateTime?.(m.ts) ?? new Date(m.ts).toLocaleString(),
  );
  // "· via Decochat for iOS" after the time, when the message has its app (its author showed it when it was sent: the
  // setting now does not hide it). An agent's model joins it when the name above does not already show it.
  const sentVia = $derived.by(() => {
    const app = sentViaText(
      m.sent_via,
      m.kind === "agent" && m.agent_name ? m.via : null,
    );
    return app ? vb.t("via {app}", { app }) : null;
  });
  const group = $derived(m.group || [m]);
  // Only emoji (1–3), nothing attached: drawn big, like Slack's and WhatsApp's. Sized from the first paint, so it never
  // shifts: one emoji well above the body, two or three a step smaller (text-2xl/xl; phones, whose body is bigger, a step up).
  const jumbo = $derived(
    m.files?.length || m.card || m.choices || m.poll
      ? 0
      : jumboEmojiCount(m.text || ""),
  );
  const reminder = $derived(reminderParts(m));
  const deploy = $derived(deployParts(m));
  // Reminders, issues, deploy banners and notices are one small line that opens on a click (Gui #6969): no avatar,
  // no name, smaller than what people say, and a run of them stacks tight.
  const compact = $derived(kind !== "regular");
  // A message that @mentions you keeps a tinted row (Bahia, 10/12): the line that called you stands out in a busy thread,
  // until you answer it: a reaction, or a line of yours after it in its thread (answeredByReader), the same rule as the
  // orange of a wait. A wait on you has its own warning row, which wins.
  const mentionsMe = $derived(
    !origin &&
      !outgoing &&
      !compact &&
      !waiting &&
      !answered &&
      mentionsReader(m, room),
  );
  // One line, cut with an ellipsis; the whole line opens it. Its icon is the row's mark, at the avatar's place.
  const SUMMARY =
    "block cursor-pointer list-none truncate rounded-control leading-5 max-md:leading-6 [&::-webkit-details-marker]:hidden [&_b]:font-medium [&_b]:text-foreground pointer-fine:hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";
  const NOTICE_ICON = {
    reminder: "bell-01",
    issue: "alert-triangle",
    deploy: "rocket-01",
    notice: "stars-01",
  } as const;
  // An agent's card usually comes with its title again as the message text (the fallback for notifications):
  // when the text is one line whose words are all in the card's title, the card alone says it.
  const words = (text: string) =>
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);
  // chat's summary of the day in your smart Inbox (SmartBrief): it draws its own greeting, with the counts of now. No
  // label by the name: chat's name and the time say whose it is (Pamela).
  const briefMessage = $derived(
    m.author === "ai" && !!actions.inboxBrief && !!briefOf(m.card),
  );
  const echoesCard = $derived.by(() => {
    let title = "";
    try {
      // Only the root's title: the card itself is parsed (and checked) where it's drawn, in the deferred body.
      const raw = m.card ? (JSON.parse(m.card) as unknown) : null;
      if (
        raw &&
        typeof raw === "object" &&
        "root" in raw &&
        "elements" in raw
      ) {
        const { root, elements } = raw as {
          root: unknown;
          elements: Record<string, { props?: { title?: unknown } } | undefined>;
        };
        const value =
          typeof root === "string" ? elements?.[root]?.props?.title : undefined;
        if (typeof value === "string") title = value;
      }
    } catch {
      title = "";
    }
    if (!title || !m.text || m.text.includes("\n")) return false;
    const inTitle = new Set(words(title));
    const said = words(m.text);
    return said.length > 0 && said.every((word) => inTitle.has(word));
  });
  const channel = $derived(isChatChannelId(room.id));
  /** In the Inbox ("chat", the smart Inbox): chat's copy of a notice of the chat channel is an "Aviso oficial"; chat's
   *  other lines there (the summary of the day) are the person's own, "só você vê" (mock chat-inbox-v3). */
  const chatMark = $derived(
    isSmartInboxId(room.id) && m.author === "ai" && !isCallNote(m)
      ? isChatNotice(m)
        ? ("notice" as const)
        : ("private" as const)
      : null,
  );
  const author = (message: ChatMessage) =>
    channel && message.author === "ai"
      ? CHANNEL_NAME
      : messageAuthor(message, vb);
  /** An agent's message opens the agent's own card (older messages, with no @name, their person's). */
  const agentCard = $derived(
    m.kind === "agent" && m.agent_name
      ? { name: m.agent_name, kind: agentVia(m) }
      : undefined,
  );
  /** A bot's message opens the bot's own card: its name, its picture and, for a channel bot, who made it. */
  const botCard = $derived(
    isBot(m) ? { name: author(m), kind: agentVia(m) } : undefined,
  );
  const botInfo = () => {
    const bot = channelBotId(m.author);
    return bot
      ? async () => {
          const { createBotsApi } = await import("../hooks/botsApi");
          const { botInfoOf } = await import("../profile/botInfo");
          return botInfoOf(await createBotsApi(room.id).list(), bot);
        }
      : null;
  };
  /** An agent's own picture, when the room's roster says it has one. */
  const agentPicture = (message: ChatMessage) =>
    agentPictureOf(room.id, message.agent_id, vb.agentsById);
  // A person's message: their `@claude` is their own agent, a chip that names it as messageAuthor does.
  const speaker = $derived(mentionAuthor(m, vb));
  const day = (ts: number) =>
    new Date(ts).toDateString() === new Date().toDateString()
      ? vb.hhmm(ts)
      : `${new Date(ts).toLocaleDateString(vb.locale, { day: "numeric", month: "short" })} ${vb.hhmm(ts)}`;
</script>

{#snippet rich(
  text: string,
  mode: RichMode = "markdown",
  author?: RichAuthor,
)}<RichContent
    {text}
    {mode}
    {author}
    {room}
    {actions}
    names={vb.knownNames}
    pageUrl={vb.pageUrl}
    fileLabel={vb.t("arquivo")}
    t={vb.t}
  />{/snippet}
<!-- A line of the call itself (shared/call.ts isCallNote): a phone, as the call's line in the chat (CallLine), not
     the chat icon. -->
{#snippet callMark(box: string, px: number)}<span
    aria-hidden="true"
    data-call-note-avatar
    class={cn(
      "inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground",
      box,
    )}><Icon icon="phone" size={px} /></span
  >{/snippet}
<!-- Unsent and failed: on the message's line, in place of "enviando…". -->
{#snippet failed()}<p
    data-outgoing-status="failed"
    role="alert"
    class="m-0 flex min-h-6 flex-wrap items-center gap-x-1 text-xs"
  >
    <!-- The row stays "Não enviada" (the warnings standard); a known refusal's sentence is its hint (refusals.ts). -->
    <span
      class="flex items-center gap-1 text-destructive-text"
      title={refused ? vb.t(refused) : undefined}
      data-outgoing-reason={refused ? "known" : undefined}
      ><Icon icon="alert-circle" size={12} />{vb.t("Não enviada")}</span
    ><Button
      variant="link"
      size="sm"
      data-outgoing-retry
      class="h-auto px-1 text-xs"
      onclick={() => onretry?.(outgoing!.clientId)}
      >{vb.t("Tentar de novo")}</Button
    ><Button
      variant="link"
      size="sm"
      data-outgoing-discard
      class="h-auto px-1 text-xs text-muted-foreground"
      onclick={() => ondiscard?.(outgoing!.clientId)}>{vb.t("Apagar")}</Button
    >
  </p>{/snippet}
<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_click_events_have_key_events: a click pins the hover toolbar for the mouse; the keyboard reaches it through the "Ações desta mensagem" stop -->
<article
  id={origin || outgoing ? undefined : `m${m.id}`}
  data-chat-message={outgoing ? undefined : m.id}
  data-outgoing={outgoing?.status}
  data-message-kind={kind}
  data-continuous={continuous || undefined}
  data-fire-hot={fireHot}
  data-waiting={waiting}
  data-mentions-me={mentionsMe || undefined}
  data-editing={editing || undefined}
  use:highlight
  use:swipeMessage={{
    enabled: !origin && !outgoing && !editing && !selecting,
    reply: () => {
      if (active && !channel) actions.reply(m.id);
    },
    hold: () => {
      if (!active) return;
      showToolbar();
      void tick().then(() => {
        if (active) sheet = true;
      });
    },
  }}
  bind:this={article}
  data-forward-pick={pickable ? (picked ? "on" : "off") : undefined}
  onpointerenter={selecting || still ? undefined : showToolbar}
  onfocusin={selecting || still ? undefined : showToolbar}
  onclickcapture={pickClick}
  onclick={pin}
  class={[
    // Spacing is the layout's, not the rows': a new group (avatar and name) always starts 24px (mt-5 + pt-1) below the
    // previous message's last line, its text or choices, or the row of reaction chips under it. 24px, one line of
    // text: the middle of the 8px a message with nothing under it had and the 36px one with the faces row had (Valls
    // liked that one more). A follow-up in a run has no gap at all (pt-0): its first line comes one line height after
    // the last line of the message before it, like a new line of the same message (Gimenes).
    compact
      ? "group relative rounded-control py-0.5 pr-3 font-sans text-xs text-muted-foreground max-md:text-sm transition-[color,background-color,padding-left] duration-150 motion-reduce:transition-none pointer-fine:hover:bg-accent/55"
      : continuous
        ? "group relative rounded-control pt-0 pr-3 pb-0 font-sans text-[0.875rem] text-foreground max-md:text-[1.0625rem] transition-[color,background-color,padding-left] duration-150 motion-reduce:transition-none pointer-fine:hover:bg-accent/55"
        : "group relative mt-5 rounded-control pt-1 pr-3 pb-0 font-sans text-[0.875rem] text-foreground max-md:text-[1.0625rem] transition-[color,background-color,padding-left] duration-150 motion-reduce:transition-none pointer-fine:hover:bg-accent/55",
    // A body that ends in a block (an agent's choices, a card, a poll) with no reaction row under it keeps 8px (pb-2)
    // below the block. Without it the next follow-up's text touched the buttons, like one more line of them (Pamela,
    // deco.chat acd72dc6). With a reaction row the row's own mt-2 is the gap. Text under text stays tight.
    !compact &&
      "[&:not(:has([data-reaction-row])):has([data-message-fold-content]>[data-interactive-state]:last-child)]:pb-2",
    // The checkbox column: 32px more at the left while selection mode is on.
    selecting ? "pl-11 select-none" : "pl-3",
    pickable ? "cursor-pointer" : "",
    // A long press opens the actions sheet, so on a touch screen it does not also select text (the sheet copies).
    origin || editing
      ? ""
      : "pointer-coarse:select-none [-webkit-touch-callout:none]",
    waiting ? "border-l-2 border-warning bg-warning/10" : "",
    mentionsMe ? "border-l-2 border-brand-purple bg-brand-purple/10" : "",
    attention ? "animate-pulse motion-reduce:animate-none" : "",
    flash || sheet || picked ? "bg-accent" : "",
    // While its text is a box, the message looks selected exactly like on hover, even with the mouse elsewhere.
    editing || pinned ? "bg-accent/55" : "",
    !selecting &&
      "[&:has([data-message-fold-toggle])_[data-message-head]]:cursor-pointer [&:has([data-message-fold-toggle])_[data-message-fold]]:cursor-pointer",
    // Unsent: the quote line and the row fade while it goes; the room's copy (the same row) fades them back in. Not
    // its line (the faces of your run are on it), the swipe icon or the hover bar.
    "[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:transition-opacity [&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:duration-200 motion-reduce:[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:transition-none",
    outgoing?.status === "sending" &&
      "[&_:is([data-quote],[data-message-avatar],[data-message-body]>:not([data-reaction-row]))]:opacity-55",
    fireHot
      ? "after:pointer-events-none after:absolute after:inset-0 after:animate-pulse after:rounded-surface after:ring-2 after:ring-warning motion-reduce:after:animate-none"
      : "",
  ]}
>
  <!-- What letting go of a swipe does (Gui #2668): the reply icon comes out past the message's left edge as it slides,
       grows, and turns darker where letting go replies: gray, like WhatsApp (Gimenes #4533, #4549). The rest is in the sheet a long press
       opens (Gimenes #4440). -->
  <span
    aria-hidden="true"
    class="pointer-events-none absolute top-1/2 right-[calc(100%+8px)] grid size-8 -translate-y-1/2 scale-50 place-items-center rounded-full bg-muted text-muted-foreground opacity-0 transition-[opacity,scale,background-color,color] duration-150 ease-out in-data-[swipe=reply]:scale-100 in-data-[swipe=reply]:text-foreground in-data-[swipe=reply]:opacity-100 in-data-[swipe=tracking]:scale-75 in-data-[swipe=tracking]:opacity-70 motion-reduce:transition-none"
    ><Icon icon="reverse-left" size={16} /></span
  >
  {#if m.reply_to}<!-- The message it answers, one line above the header (like Discord): a spine from the avatar
       curls up into a small picture, the author and the start of their message; a click jumps there. -->
    <button
      type="button"
      data-quote={m.reply_to}
      title={vb.t("Ver a mensagem respondida")}
      class="group/quote relative mb-1 flex h-[22px] w-full min-w-0 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 pl-14 text-left font-sans text-sm leading-[18px] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onclick={() => {
        if (active)
          actions.navigate(m.reply_to!, quote?.thread ?? m.reply_thread);
      }}
    >
      <span
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 -bottom-1 left-[19px] w-[29px] rounded-tl-md border-t-2 border-l-2 border-solid border-r-0 border-b-0 border-muted-foreground/35"
      ></span>
      {#if quote}{#if isCallNote(quote)}{@render callMark(
            "size-4",
            10,
          )}{:else if quote.author === "ai"}<Avatar
            subject={{ kind: "chat" }}
            size="2xs"
          />{:else if isBot(quote)}<Avatar
            subject={{ kind: "bot", picture: botAvatarUrl(room.id, quote) }}
            size="base"
            class="size-4 rounded"
          />{:else if quote.kind === "agent" && agentPicture(quote)}<Avatar
            subject={{
              kind: "agent",
              via: agentVia(quote),
              picture: agentPicture(quote),
            }}
            size="2xs"
          />{:else}<Avatar
            subject={{
              kind: "person",
              email: quote.author,
              version: vb.avatarVersion(quote.author),
            }}
            size="2xs"
            class="shrink-0"
          />{/if}<span
          class={[
            "shrink-0 font-medium",
            quote.kind === "agent"
              ? AGENT_NAMES[agentProvider(agentVia(quote))]
              : "text-foreground/80",
          ]}>{isCallNote(quote) ? "" : "@"}{author(quote)}</span
        ><span class="min-w-0 truncate group-hover/quote:text-foreground"
          >{quoteSnippet(quote, vb, vb.t("votação"))}</span
        >{:else}<span class="truncate italic">{vb.t("mensagem anterior")}</span
        >{/if}
    </button>{/if}
  <!-- The row's shape is shared with the room's loading state (room-shell/shape.ts). -->
  <div data-message-row class={[MESSAGE_ROW, selecting && "relative"]}>
    {#if pickable}<!-- The click is the message's (pickClick, in the capture phase): the box only shows the state. -->
      <Checkbox
        checked={picked}
        aria-label={vb.t("Selecionar mensagem")}
        data-forward-check={m.id}
        class={[
          "absolute -left-8 animate-in [--tw-enter-opacity:0] duration-150 motion-reduce:animate-none",
          continuous ? "top-1" : "top-3",
        ].join(" ")}
      />{/if}
    <div data-message-avatar class={MESSAGE_AVATAR}>
      {#if kind !== "regular"}<span
          aria-hidden="true"
          class="flex h-5 justify-end text-muted-foreground max-md:h-6"
          ><Icon icon={NOTICE_ICON[kind]} size={14} /></span
        >{:else if !continuous}{#if isCallNote(m)}{@render callMark(
            "size-10",
            16,
          )}{:else if m.author === "ai"}<CardPopover
            email="ai"
            label="chat"
            class="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            ><Avatar subject={{ kind: "chat" }} size="base" /></CardPopover
          >{:else if isBot(m)}<!-- A webhook or a channel bot is a system, not a person's agent: a plain tile, no person in the
               corner. A click opens the bot's own card, as one on its @mention does (Gimenes #12343). -->
          <CardPopover
            email={m.author}
            agent={botCard}
            picture={botAvatarUrl(room.id, m)}
            botInfo={botInfo()}
            lang={vb.locale?.startsWith("en") ? "en" : "pt"}
            label={author(m)}
            class="inline-flex rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            ><Avatar
              subject={{ kind: "bot", picture: botAvatarUrl(room.id, m) }}
              size="base"
              data-avatar="webhook"
            /></CardPopover
          >{:else if m.kind === "agent"}<!-- As in the classic app: the agent's tile, with the person it speaks for in the corner. -->
          <CardPopover
            email={m.author}
            agent={agentCard}
            lang={vb.locale?.startsWith("en") ? "en" : "pt"}
            ondm={actions.openPerson}
            label={author(m)}
            class="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-ring"
            ><div class="relative size-10" title={author(m)}>
              <Avatar
                subject={{
                  kind: "agent",
                  via: agentVia(m),
                  picture: agentPicture(m),
                }}
                size="base"
                tint
                class="text-lg"
              /><Avatar
                subject={{
                  kind: "person",
                  email: m.author,
                  version: vb.avatarVersion(m.author),
                }}
                size="xs"
                data-avatar="person"
                class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
              />
            </div></CardPopover
          >{:else}<CardPopover
            email={m.author}
            lang={vb.locale?.startsWith("en") ? "en" : "pt"}
            ondm={actions.openPerson}
            label={author(m)}
            class="inline-flex rounded-full focus-visible:outline-2 focus-visible:outline-ring"
            ><Avatar
              subject={{
                kind: "person",
                email: m.author,
                version: vb.avatarVersion(m.author),
              }}
              size="base"
              data-avatar="person"
            /></CardPopover
          >{/if}{:else}<!-- No room for the app in this column: it goes in the time's tooltip. --><time
          title={sentVia ? `${timestamp} · ${sentVia}` : timestamp}
          class="-mx-3 block text-center text-xs leading-6 whitespace-nowrap text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
          >{vb.hhmm(m.ts)}</time
        >{/if}
    </div>
    <!-- The row under the message (chips on the left, faces on the right, on one middle line) is one 24px line right
         under the text, like one more line of it: it takes its own place, so the faces never sit on the next message
         (Gimenes). -->
    <div
      data-message-body
      class={[
        "min-w-0 flex-1 space-y-1",
        // The block above the row under the message keeps no bottom margin (space-y): the chips and the faces hug the
        // text they belong to, and the gap comes after them (Gimenes).
        "[&>:has(+[data-reaction-row])]:mb-0",
      ]}
    >
      {#if !continuous && !compact}<div
          data-message-head
          class="-mb-0.5 flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-muted-foreground max-md:text-sm"
        >
          {#snippet name()}<span
              data-message-author
              class={[
                // The name is as big as the message under it; only the weight differs.
                "text-[0.875rem] leading-5 font-semibold max-md:text-[1.0625rem] max-md:leading-6",
                m.kind === "agent" && !isBot(m)
                  ? AGENT_NAMES[agentProvider(agentVia(m))]
                  : "text-foreground",
              ]}>{author(m)}</span
            >{/snippet}{#if isCallNote(m)}{@render name()}{:else if m.author === "ai"}<CardPopover
              email="ai">{@render name()}</CardPopover
            >{:else if isBot(m)}<CardPopover
              email={m.author}
              agent={botCard}
              picture={botAvatarUrl(room.id, m)}
              botInfo={botInfo()}
              lang={vb.locale?.startsWith("en") ? "en" : "pt"}
              >{@render name()}</CardPopover
            >{:else}<!-- A click on the name opens the same card as one on the avatar (Gimenes). --><CardPopover
              email={m.author}
              agent={agentCard}
              lang={vb.locale?.startsWith("en") ? "en" : "pt"}
              ondm={actions.openPerson}>{@render name()}</CardPopover
            >{/if}<!-- No "agent" pill: the agent's name and color already say it (Gimenes #4264). -->{#if isBot(m)}<BotTag
              label={vb.t("Mensagem enviada por um bot")}
            />{/if}{#if m.tag === "done"}<Badge
              size="sm"
              class="select-none"
              variant="success">{vb.t("entregue")}</Badge
            >{/if}{#if m.kind === "transcript"}<!-- Said aloud in the call (the live transcript), not typed. --><Badge
              size="sm"
              class="select-none"
              variant="muted"
              data-transcript-mark
              ><Icon icon="microphone-01" size={12} />{vb.t(
                "transcrição",
              )}</Badge
            >{/if}<time title={timestamp}>{vb.hhmm(m.ts)}</time
          >{#if chatMark === "notice"}<Badge
              size="sm"
              class="select-none"
              variant="lime"
              data-chat-notice
              ><Icon icon="bell-01" size={12} />{vb.t("Aviso oficial")}</Badge
            >{:else if chatMark === "private"}<Badge
              size="sm"
              class="select-none"
              variant="muted"
              data-chat-private
              ><Icon icon="lock-01" size={12} />{vb.t("só você vê")}</Badge
            >{/if}{#if sentVia}<!-- Next to the time, and cut when that line is too short (whole in its tooltip). On a phone it is
               its own line under the name, without the dot: next to the time, an agent's app and model did not fit at
               390 px and wrapped with the dot first. --><span
              data-sent-via
              title={sentVia}
              class="-ml-1 min-w-0 grow basis-0 truncate select-none max-md:ml-0 max-md:basis-full"
              ><span class="max-md:hidden">·</span> {sentVia}</span
            >{/if}
        </div>{/if}
      {#if kind === "regular"}
        <MessageFold
          {article}
          {selecting}
          enabled={!editing &&
            !m.deleted &&
            !spoken &&
            !briefMessage &&
            !appParts &&
            !!(m.text || m.files?.length || m.card || m.choices || m.poll)}
          t={vb.t}
        >
          {#if m.deleted}<p
              data-message-deleted
              class="m-0 text-muted-foreground italic"
            >
              {vb.t("Mensagem apagada")}
            </p>
          {:else if spoken?.voice}
            {#snippet transcript()}{@render rich(
                m.text,
                "human",
                speaker,
              )}{/snippet}
            <VoiceMessage
              file={spoken}
              voice={spoken.voice}
              roomId={room.id}
              who={vb.name(m.author)}
              mine={m.author === room.me}
              clientId={outgoing?.clientId}
              transcribing={outgoing?.transcribing}
              transcript={m.text && !editing ? transcript : undefined}
              {editing}
              {vb}
            />
            {#if editing}<MessageEditor
                message={m}
                {actions}
                {vb}
                {room}
              />{/if}
          {:else if !m.text && (typing || (m.author === "ai" && !m.poll))}<p
              data-message-typing
              role="status"
              class="m-0 text-muted-foreground"
            >
              {typing
                ? vb.typingNote?.(m.id) ||
                  vb.t("pensando ({mode})", {
                    mode: vb.typingLabel?.(typing) ?? typing,
                  })
                : vb.t("pensando…")}{typing ? "…" : ""}
            </p>
          {:else if editing}<MessageEditor message={m} {actions} {vb} {room} />
          {:else if m.text && jumbo}<p
              data-jumbo-emoji={jumbo}
              class={cn(
                "m-0 font-sans tracking-normal whitespace-pre-wrap",
                jumbo === 1
                  ? "text-2xl max-md:text-3xl"
                  : "text-xl max-md:text-2xl",
              )}
            >
              {m.text.trim()}
            </p>
          {:else if appParts && actions.apps && !echoesCard && !briefMessage}{#each appParts as part, index (index)}{#if "marker" in part}<MessageApp
                  apps={actions.apps}
                  marker={part.marker}
                  live={!!liveApps?.has(
                    messageAppKey(m.id, part.marker.occurrence),
                  )}
                  open={() =>
                    actions.openApp?.({
                      connection: part.marker.connection,
                      tool: part.marker.tool,
                      ...(part.marker.args ? { args: part.marker.args } : {}),
                    })}
                />{:else}{@render rich(
                  part.text,
                  m.author === "ai" || m.kind === "agent"
                    ? "markdown"
                    : "human",
                  speaker,
                )}{/if}{/each}
          {:else if m.text && !echoesCard && !briefMessage}{@render rich(
              m.text,
              m.author === "ai" || m.kind === "agent" ? "markdown" : "human",
              speaker,
            )}{/if}{#if m.edited && !m.deleted && !editing}<span
              data-message-edited
              class="text-xs text-muted-foreground select-none"
              >{vb.t("(editada)")}</span
            >{/if}
          <Attachments
            roomId={room.id}
            messageThread={m.thread}
            files={spoken
              ? m.files?.filter((file) => file !== spoken)
              : m.files}
            {actions}
            {vb}
          />
          {#if m.text && !editing}{#each tweetIds(m.text) as id (id)}<TweetCard
                {id}
                {vb}
              />{/each}{/if}
          {#if m.card || m.choices || m.poll}<DeferredInteractiveBody
              message={m}
              {room}
              {actions}
              {vb}
            />{/if}
        </MessageFold>
      {:else if kind === "reminder"}<details class="space-y-2">
          <summary class={SUMMARY}
            >{#if reminder.name}<b>{reminder.name}</b>
            {/if}{reminder.head} · {reminder.runs.length > 1
              ? `${vb.t("rodou {n}×", { n: reminder.runs.length })} · `
              : ""}<time title={timestamp}>{day(m.ts)}</time></summary
          >{#if reminder.body}{@render rich(
              reminder.body,
            )}{/if}{#if reminder.runs.length > 1}<p
              class="m-0 text-xs text-muted-foreground"
            >
              {reminder.runs.map(day).join(" · ")}
            </p>{/if}
        </details>
      {:else if kind === "deploy" && deploy}<details class="space-y-2">
          <summary class={SUMMARY} data-deploy-summary
            ><b
              >{group.length > 1
                ? vb.t("{n} deploys", { n: group.length })
                : deploy.title}</b
            >{#if group.length > 1}
              · {deploy.title}{/if}{#if group.length === 1 && deploy.changes}
              · {deploy.changes === 1
                ? vb.t("1 mudança")
                : vb.t("{n} mudanças", { n: deploy.changes })}{/if}
            · {author(m)} · <time title={timestamp}>{day(m.ts)}</time></summary
          >{#each [...group].reverse() as banner (banner.id)}<DeferredInteractiveBody
              message={banner}
              {room}
              {actions}
              {vb}
            />{/each}
        </details>
      {:else if kind === "issue"}<details class="space-y-3">
          <summary class={SUMMARY}
            ><b
              >{group.length > 1
                ? vb.t("{n} issues dos agents", { n: group.length })
                : vb.t("Issue de um agent")}</b
            >
            {issueParts(m).body.replace(/\s+/g, " ").slice(0, 140)} ·
            <time title={timestamp}>{day(m.ts)}</time></summary
          >{#each [...group].reverse() as issue (issue.id)}<div
              class="space-y-2 border-l-2 border-border pl-3"
            >
              <time class="text-xs text-muted-foreground">{day(issue.ts)}</time
              >{@render rich(issueParts(issue).head)}
              <p class="m-0 whitespace-pre-wrap break-words">
                {issueParts(issue).body}
              </p>
              <MessageActions
                message={issue}
                showLink={false}
                roomId={room.id}
                {actions}
                {vb}
              />
            </div>{/each}
        </details>
      {:else}<details class="space-y-2">
          <summary class={SUMMARY}
            >{@render rich(
              m.text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim(),
              "inline",
            )} · <time title={timestamp}>{day(m.ts)}</time></summary
          >{@render rich(m.text)}
        </details>{/if}
      {#if threadError}<p
          role="alert"
          data-thread-error={m.id}
          class="m-0 mt-1 text-xs text-destructive-text"
        >
          {threadError}
        </p>{/if}
      {#if !origin && !outgoing && kind !== "issue" && kind !== "notice"}{#each kind === "reminder" ? group : [m] as source (source.id)}<ThreadCards
            {room}
            messageId={source.id}
            {actions}
            {vb}
          />{/each}{/if}
      <!-- One bar under the message (Gui #2761): reactions on the left, acks and seen on the right. When there
           is something in it (chips or acks) and, also empty, where presenceLine.ts keeps its place, so nothing moves
           when a face or a status comes: the quick reactions are in the hover toolbar, with reply (Valls), so a
           hover adds nothing under a message and covers nothing below it. Under text, no margin: the line's own 4px
           leading is the whole gap, so the chips hug their message and the gap to the next one comes after them
           (Gimenes). Under an image or a question's choices (or any
           card), 8px (mt-2), so the chips do not touch them. Not selectable: copying a conversation takes the messages, not ✓ ⏳ ✻ and the reaction chips
           (Gimenes #3622). Not while the text is a box: its "esc / enter" line sits there. -->
      {#if !origin && !editing && (line || footer || reacted)}<div
          data-reaction-row={m.id}
          data-faces-only={facesOnly || undefined}
          class={[
            "flex min-h-6 flex-wrap items-center justify-between gap-x-3 select-none",
            // A media block at the end of a body sits inside the fold wrapper.
            "[[data-message-fold]:has(>[data-message-fold-content]>:is([data-message-attachments],[data-interactive-state]):last-child)+&]:mt-2",
            // Right under a thread card it keeps a gap instead of pulling up into it (Gimenes #5477).
            "[[data-thread-card]+&]:mt-1.5",
            // Faces only: the same 24px row, the faces right-aligned on the same middle line as chips would be.
            facesOnly && "justify-end",
          ]}
        >
          <!-- The chips and their 🙂 only once there is a reaction: a row with only acks or "seen" offers none (the
               hover bar's 🙂 reacts first). -->
          {#if outgoing?.status === "failed"}{@render failed()}{/if}
          {#if reactable && reacted && !outgoing}<MessageReactions
              message={m}
              roomId={room.id}
              me={room.me}
              motions={chipMotion}
              {left}
              onleft={(key) => left.add(key)}
              {actions}
              {vb}
            />{/if}
          {#if outgoing?.status === "sending" && !quiet}<!-- "enviando…" is on the line, so the room's copy (the same row)
               moves nothing when it takes its place. -->
            <span
              data-outgoing-status="sending"
              role="status"
              class="pointer-events-none ml-auto text-xs text-muted-foreground"
              >{vb.t("enviando…")}</span
            >{/if}
          {#if footer && !origin}<div
              class={footer.statuses.length &&
              footer.statuses.every(
                (status) =>
                  status.kind === "doing" || status.kind === "blocked",
              )
                ? // Beside the chips and "enviando…" it takes what is left: its text is cut, the row stays one line.
                  "min-w-24 flex-1"
                : outgoing
                  ? ""
                  : "ml-auto"}
            >
              <MessageFooter
                {footer}
                {vb}
                {fresh}
                onopen={(thread) =>
                  actions.navigateRich?.({ kind: "thread", id: thread })}
                onresume={askAgain}
                agentSwitch={actions.agentSwitch}
              />
            </div>{/if}
        </div>{/if}
    </div>
  </div>
  {#if editing || selecting || outgoing || still}<!-- No toolbar while the text is a box, while messages are picked, or before the room has the message. -->{:else if toolbar}<MessageActions
      bind:this={actionController}
      bind:sheet
      floating
      {pinned}
      suppressed={!!$pinnedToolbar && !pinned}
      canReact={!origin &&
        kind !== "issue" &&
        kind !== "notice" &&
        kind !== "reminder"}
      me={room.me}
      message={m}
      roomId={room.id}
      onthread={threadable
        ? () => void startThread()
        : hasThread
          ? () => actions.openThread?.(hasThread)
          : undefined}
      threadOpen={!threadable && !!hasThread}
      canEdit={editable}
      canDelete={!m.deleted && !startsThread(room, m) && m.author === room.me}
      history={room.book.owner === room.me && (m.edited || m.deleted)
        ? (room.history?.[m.id] ?? null)
        : undefined}
      onforward={!origin && actions.forward && forwardable(m)
        ? () => startForward(m, room.id)
        : undefined}
      {actions}
      {vb}
    />{:else}<button
      type="button"
      data-message-toolbar-entry
      data-chat-hover-only
      class="sr-only pointer-coarse:hidden"
      aria-label={vb.t("Ações desta mensagem")}
      onfocus={enterToolbar}
      onclick={enterToolbar}
    ></button>{/if}
</article>
