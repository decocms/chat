<script lang="ts">
  import { WEBHOOK_KIND } from "../../../shared/webhookBot";
  import { onDestroy, onMount, tick, untrack } from "svelte";
  import { get } from "svelte/store";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import { cn } from "../../lib/studio/utils";
  import Chat from "../chat/Chat.svelte";
  import Composer from "../composer/Composer.svelte";
  import RichContent from "../rich-text/RichContent.svelte";
  import FileViewer from "../file-viewer/FileViewer.svelte";
  import { createSideFileSession } from "../file-viewer/side";
  import { createFileViewer } from "../file-viewer/session";
  import { externalFileURL, knownViewerFiles } from "../file-viewer/model";
  import { paneFocus } from "../room-layout/focus";
  import { itemArtifacts, type ItemArtifact } from "./itemArtifact";
  import { openedFocus } from "./roomInboxModel";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { chatDateTime, chatTime } from "../chat/time";
  import { visibleChatMessages } from "../chat/privacy";
  import {
    roomAvatarVersion,
    roomMessages,
    roomName,
  } from "../room-scope/model";
  import { epicStatus, threadTitle } from "../room-sidebar/model";
  import EpicActions from "../room-sidebar/EpicActions.svelte";
  import { createRoomMutations } from "../room-sidebar/session";
  import { roomIcon, type RoomSummary } from "../home/model";
  import { reduceRoom } from "../../app/roomStore";
  import { resumeOf } from "../../../shared/replica/sync";
  import type { ChatActions, ChatBridge } from "../../app/chatTypes";
  import type { RichNavigation } from "../rich-text/types";
  import type { AppLink } from "../../../shared/inline/urls";
  import type { Attachment, Room, RoomEvent } from "../../../shared/room";
  import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
  import type { ComposerDrafts } from "../composer/drafts";
  import type { ComposerUpload } from "../composer/types";
  import type { BrowserApplicationServices } from "./browser";
  import { createAgentsApi } from "../agents/api";
  import { callableAgents } from "../agents/model";
  import { rosterAgents } from "../chat/model";
  import { rosterAll, rosterRoom } from "../../../shared/callable";
  import type { AgentsResult } from "../../../shared/schemas";
  import type { ComposerAgent } from "../composer/types";
  /**
   * The Home as the place you work: the open Inbox item is its whole thread,
   * as the room draws it (older pages load on scroll; the item's message is
   * scrolled to and marked), and the room's composer with
   * the same bar over it as in the room (ComposerAsk: the thread's waits on
   * you, waits/doneAction.ts). The thread's own "Abrir" on an app or a file
   * opens it full screen, with the thread's other things as tabs (itemArtifacts),
   * what you are answering and the thread's composer at its foot. Esc or ✕
   * comes back. It is the
   * room itself, over a connection of its own (services.peekRoom: the data
   * flow's room.get and live events, as a look that is not a read; reduced by
   * reduceRoom; it draws the room's saved copy first, resumes from it and
   * saves what it reads back there, services.peekReplica), and the room's file viewer (FileViewer, embedded), so nothing
   * here is a copy.
   */
  let {
    services,
    drafts,
    book,
    thread,
    focus,
    title,
    summary,
    onchanged,
    onopen,
    onclose,
    ondone,
  }: {
    services: BrowserApplicationServices;
    drafts: ComposerDrafts;
    book: string;
    thread: string;
    /** The item's message: scrolled to and marked. */
    focus?: number;
    /** The room's name as the Inbox shows it (until the room's own arrives). */
    title: string;
    summary?: RoomSummary;
    /** Something sent from here went through: the Inbox reads again. */
    onchanged: () => void;
    /** "Abrir na sala": leave the Home for the room, on this thread. */
    onopen: () => void;
    onclose: () => void;
    /** The open thread was marked done here (its status control): the Inbox lets its row go. */
    ondone?: () => void;
  } = $props();
  const roomId = untrack(() => book),
    selected = untrack(() => thread),
    t = untrack(() => services.t),
    locale = untrack(() => services.locale),
    lang = untrack(() => (services.language === "en" ? "en" : "pt")),
    personal = untrack(() => services.personal.state),
    replica = untrack(() => services.peekReplica);

  let room = $state.raw<Room | null>(null),
    phase = $state<"loading" | "live" | "gone">("loading"),
    // The artifact open full screen (its key); it shows while paneFocus is on.
    chosen = $state<string | null>(null),
    active = true,
    pulls = 0,
    asked = false;
  const me = () => services.personal.peek();
  // The room and thread this look is for. Over the data flow no socket opens: the url only names them. When the data
  // flow is off it is the deprecated room socket.
  const socketUrl = (code: string) => {
    // The room this look has (its saved copy, or a read before a reconnect) resumes from the room's change log.
    const resume = resumeOf(room);
    const url = new URL(
      // peek=1&reads=1: the Inbox's open thread is read, as in the room; the rest of the room is not (Book.isPeekSocket,
      // isReadingPeek, room.here peek and reads).
      `/ws/${encodeURIComponent(roomId)}?t=${encodeURIComponent(selected)}&peek=1&reads=1${code ? `&rc=${encodeURIComponent(code)}` : ""}${
        resume
          ? `&since=${resume.since}&at=${resume.at}${resume.eh ? `&eh=${encodeURIComponent(resume.eh)}` : ""}&rev=${resume.rev}`
          : ""
      }`,
      location.href,
    );
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.href;
  };
  // The message this item opened on, kept while it is open: `focus` follows the thread's newest message (openedFocus).
  let anchor = $state(untrack(() => focus));
  $effect.pre(() => {
    const next = focus;
    untrack(() => (anchor = openedFocus(anchor, next)));
  });
  const threadMessages = (value: Room) =>
    roomMessages(value).filter((message) => message.thread === selected);
  // The item's message is older than what the socket sent: read back until it shows (a few pages at most).
  function pullTowardFocus(value: Room) {
    const target = untrack(() => anchor);
    if (
      !target ||
      pulls >= 6 ||
      value.complete ||
      value.full?.includes(selected)
    )
      return;
    const first = threadMessages(value)[0]?.id ?? 0;
    if (!first || first <= target) return;
    pulls++;
    connection.send({ t: "older", thread: selected, before: first });
  }
  function receive(event: RoomEvent) {
    if (!active) return;
    if (event.t === "state" && event.me !== me()?.email) return;
    const next = reduceRoom(room, event, roomId);
    if (!next) return;
    room = next;
    // What lasts goes to the room's saved copy, as the open room does (typing, streaming and presence do not).
    if (
      event.t !== "typing" &&
      event.t !== "typingStart" &&
      event.t !== "typingEnd" &&
      event.t !== "delta" &&
      event.t !== "online"
    )
      replica.save(next);
    if (event.t === "state") {
      phase = "live";
      if (!asked) {
        asked = true;
        connection.send({
          t: "doc.get",
          epic: selected === "main" ? "" : selected,
        });
      }
    }
    if (event.t === "state" || event.t === "older") pullTowardFocus(next);
  }
  const connection = untrack(() => services).peekRoom({
    url: socketUrl,
    onEvent: receive,
    onRemoved: () => {
      if (!active) return;
      // No longer yours: its saved copy is not drawn either.
      room = null;
      phase = "gone";
    },
    onUnavailable: () => {
      if (active) phase = "gone";
    },
  });
  // The room's saved copy draws first and the look resumes from it; the read waits at most 300 ms, as the open room's.
  onMount(() => {
    let started = false;
    const start = () => {
      if (started || !active) return;
      started = true;
      connection.start();
    };
    const timer = setTimeout(start, 300);
    void replica.load(roomId).then((saved) => {
      clearTimeout(timer);
      if (saved && !started && active && !room) room = saved;
      start();
    });
    return () => clearTimeout(timer);
  });
  // The room's own file viewer, embedded: the same reads, versions and media as the room's side pane.
  const side = createSideFileSession(
    createFileViewer({
      href: () => window.location.href,
      state: () => window.history.state,
      history: window.history,
      embedded: true,
    }),
    { current: () => active, changed: () => {} },
  );
  // A file or image in the thread opens in the room's dialog, as in the room (Gimenes #5673). The Inbox is at `/`,
  // so the dialog keeps its history entry here, in memory: closing it closes it, and the address does not change.
  let dialogEntry: unknown = null;
  const dialog: ReturnType<typeof createFileViewer> = createFileViewer({
    href: () => `${window.location.origin}/b/${roomId}`,
    state: () => dialogEntry,
    history: {
      pushState: (entry: unknown) => void (dialogEntry = entry),
      replaceState: (entry: unknown) => void (dialogEntry = entry),
      back: () => {
        dialogEntry = null;
        queueMicrotask(() => dialog.consumePop());
      },
    },
  });
  onDestroy(() => {
    active = false;
    connection.dispose();
    side.dispose();
    dialog.dispose();
    paneFocus.set(false);
  });

  /** Every command from here; what changes the room tells the Inbox to read again. */
  const request = async (command: RoomCommand): Promise<CommandOutcome> => {
    if (!active) return { ok: false, error: "disconnected" };
    const outcome = await connection.request(command);
    if (
      active &&
      outcome.ok &&
      command.t !== "older" &&
      command.t !== "doc.get"
    )
      onchanged();
    return outcome;
  };
  const send = (command: RoomCommand) => {
    void request(command);
    return true;
  };
  const composerRequest = (command: RoomCommand) =>
    command.t === "msg" && (command.thread ?? "main") !== selected
      ? Promise.resolve<CommandOutcome>({ ok: false, error: "disconnected" })
      : request(command);
  const upload: ComposerUpload = (input, signal) =>
    services.personal.api.upload(roomId, input.body, signal);

  const scope = () => ({
    account: room?.me ?? me()?.email ?? "",
    roomId,
    thread: selected,
  });
  const name = (email: string) =>
    room ? roomName(room, me(), email) : email.split("@")[0]!;
  const ago = (ts: number) => {
    const m = Math.round((Date.now() - ts) / 60000);
    return m < 1
      ? t("agora")
      : m < 60
        ? `${m} min`
        : m < 1440
          ? `${Math.round(m / 60)} h`
          : `${Math.round(m / 1440)} d`;
  };
  // The room's agents (GET /api/books/:id/agents), read once per open item: the @ list offers them here too, and the
  // chat's chips read them by id (mentions-as-links plan, PR 2). Derived only, nothing cached (IndexedDB is the store).
  let agentData = $state.raw<AgentsResult | null>(null);
  $effect(() => {
    const abort = new AbortController();
    createAgentsApi()
      .room(roomId, abort.signal)
      .then((data) => {
        if (!abort.signal.aborted) agentData = data;
      })
      .catch(() => {});
    return () => abort.abort();
  });
  const roster = $derived(rosterAgents(rosterAll(agentData), room?.handles));
  // The room as the app shows it (shared/callable.ts rosterRoom): every agent's name by its id, acks of the roster only.
  const shownRoom = $derived(room && rosterRoom(room, rosterAll(agentData)));
  const composerAgents = $derived.by((): ComposerAgent[] => {
    const account = $personal.me?.email ?? "";
    if (!agentData) return [];
    return [
      ...callableAgents(agentData, account),
      ...(agentData.roster ?? []).filter(
        (r) => r.email !== account && !!r.agent_id && r.kind !== WEBHOOK_KIND,
      ),
    ];
  });
  const bridge = $derived.by((): ChatBridge => {
    const person = $personal.me;
    return {
      agentsById: roster.agentsById,
      agentsByFull: roster.agentsByFull,
      t,
      name,
      ago,
      locale,
      pageUrl: location.href,
      knownNames: {
        ...Object.fromEntries(
          person?.friends
            .filter((friend) => friend.name)
            .map((friend) => [friend.email, friend.name!]) ?? [],
        ),
        ...(person?.name ? { [person.email]: person.name } : {}),
      },
      avatarVersion: (email) => roomAvatarVersion(room, person, email),
      hhmm: (ts) => chatTime(locale, ts),
      dateTime: (ts) => chatDateTime(locale, ts),
      waiting: (id) =>
        !!person?.waits.some(
          (wait) => wait.book_id === roomId && wait.ref === `m${id}`,
        ),
    };
  });
  // The thread's waits on you: the same bar over the composer as in the room (waits/doneAction.ts).
  const threadWaits = $derived(
    ($personal.me?.waits ?? []).filter(
      (wait) =>
        wait.book_id === roomId &&
        wait.thread === selected &&
        /^[bmtr]/.test(wait.ref),
    ),
  );
  const resolveWait = async (ref: string) => {
    const ok = await services.rooms.resolve(roomId, ref);
    if (ok && active) onchanged();
    return ok;
  };
  const entry = () => drafts.entry(scope());
  function replyTo(id: number, text?: string) {
    const target = room && roomMessages(room).find((m) => m.id === id);
    if (!target || target.thread !== selected) return;
    entry().reply(target, text);
    entry().focus();
  }
  const fileUrl = (file: Attachment) =>
    `/api/books/${encodeURIComponent(roomId)}/files/${encodeURIComponent(file.id)}`;
  /** The dialog, or a new tab for a file the room does not know. */
  function openFile(
    input: string | Attachment,
    trigger?: HTMLElement,
    label?: string,
  ) {
    if (!room) return false;
    dialog.sync(room, request);
    const opened = dialog.open(
      typeof input === "string"
        ? { roomId, id: input, label }
        : { roomId, id: input.id, metadata: input },
      trigger,
    );
    if (!opened && typeof input !== "string")
      window.open(fileUrl(input), "_blank", "noopener");
    return opened;
  }
  const leave = (messageId?: number, target = selected) =>
    services.actions.navigate({ roomId, thread: target, messageId });
  /** A link in the thread to a thread or its doc (`#e…`, `[texto](#e…)`, `#doc:…`): this thread's doc opens full
   *  screen here, where the room opens it in its panel (there is no panel here); another thread, or a doc not here,
   *  the Home leaves for, as the room's own links go there (room-scope/controller.ts richNavigate). */
  function navigateRich(target: RichNavigation) {
    const to = target.id ?? selected;
    if (target.kind === "document") {
      const item =
        to === selected && artifacts.find((other) => other.kind === "doc");
      if (item) expand(item);
      else services.actions.navigate({ roomId, thread: to, document: true });
    } else if (to !== selected) leave(undefined, to);
  }
  /** A link to this app (a thread's purple chip, a room, a message): another room is a navigation; a place of this
   *  room opens like its links do (room-scope/controller.ts openAppLink). */
  function openAppLink(link: AppLink) {
    if (link.room !== roomId) services.actions.navigate(link.path);
    else if (link.message !== undefined)
      actions.navigate(
        link.message,
        link.thread ??
          (room
            ? roomMessages(room).find((m) => m.id === link.message)?.thread
            : undefined),
      );
    else navigateRich({ kind: "thread", id: link.thread ?? "main" });
  }
  const actions: ChatActions = {
    request,
    reply: (id) => replyTo(id),
    draftReply: (draft) => replyTo(draft.messageId, draft.text),
    navigate: (id, target) => {
      if ((target ?? selected) === selected)
        void tick().then(() => mark(id, true));
      else leave(id, target);
    },
    openThread: (id) => leave(undefined, id),
    navigateRich,
    openAppLink,
    openFile,
    // A link to a room file (in a message, a thread card or the doc) opens in the same dialog (Gimenes #5689).
    openFileReference: (file) => void openFile(file.id, undefined, file.name),
  };

  const list = $derived(
    shownRoom ? visibleChatMessages(shownRoom, selected) : [],
  );
  const more = $derived(
    !!room &&
      !room.complete &&
      !room.full?.includes(selected) &&
      list.length > 0,
  );
  const doc = $derived(
    room ? (selected === "main" ? room.doc : room.docs?.[selected]) : undefined,
  );
  const header = $derived(
    room
      ? {
          room: room.book.title || title,
          thread:
            selected === "main"
              ? t("Sala principal")
              : (threadTitle(room, selected) ?? ""),
        }
      : { room: title, thread: "" },
  );
  const artifacts = $derived(
    room
      ? itemArtifacts({
          messages: list,
          known: knownViewerFiles(room),
          doc,
          docName: t("Doc da thread"),
        })
      : [],
  );
  const shown = $derived.by((): ItemArtifact | null =>
    chosen ? (artifacts.find((item) => item.key === chosen) ?? null) : null,
  );
  /** Open a thing of the thread full screen, the thread's composer at its foot. */
  function expand(item: ItemArtifact) {
    chosen = item.key;
    paneFocus.set(true);
  }
  const full = $derived(!!room && !!shown && $paneFocus);
  const askedMessage = $derived(
    anchor ? list.find((message) => message.id === anchor) : undefined,
  );
  // The viewer follows the room and opens the shown file (a new version of it too).
  $effect(() => {
    if (room) {
      side.sync(room, request);
      dialog.sync(room, request);
      mutations.sync(room, request);
    }
  });
  // The thread's status in the header: the room's own control (EpicActions, the same epic.status command and rules
  // as the room's top bar), drawn with the change in flight.
  const mutations = createRoomMutations(
    untrack(() => me()?.email ?? ""),
    roomId,
  );
  onDestroy(() => mutations.dispose());
  const edits = mutations.edits;
  const epic = $derived(
    selected === "main"
      ? undefined
      : room?.epics.find((item) => item.id === selected),
  );
  const status = $derived.by(() => {
    void $edits;
    return epic ? epicStatus(mutations.drawn(epic)) : null;
  });
  // Marked done here: the Inbox lets the row go (once, on the change; a thread opened done does not count).
  let lastStatus: string | null = null;
  $effect(() => {
    const now = status;
    untrack(() => {
      if (now && lastStatus && lastStatus !== "done" && now === "done")
        ondone?.();
      if (now) lastStatus = now;
    });
  });
  // The viewer is unmounted while the thread doc (or nothing) is shown, and unmounting it empties it: coming back to
  // the same file opens it again, else the app or file is blank (Cecilia #6502).
  $effect(() => {
    const target = shown;
    void full;
    if (!room || target?.kind !== "file") return;
    untrack(() => {
      if (side.target()?.id !== target.file.id || !get(side.viewer.state).open)
        side.open(target.file);
    });
  });
  const richActions = {
    navigate: actions.navigate,
    navigateRich,
    openAppLink,
    openFile,
    openFileReference: actions.openFileReference,
  };
  // What the room opens in its panel opens full screen here (there is no panel): a room app (its "Abrir", the
  // `#app:room/<name>` button of an app_open card) and a file. A connection's MCP app has no viewer here: it opens in
  // the room, on this thread (the same #app: route a link to it takes).
  actions.openApp = (target) => {
    const item = artifacts.find(
      (other) =>
        other.kind === "file" &&
        target.connection === "room" &&
        other.file.name === `apps/${target.tool}.html`,
    );
    if (item) expand(item);
    else services.actions.navigate({ roomId, thread: selected, app: target });
  };
  actions.openSideFile = (file) => {
    const item = artifacts.find(
      (other) => other.kind === "file" && other.file.name === file.name,
    );
    if (item) expand(item);
    else openFile(file);
  };
  /** Enter on the Inbox: the composer takes the keyboard. */
  export function focusComposer() {
    if (room) entry().focus();
  }

  // Scroll: to the item's message (centered, marked), else to the end. It scrolls to a message once: a later room
  // event (a new message, a read, a presence) only marks it again, so the person can scroll away (França #7445).
  let scroller = $state<HTMLElement | null>(null),
    placed = false,
    landed: number | undefined;
  function mark(id: number | undefined, scroll: boolean, smooth = false) {
    if (!scroller) return false;
    for (const node of scroller.querySelectorAll("[data-inbox-target]"))
      node.removeAttribute("data-inbox-target");
    const node = id ? scroller.querySelector<HTMLElement>(`#m${id}`) : null;
    if (!node) return false;
    node.setAttribute("data-inbox-target", "");
    if (scroll)
      node.scrollIntoView({
        block: "center",
        behavior: smooth ? "smooth" : "auto",
      });
    return true;
  }
  $effect(() => {
    const target = anchor;
    list;
    if (!scroller || !room) return;
    void tick().then(() => {
      if (!active || !scroller) return;
      if (mark(target, landed !== target, placed)) {
        placed = true;
        landed = target;
      } else if (!placed) scroller.scrollTop = scroller.scrollHeight;
    });
  });
</script>

<section
  data-task-workspace
  aria-label={header.thread ? `${header.room} › ${header.thread}` : header.room}
  class="flex h-full min-h-0 min-w-0 flex-col bg-background"
>
  <header
    class="flex h-13 shrink-0 items-center gap-2.5 border-b border-border pr-3 pl-5"
  >
    <RoomAvatar
      title={header.room}
      icon={summary ? roomIcon(summary) : null}
      {lang}
      size="xs"
      surface="background"
    />
    <!-- The breadcrumb: the room's name, the thread, then its ↗ to the whole conversation in the room (Gimenes). The heading for a screen reader is the whole breadcrumb. -->
    <h2 class="sr-only">
      {header.thread ? `${header.room} › ${header.thread}` : header.room}
    </h2>
    <div
      data-task-breadcrumb
      class="flex min-w-0 flex-1 items-center gap-1.5 text-sm"
    >
      <span aria-hidden="true" class="shrink-0 text-muted-foreground"
        >{header.room}</span
      >
      {#if header.thread}<span
          aria-hidden="true"
          class="shrink-0 text-subtle-foreground">›</span
        ><span aria-hidden="true" class="min-w-0 truncate font-medium"
          >{header.thread}</span
        >{/if}<!-- Right after the thread's title (Gimenes), outside its truncation: it never shrinks or hides. --><IconButton
        data-task-open-room
        label={t("Ver a conversa inteira na sala")}
        size="icon-xs"
        tooltipSide="bottom"
        class="-ml-0.5 shrink-0 text-muted-foreground"
        onclick={onopen}><Icon icon="link-external-01" size={13} /></IconButton
      >
    </div>
    {#if epic && room}<EpicActions {epic} owner={mutations} {t} />{/if}
    <IconButton
      data-task-close
      label={t("Fechar")}
      size="icon-sm"
      tooltipSide="bottom"
      class="text-muted-foreground"
      onclick={onclose}><Icon icon="x" size={16} /></IconButton
    >
  </header>
  <!-- The thread: the stretch around the ask, the item's actions, the composer. -->
  <div data-task-thread class="flex min-h-0 flex-1 flex-col">
    <div
      bind:this={scroller}
      data-task-body
      class="min-h-0 flex-1 overflow-auto [&_[data-inbox-target]]:bg-muted"
    >
      {#if !room}{#if phase === "gone"}<p
            class="m-0 p-8 text-center text-sm text-muted-foreground"
          >
            {t("Não foi possível abrir esta conversa.")}
          </p>{:else}<div
            role="status"
            aria-label={t("Carregando…")}
            class="grid gap-5 p-6"
          >
            {#each [0, 1, 2] as index (index)}<div
                class="grid grid-cols-[32px_minmax(0,1fr)] gap-3"
              >
                <Skeleton class="size-8 rounded-full" />
                <div class="grid gap-2">
                  <Skeleton class="h-3 w-1/4" />
                  <Skeleton
                    class={cn("h-3.5", index % 2 ? "w-2/3" : "w-11/12")}
                  />
                </div>
              </div>{/each}
          </div>{/if}
      {:else}<Chat
          rum={false}
          room={shownRoom ?? room}
          thread={selected}
          {list}
          {more}
          vb={bridge}
          {actions}
          onloadolder={() => {
            const first = list[0]?.id;
            if (first)
              connection.send({
                t: "older",
                thread: selected,
                before: first,
              });
          }}
        />{/if}
    </div>
    {#if room && !full}<div data-task-answer class="shrink-0 pt-2">
        <Composer
          {room}
          thread={selected}
          vb={bridge}
          {drafts}
          request={composerRequest}
          {upload}
          navigate={(id) => actions.navigate(id)}
          waits={threadWaits}
          {resolveWait}
          agents={composerAgents}
          agentsByFull={roster.agentsByFull}
        />
      </div>{/if}
  </div>
  <!-- A thing of the thread, full screen: its bar (the thread's things as tabs, new tab, download, close),
       the thing, and under it what you are answering and the thread's composer. Esc or ✕ comes back. -->
  {#if full && shown && room}<div
      data-task-full={shown.kind}
      role="dialog"
      aria-modal="true"
      aria-label={shown.name}
      class="fixed inset-0 z-50 flex flex-col bg-background font-sans text-sm text-foreground"
    >
      <div
        data-task-artifacts
        class="flex h-12 shrink-0 items-stretch gap-1 border-b border-border pr-3 pl-5"
      >
        <div class="flex min-w-0 flex-1 items-stretch overflow-x-auto">
          {#each artifacts as item (item.key)}<button
              type="button"
              data-task-artifact-pick={item.key}
              aria-pressed={item.key === shown.key}
              title={item.kind === "file" ? item.file.name : item.name}
              class={cn(
                "-mb-px flex max-w-64 shrink-0 cursor-pointer items-center gap-1.5 border-0 border-b-2 bg-transparent px-2.5 font-sans text-sm whitespace-nowrap outline-none first:pl-0 focus-visible:ring-2 focus-visible:ring-ring",
                item.key === shown.key
                  ? "border-foreground font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
              onclick={() => (chosen = item.key)}
              ><Icon
                icon={item.kind === "doc" ? "align-left" : "file-02"}
                size={14}
                class="shrink-0"
              /><span class="truncate">{item.name}</span></button
            >{/each}
        </div>
        <span class="flex shrink-0 items-center gap-0.5">
          {#if shown.kind === "file"}<IconButton
              label={t("Abrir em outra aba")}
              size="icon-sm"
              tooltipSide="bottom"
              class="text-muted-foreground hover:text-foreground"
              href={externalFileURL(
                { roomId, id: shown.file.id },
                location.origin,
                false,
              )}
              target="_blank"
              rel="noopener noreferrer"
              ><Icon icon="link-external-01" size={16} /></IconButton
            ><IconButton
              label={t("Baixar")}
              size="icon-sm"
              tooltipSide="bottom"
              class="text-muted-foreground hover:text-foreground"
              href={fileUrl(shown.file)}
              download={shown.file.name}
              ><Icon icon="download-01" size={16} /></IconButton
            >{/if}<IconButton
            data-task-full-close
            label={t("Fechar")}
            size="icon-sm"
            tooltipSide="bottom"
            class="text-muted-foreground hover:text-foreground"
            onclick={() => paneFocus.set(false)}
            ><Icon icon="x" size={16} /></IconButton
          >
        </span>
      </div>
      {#if shown.kind === "file"}<div
          class="flex min-h-0 flex-1 flex-col overflow-auto p-4"
        >
          <FileViewer
            controller={side.viewer}
            {lang}
            actions={richActions}
            inline
            onselect={(id) => {
              const target = side.target();
              if (active && target) side.select(target, id);
            }}
            onclose={() => paneFocus.set(false)}
          />
        </div>{:else}<div
          data-task-doc
          class="min-h-0 flex-1 overflow-auto px-8 py-6"
        >
          <div class="mx-auto max-w-3xl">
            <RichContent
              text={doc ?? ""}
              {room}
              actions={richActions}
              names={bridge.knownNames}
              {t}
            />
          </div>
        </div>{/if}
      <div data-task-answer class="shrink-0 border-t border-border pt-3">
        <div class="mx-auto w-full max-w-3xl">
          {#if askedMessage}<p
              data-task-asked
              class="m-0 truncate px-4 pb-2 text-xs text-muted-foreground"
            >
              <b class="font-medium text-foreground"
                >{name(askedMessage.author)}</b
              >
              {askedMessage.text}
            </p>{/if}
          <Composer
            {room}
            thread={selected}
            vb={bridge}
            {drafts}
            request={composerRequest}
            {upload}
            navigate={(id) => actions.navigate(id)}
            waits={threadWaits}
            {resolveWait}
            agents={composerAgents}
            agentsByFull={roster.agentsByFull}
          />
        </div>
      </div>
    </div>{/if}
</section>
<FileViewer controller={dialog} {lang} actions={richActions} />
