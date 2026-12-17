<script lang="ts">
  import { onDestroy, onMount, tick, untrack, type Snippet } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import type { CommandOutcome, RoomCommand } from "../../../shared/commands";
  import { isChatChannelId } from "../../../shared/dm";
  import type { Room } from "../../../shared/room";
  import type { MeData, OrgRoom } from "../../../shared/schemas";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import SearchInput from "../../lib/studio/SearchInput.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { createAccountApi } from "../account/api";
  import {
    createApplicationCopy,
    type ApplicationLanguage,
  } from "../application/copy";
  import Chat from "../chat/Chat.svelte";
  import Message from "../chat/Message.svelte";
  import Composer from "../composer/Composer.svelte";
  import { createComposerDrafts } from "../composer/drafts";
  import type { ComposerAgent, ComposerUpload } from "../composer/types";
  import { continues } from "../chat/model";
  import { createHomeApi } from "../home/api";
  import { MESSAGE_AVATAR, MESSAGE_ROW } from "../room-shell/shape";
  import { setupPrompt } from "../smart-inbox/agents";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import ConnectCard from "./ConnectCard.svelte";
  import {
    AGENT_NAME,
    ORG_SEARCH_AT,
    historyOf,
    SECTION_KEYS,
    filterRooms,
    lineDelay,
    revealOf,
    roomCards,
    script,
    suggestTitle,
    waitingStep,
    waitingStyle,
    waitingSteps,
    type WelcomeFacts,
    type WelcomeLine,
    type WelcomeReveal,
  } from "./model";
  import type { WelcomeSession } from "./session";
  /**
   * The welcome conversation (a preview behind `?preview=welcome`): the guide's script in the chat's shape. The first
   * run opens with only this column, at the top of the page; the product comes in around it (AppShell, `onreveal`).
   * Real data where the product has it: your rooms and their last line, the rooms open to your company and joining
   * them, your computers' runner and agents, a first @ to your agent in your own DM, making a room. The guide itself is
   * a script (model.ts). Quiet on purpose (Rafael, msg 394): few boxes, a card only where there is something to do.
   * The lines are the chat's own messages (chat/Message.svelte, `still`: no actions), so the face, the name, the time
   * and the gap between groups are the room's (Rafael, msg 425); one speaker's lines are 10px apart. No "pensando…"
   * between the guide's lines: the reading pause shows nothing, the next line fades in. A card sits in a message's
   * body column.
   */
  let {
    session,
    me,
    lang,
    onopen,
    oninbox,
    onrooms,
    onreveal,
    onfinish,
    onover,
    phone = false,
  }: {
    session: WelcomeSession;
    me: MeData;
    lang: ApplicationLanguage;
    /** Open a room (its id). */
    onopen: (room: string) => void;
    /** Open the Inbox (the smart Inbox's room). */
    oninbox: () => void;
    /** A room was made or joined: read your rooms again. */
    onrooms: () => void;
    /** How much of the product shows around the conversation (AppShell draws it). */
    onreveal?: (reveal: WelcomeReveal) => void;
    /** "Ver o deco.chat todo" was pressed (a phone leaves the conversation for its Inbox). */
    onfinish?: () => void;
    /** The conversation turned into your DM with @chat (or back): the sidebar's row follows it. */
    onover?: (over: boolean) => void;
    /** A phone: the conversation alone, and its end goes to the phone's Inbox. */
    phone?: boolean;
  } = $props();
  const view = untrack(() => session.state);
  const say = (key: WelcomeCopyKey, vars?: Record<string, string | number>) =>
    welcomeText(lang, key, vars);
  const first = $derived((me.name || me.email).split(/\s+/)[0] ?? "");
  const progress = $derived($view.progress),
    live = $derived($view.live);
  const client = $derived(progress.pick ? AGENT_NAME[progress.pick] : "");
  // The rooms open to your company that you did not join: a list that scrolls, with a search past six.
  const account = createAccountApi(),
    home = createHomeApi();
  let open = $state<OrgRoom[] | null>(null),
    query = $state(""),
    joined = $state<Set<string>>(new Set()),
    joining = $state<string | null>(null);
  // What the guide says about your rooms follows what is there (no heading over an empty list). A room you join or
  // make here does not count: the lines already said stay as they are.
  const facts = $derived<WelcomeFacts>({
    rooms: roomCards(me.books).filter(
      (r) => !joined.has(r.id) && r.id !== progress.created?.id,
    ).length,
    org: open === null ? null : open.length,
  });
  const lines = $derived(script(progress, live, say("skip"), facts));
  // The guide's lines come one after another, as typed (a first run, or a new step); a conversation you come back to
  // shows at once (the effect below brings `shown` down to the script's length).
  let shown = $state(
    untrack(() => (progress.pick || progress.skipped ? 1_000_000 : 1)),
  );
  // A conversation that was over when the page opened is the DM from the start: all of it, at once.
  const overAtOpen = untrack(() => progress.finished);
  const visible = $derived(overAtOpen ? lines : lines.slice(0, shown));
  const reduced = prefersReducedMotion;
  $effect(() => {
    if (shown >= lines.length) {
      shown = Math.min(shown, lines.length);
      return;
    }
    const next = lines[shown];
    if (!next) return;
    const timer = setTimeout(
      () => (shown += 1),
      lineDelay(next, lineText(lines[shown - 1]), reduced.current),
    );
    return () => clearTimeout(timer);
  });
  // The words of a line, for the guide's reading pause.
  function lineText(item: WelcomeLine | undefined): string {
    if (!item) return "";
    switch (item.kind) {
      case "guide":
        return say(item.key, {
          name: first,
          client,
          agent: live.online ?? progress.pick ?? "",
        });
      case "you":
        return item.text;
      case "machine":
        return live.machine
          ? say("found", { client, machine: live.machine.name })
          : "";
      case "connect":
      case "prompt":
      case "rooms":
      case "org":
      case "how":
      case "mention":
      case "create":
      case "created":
      case "inbox":
        return "";
      default: {
        const never: never = item;
        return never;
      }
    }
  }
  const reveal = $derived(revealOf(progress, visible));
  // The first run is over and the guide said its last line: the conversation is your DM with @chat from here (its
  // header, the DM's foot), with what was said kept above as its first messages.
  const over = $derived(
    progress.finished && (overAtOpen || shown >= lines.length),
  );
  $effect(() => {
    onover?.(over);
  });
  // The end, in three phases: the welcome; "settling" (350 ms, none with reduced motion): the column widens to the
  // room's chat column, the cards fold, the gaps close to the chat's and the composer comes up; then "dm": the room's
  // own chat (Chat.svelte) with the same lines. A conversation that was over before (a reload) opens as "dm".
  const SETTLE_MS = 350;
  let phase = $state<"welcome" | "settling" | "dm">(
    overAtOpen ? "dm" : "welcome",
  );
  let settle: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    if (!over) return;
    untrack(() => {
      if (phase !== "welcome") return;
      phase = "settling";
      settle = setTimeout(() => void toDm(), reduced.current ? 0 : SETTLE_MS);
    });
  });
  onDestroy(() => clearTimeout(settle));
  /** The swap to the room's chat, which sits at the foot of its column as a room's does: the first line is measured
   *  before and after, and the chat slides from where the welcome's lines were down to its place (FLIP, 300 ms). */
  async function toDm() {
    const first = scroller?.querySelector<HTMLElement>(
      '[data-welcome-line="0"]',
    );
    const from = first?.getBoundingClientRect().top;
    phase = "dm";
    await tick();
    const timeline = scroller?.querySelector<HTMLElement>(
      "[data-chat-timeline]",
    );
    const row = timeline?.querySelector<HTMLElement>("[data-chat-row]");
    if (!timeline || !row || from === undefined || reduced.current) return;
    const delta = from - row.getBoundingClientRect().top;
    if (Math.abs(delta) < 1) return;
    timeline.animate(
      [{ transform: `translateY(${delta}px)` }, { transform: "none" }],
      { duration: 300, easing: "cubic-bezier(0.215, 0.61, 0.355, 1)" },
    );
  }
  $effect(() => {
    onreveal?.(reveal);
  });
  // The lines as the chat's messages: the guide is the app's own voice (chat, the room's built-in agent; @vibe before
  // #1320), "you" is you. One second apart, so the chat groups one speaker's lines under one face and name.
  const start = Date.now();
  const copyApp = $derived(createApplicationCopy(lang));
  const messageOf = (item: WelcomeLine, i: number): ChatMessage | null => {
    const text = lineText(item);
    if (!text) return null;
    const base = { id: i + 1, thread: "main", text, ts: start + i * 1000 };
    if (item.kind === "you") return { ...base, author: me.email };
    return { ...base, author: "ai" };
  };
  const messages = $derived(visible.map(messageOf));
  // The DM's history: what was said, without the cards (each card's outcome is a line already: your pick, "Pular por
  // agora", your agent online, the room you made).
  const history = $derived.by((): ChatMessage[] => {
    const own = roomCards(me.books)
      .filter((r) => !joined.has(r.id) && r.id !== progress.created?.id)
      .map((r) => r.title ?? "");
    const entered = (open ?? [])
      .filter((r) => joined.has(r.id))
      .map((r) => r.title);
    return historyOf(visible, {
      rooms: own,
      joined: entered,
    }).map((line, i) => {
      const base = { id: i + 1, thread: "main", ts: start + i * 1000 };
      if (line.who === "you")
        return { ...base, author: me.email, text: line.text };
      const text =
        line.key === "how"
          ? [say("how"), "", ...HOW.map((h) => `- ${say(h.key)}`)].join("\n")
          : say(line.key, {
              name: first,
              client,
              agent: live.online ?? progress.pick ?? "",
              rooms: line.rooms ?? "",
            });
      return { ...base, author: "ai", text };
    });
  });
  // The message before a line, for the chat's grouping: a card between two of the guide's lines keeps them one group.
  const before = (i: number): ChatMessage | undefined => {
    for (let k = i - 1; k >= 0; k--) {
      const found = messages[k];
      if (found) return found;
    }
    return undefined;
  };
  const chatRoom = $derived({
    id: me.dm,
    me: me.email,
    book: { title: say("row"), owner: me.email },
    members: [me.email],
    online: [],
    messages: [],
    typing: {},
    suggestions: [],
    epics: [],
  } as unknown as Room);
  const bridge = $derived<ChatBridge>({
    t: copyApp,
    name: (email) => (email === me.email ? me.name || email : email),
    locale: lang === "en" ? "en-US" : "pt-BR",
    avatarVersion: (email) => (email === me.email ? me.avatar : null),
    ago: () => "",
    hhmm: (ts) =>
      new Date(ts).toLocaleTimeString(lang === "en" ? "en-US" : "pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
  });
  // The DM's room: your chat channel's id when you have one (its row in the DM list is this conversation), else one
  // of its shape, so the chat draws it as the channel (no reply, no delete: MessageActions receiveOnly).
  const channelId = $derived(
    me.books.find((b) => isChatChannelId(b.id))?.id ?? `ch${"0".repeat(20)}`,
  );
  const dmRoom = $derived({
    ...chatRoom,
    id: channelId,
    book: { title: say("guide"), owner: me.email },
    messages: history,
  } as unknown as Room);
  // The composer: the app's own, with its drafts in memory. A send goes to your Inbox (session.toInbox), then the
  // Inbox opens with it; no line is made up here, and nobody answers in this DM.
  const dmDrafts = createComposerDrafts();
  onDestroy(() => dmDrafts.dispose());
  const dmAgents = $derived<ComposerAgent[]>(
    live.online || progress.pick
      ? [
          {
            name: live.online ?? progress.pick ?? "claude",
            email: me.email,
            kind: progress.pick ?? "claude",
          },
        ]
      : [],
  );
  async function sendToInbox(command: RoomCommand): Promise<CommandOutcome> {
    if (command.t !== "msg" || !command.text?.trim())
      return { ok: false, error: say("failed") };
    try {
      await session.toInbox(command.text);
    } catch {
      return { ok: false, error: say("failed") };
    }
    oninbox();
    return { ok: true };
  }
  const noUpload: ComposerUpload = async () => {
    throw new Error(say("failed"));
  };
  // Drawn `still`: the chat never asks these for anything.
  const chatActions = {
    request: async () => ({ ok: true }),
    draftReply: () => {},
    reply: () => {},
    navigate: () => {},
    openFile: () => {},
  } as unknown as ChatActions;
  const rooms = $derived(roomCards(me.books));
  const prompt = setupPrompt(location.origin);
  let copied = $state<"idle" | "done" | "failed">("idle");
  // How the wait for your agent looks (Rafael, msg 427): `?waiting=a|b|c`; the mix by default.
  const style = waitingStyle(location.search);
  let helpOpen = $state(false);
  const STEPS: WelcomeCopyKey[] = ["stepCopy", "stepPaste", "stepOnline"];
  const HELP: WelcomeCopyKey[] = [
    "helpFolder",
    "helpLogin",
    "help",
    "helpDesktop",
  ];
  let promptBox = $state<HTMLElement | null>(null);
  /** Select the whole prompt (a click on it, or when the copy failed), for ⌘C / Ctrl+C. */
  function selectPrompt() {
    if (!promptBox) return;
    const range = document.createRange();
    range.selectNodeContents(promptBox);
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(prompt);
      copied = "done";
    } catch {
      copied = "failed";
      await tick();
      selectPrompt();
    }
  }
  const openShown = $derived(filterRooms(open ?? [], query));
  let orgList = $state<HTMLElement | null>(null),
    orgMore = $state(false);
  /** More rooms under the list's foot: it fades there. */
  function measureOrg() {
    if (orgList)
      orgMore =
        orgList.scrollTop + orgList.clientHeight < orgList.scrollHeight - 4;
  }
  $effect(() => {
    void openShown.length;
    if (!orgList) return;
    measureOrg();
    const observer = new ResizeObserver(measureOrg);
    observer.observe(orgList);
    return () => observer.disconnect();
  });
  async function join(room: string) {
    joining = room;
    try {
      await account.joinOrg(room, AbortSignal.timeout(15_000));
      joined = new Set([...joined, room]);
      onrooms();
    } catch {
      /* The button stays: try again. */
    }
    joining = null;
  }
  // Making a room: one line, what it is about; the guide shows the name it will have.
  let idea = $state(""),
    making = $state<"idle" | "busy" | "failed">("idle");
  const suggested = $derived(suggestTitle(idea));
  async function make(event: SubmitEvent) {
    event.preventDefault();
    const text = idea.trim();
    if (!text || making === "busy") return;
    making = "busy";
    try {
      const made = await home.startRoom(text, AbortSignal.timeout(30_000));
      session.created({ id: made.id, title: suggestTitle(text) || text });
      onrooms();
      making = "idle";
    } catch {
      making = "failed";
    }
  }
  // A first @: sent to your agent in your Inbox (session.mention).
  let ask = $state(""),
    asking = $state<"idle" | "busy" | "failed">("idle");
  const handle = $derived(`@${live.online ?? progress.pick ?? "claude"}`);
  $effect(() => {
    if (!ask && live.online) ask = `${handle} `;
  });
  async function mention(event: SubmitEvent) {
    event.preventDefault();
    const text = ask.trim();
    if (!text || text === handle || asking === "busy") return;
    asking = "busy";
    try {
      await session.mention(text);
      asking = "idle";
    } catch {
      asking = "failed";
    }
  }
  // Your agent's state is read by the app's shell (AppShell runs session.watch), so the sidebar's row knows it too.
  onMount(() => {
    account
      .orgRooms(AbortSignal.timeout(15_000))
      .then((r) => (open = r.rooms))
      .catch(() => (open = []));
  });
  // The newest line in view: a new part of the conversation comes in at the top of the page, so it is read from its
  // start; a line inside a part only scrolls as far as it needs.
  let scroller = $state<HTMLElement | null>(null);
  $effect(() => {
    const count = visible.length;
    const newest = visible[count - 1];
    if (!scroller || count < 2) return;
    const node = scroller.querySelector<HTMLElement>(
      `[data-welcome-line="${count - 1}"]`,
    );
    if (!node) return;
    const opens = newest?.kind === "guide" && SECTION_KEYS.has(newest.key);
    node.scrollIntoView({
      block: opens ? "start" : "nearest",
      behavior: reduced.current ? "auto" : "smooth",
    });
  });
  /** The gap between two blocks of one speaker: one rule, everywhere in the conversation. */
  const BLOCK_GAP = "pt-3";
  const HOW: { icon: IconName; key: WelcomeCopyKey }[] = [
    { icon: "message-circle-01", key: "howThreads" },
    { icon: "file-02", key: "howDoc" },
    { icon: "at-sign", key: "howMention" },
  ];
</script>

{#snippet agentFace()}<Avatar
    subject={{ kind: "agent", via: progress.pick ?? "claude" }}
    size="sm"
  />{/snippet}
{#snippet card(content: Snippet)}
  <div class="flex max-w-xl flex-col gap-3 rounded-2xl bg-card p-4 shadow-edge">
    {@render content()}
  </div>
{/snippet}
{#snippet pill(
  face: Snippet,
  submit: (event: SubmitEvent) => void,
  field: Snippet,
  action: Snippet,
)}
  <form
    class="flex max-w-xl items-center gap-3 rounded-2xl bg-card py-2 pr-2 pl-3 shadow-edge focus-within:shadow-md"
    onsubmit={submit}
  >
    {@render face()}
    <div class="flex min-w-0 flex-1 flex-col">{@render field()}</div>
    {@render action()}
  </form>
{/snippet}

{#snippet helpList(only?: WelcomeCopyKey)}
  <ul
    data-welcome-help
    class="m-0 flex list-none flex-col gap-1.5 rounded-xl bg-muted/60 p-3 text-sm text-foreground/90 animate-in duration-200 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:-0.25rem] motion-reduce:animate-none"
  >
    {#each only ? [only] : HELP as key (key)}<li class="flex items-start gap-2">
        <Icon
          icon="arrow-right"
          size={14}
          class="mt-1 shrink-0 text-muted-foreground"
        />{say(key, { client })}
      </li>{/each}
    {#if !only}<li class="pt-1 pl-5">
        <Button size="xs" variant="outline" href="/download" target="_blank"
          ><Icon icon="download-01" size={12} />{say("getApp")}</Button
        >
      </li>{/if}
  </ul>
{/snippet}
{#snippet waitingView()}
  {#if style === "mix"}
    <!-- The mix (Rafael): your agent's face and name, and under them the step you are on, in plain words. -->
    {@const step = waitingStep(copied === "done", live)}
    <div class="flex flex-col gap-3" data-welcome-waiting="mix">
      <div class="flex items-center gap-3">
        <span
          class={[
            "relative rounded-xl transition-[filter,opacity,scale] duration-500 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
            step === "online" ? "scale-100" : "scale-95 opacity-50 grayscale",
          ]}
          ><Avatar
            subject={{ kind: "agent", via: progress.pick ?? "claude" }}
            size="md"
          /><span
            class={[
              "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card transition-colors duration-300",
              step === "online"
                ? "bg-success"
                : step === "connecting"
                  ? "animate-pulse bg-muted-foreground motion-reduce:animate-none"
                  : "bg-muted-foreground/50",
            ]}
          ></span></span
        >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-medium"
            >{live.online ? `@${live.online}` : client}</span
          >
          <span
            data-welcome-step={step}
            data-welcome-online={step === "online" ? "" : undefined}
            class={[
              "flex items-center gap-1.5 text-xs",
              step === "online" ? "text-success" : "text-muted-foreground",
            ]}
            >{#if step === "paste" || step === "connecting"}<Spinner
                class="size-3"
              />{/if}{say(
              step === "online"
                ? "agentOnline"
                : step === "connecting"
                  ? "mixConnecting"
                  : step === "paste"
                    ? "mixPaste"
                    : "mixCopy",
              { client },
            )}{#if step === "online"}<Icon icon="check" size={12} />{/if}</span
          >
        </span>
        {#if step !== "online" && live.late}<Button
            size="xs"
            variant="ghost"
            class="text-muted-foreground"
            aria-expanded={helpOpen}
            onclick={() => (helpOpen = !helpOpen)}>{say("notShown")}</Button
          >{/if}
      </div>
      {#if helpOpen && !live.online}{@render helpList()}{/if}
    </div>
  {:else if style === "a"}
    <!-- A · calm status: a dot that breathes, green when your agent is in; help is a quiet link after a minute. -->
    <div class="flex flex-col gap-2" data-welcome-waiting="a">
      <p
        class="m-0 flex items-center gap-2 text-sm"
        data-welcome-online={live.online ? "" : undefined}
      >
        <span class="relative flex size-2">
          {#if !live.online}<span
              class="absolute inset-0 animate-ping rounded-full bg-muted-foreground/40 motion-reduce:animate-none"
            ></span>{/if}<span
            class={[
              "relative size-2 rounded-full transition-colors duration-300",
              live.online ? "bg-success" : "bg-muted-foreground/60",
            ]}
          ></span>
        </span>
        {#if live.online}<span class="font-medium text-success"
            >{say("agentOnline")}</span
          ><span class="text-muted-foreground">@{live.online}</span>{:else}<span
            class="text-muted-foreground">{say("waiting", { client })}</span
          >{/if}
        {#if !live.online && live.late}<Button
            size="xs"
            variant="link"
            class="ml-auto text-muted-foreground"
            aria-expanded={helpOpen}
            onclick={() => (helpOpen = !helpOpen)}>{say("needHelp")}</Button
          >{/if}
      </p>
      {#if helpOpen && !live.online}{@render helpList()}{/if}
    </div>
  {:else if style === "b"}
    <!-- B · live checklist: each step checks itself; help shows at the step where you stopped. -->
    {@const plan = waitingSteps(copied === "done", !!live.online, live.late)}
    <ol class="m-0 flex list-none flex-col gap-2 p-0" data-welcome-waiting="b">
      {#each STEPS as key, n (key)}
        {@const state = plan.steps[n]}
        <li class="flex flex-col gap-2">
          <span
            class="flex items-center gap-2.5 text-sm"
            data-welcome-online={n === 2 && live.online ? "" : undefined}
          >
            <span
              class={[
                "flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold transition-colors duration-300",
                state === "done"
                  ? "bg-success text-success-foreground"
                  : state === "current"
                    ? "bg-foreground text-background"
                    : "bg-muted text-muted-foreground",
              ]}
              >{#if state === "done"}<Icon icon="check" size={12} />{:else}{n +
                  1}{/if}</span
            >
            <span
              class={state === "todo"
                ? "text-muted-foreground"
                : state === "done"
                  ? "text-foreground/70"
                  : "font-medium text-foreground"}>{say(key, { client })}</span
            >
            {#if state === "current" && n === 1}<Spinner
                class="size-3.5 text-muted-foreground"
              />{/if}
            {#if n === 2 && live.online}<span class="text-muted-foreground"
                >@{live.online}</span
              >{/if}
          </span>
          {#if plan.helpAt === n}<div class="pl-7">
              {@render helpList(n === 0 ? "helpCopy" : undefined)}
            </div>{/if}
        </li>
      {/each}
    </ol>
  {:else}
    <!-- C · presence: your agent's face, dim until it connects, then it lights up. -->
    <div class="flex flex-col gap-3" data-welcome-waiting="c">
      <div class="flex items-center gap-3">
        <span
          class={[
            "relative rounded-xl transition-[filter,opacity,scale] duration-500 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
            live.online ? "scale-100" : "scale-95 opacity-40 grayscale",
          ]}
          ><Avatar
            subject={{ kind: "agent", via: progress.pick ?? "claude" }}
            size="md"
          /><span
            class={[
              "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card transition-colors duration-300",
              live.online ? "bg-success" : "bg-muted-foreground/50",
            ]}
          ></span></span
        >
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-medium"
            >{live.online ? `@${live.online}` : client}</span
          >
          <span
            class={[
              "text-xs",
              live.online ? "text-success" : "text-muted-foreground",
            ]}
            data-welcome-online={live.online ? "" : undefined}
            >{say(live.online ? "agentOnline" : "agentOffline")}</span
          >
        </span>
        {#if !live.online}<Button
            size="xs"
            variant="ghost"
            class="text-muted-foreground"
            aria-expanded={helpOpen}
            onclick={() => (helpOpen = !helpOpen)}>{say("notShown")}</Button
          >{/if}
      </div>
      {#if helpOpen && !live.online}{@render helpList()}{/if}
    </div>
  {/if}
{/snippet}

{#snippet line(item: WelcomeLine)}
  {#if item.kind === "connect"}
    <div class="max-w-xl">
      <ConnectCard
        {lang}
        picked={progress.pick}
        skipped={progress.skipped}
        online={!!live.online}
        onpick={(agent) => session.pick(agent)}
        onskip={() => session.skip()}
      />
    </div>
  {:else if item.kind === "prompt"}
    {#snippet body()}
      <!-- Once your agent is online the prompt is done with: the card keeps only who is online. -->
      {#if !live.online}<div
          class={[
            "flex gap-2",
            copied === "failed" ? "flex-col items-stretch" : "items-center",
          ]}
        >
          <!-- A click selects the whole prompt (select-all); when copying fails it shows whole, selected, to copy by
               hand. -->
          <code
            bind:this={promptBox}
            data-welcome-prompt
            class={[
              "min-w-0 flex-1 rounded-control bg-muted px-3 py-2 font-mono text-xs select-all",
              copied === "failed"
                ? "max-h-40 overflow-y-auto break-all whitespace-pre-wrap"
                : "truncate",
            ]}>{prompt}</code
          >{#if copied !== "failed"}<Button size="sm" onclick={copy}
              ><Icon
                icon={copied === "done" ? "check" : "copy-01"}
                size={14}
              />{say(copied === "done" ? "copied" : "copyPrompt")}</Button
            >{/if}
        </div>
        {#if copied === "failed"}<p
            class="m-0 text-xs text-muted-foreground"
            data-welcome-copy-failed
          >
            {say("copyFailed")}
          </p>{/if}{/if}
      {@render waitingView()}
    {/snippet}
    {@render card(body)}
  {:else if item.kind === "machine" && live.machine && progress.pick}
    {#snippet body()}
      <div class="flex items-center gap-3">
        <Avatar subject={{ kind: "agent", via: progress.pick }} size="base" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-medium">{client}</span>
          <span class="truncate text-xs text-muted-foreground"
            >{live.machine?.name}</span
          >
        </div>
        <Button
          disabled={$view.connecting === "busy"}
          onclick={() => void session.connect()}
          >{#if $view.connecting === "busy"}<Spinner class="size-4" />{say(
              "connecting",
            )}{:else}{say("connect")}{/if}</Button
        >
      </div>
      {#if $view.connecting === "failed"}<p
          class="m-0 text-xs text-destructive"
        >
          {say("connectFailed")}
        </p>{/if}
    {/snippet}
    {@render card(body)}
  {:else if item.kind === "rooms"}
    <!-- Your rooms, each with its last line: a look inside before you open it. -->
    <ul
      class="m-0 -ml-2 flex max-w-xl list-none flex-col p-0"
      data-welcome-rooms
    >
      {#each rooms as room (room.id)}<li>
          <button
            type="button"
            onclick={() => onopen(room.id)}
            class="group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Avatar
              subject={{ kind: "room", title: room.title ?? "" }}
              size="sm"
            />
            <span class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-sm font-medium">{room.title}</span>
              <span class="truncate text-xs text-muted-foreground"
                >{room.last_text
                  ? `${room.last_by_name ?? ""}${room.last_by_name ? ": " : ""}${room.last_text}`
                  : say("peekNone")}</span
              >
            </span>
            <Icon
              icon="arrow-right"
              size={16}
              class="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
            />
          </button>
        </li>{/each}
    </ul>
  {:else if item.kind === "org"}
    <div class="flex max-w-xl flex-col gap-2" data-welcome-org>
      {#if (open?.length ?? 0) > ORG_SEARCH_AT}<SearchInput
          bind:value={query}
          placeholder={say("orgSearch")}
        />{/if}
      {#if open?.length}<!-- More rooms below the fold fade out at the list's foot, so the list reads as one that scrolls. -->
        <ul
          bind:this={orgList}
          onscroll={measureOrg}
          data-welcome-org-list
          data-more={orgMore || undefined}
          class={[
            "m-0 flex max-h-72 list-none flex-col overflow-y-auto overscroll-contain rounded-2xl bg-muted/50 p-1.5",
            orgMore && "mask-b-from-80% mask-b-to-100%",
          ]}
        >
          {#each openShown as room (room.id)}
            {@const inside = joined.has(room.id)}
            <li class="flex items-center gap-3 rounded-xl px-2 py-2">
              <Avatar subject={{ kind: "room", title: room.title }} size="sm" />
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium">{room.title}</span>
                <span class="text-xs text-muted-foreground"
                  >{room.people === 1
                    ? say("person")
                    : say("people", { count: room.people })}</span
                >
              </span>
              <Button
                size="sm"
                variant={inside ? "default" : "outline"}
                disabled={joining === room.id}
                onclick={() => (inside ? onopen(room.id) : void join(room.id))}
                >{#if joining === room.id}<Spinner class="size-3.5" />{/if}{say(
                  inside ? "open" : "join",
                )}</Button
              >
            </li>
          {:else}<li class="px-2 py-2 text-sm text-muted-foreground">
              {say("orgEmpty")}
            </li>{/each}
        </ul>{/if}
    </div>
  {:else if item.kind === "how"}
    <ul class="m-0 flex max-w-xl list-none flex-col gap-3 p-0">
      {#each HOW as entry (entry.key)}<li
          class="flex items-start gap-3 text-[0.875rem] leading-6 text-foreground"
        >
          <Icon
            icon={entry.icon}
            size={16}
            class="mt-1.5 shrink-0 text-muted-foreground"
          />{say(entry.key)}
        </li>{/each}
    </ul>
  {:else if item.kind === "mention"}
    {#snippet field()}<input
        bind:value={ask}
        aria-label={say("tryMention")}
        placeholder={say("mentionHint")}
        class="h-9 w-full border-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
      />{/snippet}
    {#snippet action()}<Button
        type="submit"
        disabled={!ask.trim() || ask.trim() === handle || asking === "busy"}
        >{#if asking === "busy"}<Spinner class="size-4" />{/if}{say(
          "send",
        )}</Button
      >{/snippet}
    {@render pill(agentFace, mention, field, action)}
    {#if asking === "failed"}<p class="m-0 pt-2 text-xs text-destructive">
        {say("failed")}
      </p>{/if}
  {:else if item.kind === "create"}
    {#if !progress.created}
      {#snippet face()}<Avatar
          subject={{ kind: "room", title: suggested || "·" }}
          size="sm"
          class={suggested ? "" : "opacity-40"}
        />{/snippet}
      {#snippet field()}<input
          bind:value={idea}
          aria-label={say("createAsk")}
          placeholder={say("createPlaceholder")}
          class="h-7 w-full border-0 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
        />{#if suggested}<span
            data-welcome-suggested
            class="truncate text-xs text-muted-foreground"
            >{say("createName", { title: suggested })}</span
          >{/if}{/snippet}
      {#snippet action()}<Button
          type="submit"
          disabled={!idea.trim() || making === "busy"}
          >{#if making === "busy"}<Spinner class="size-4" />{/if}{say(
            "create",
          )}</Button
        >{/snippet}
      {@render pill(face, make, field, action)}
      {#if making === "failed"}<p class="m-0 pt-2 text-xs text-destructive">
          {say("failed")}
        </p>{/if}{/if}
  {:else if item.kind === "created" && progress.created}
    {@const made = progress.created}
    <div>
      <Button variant="outline" onclick={() => onopen(made.id)}
        ><Avatar
          subject={{ kind: "room", title: made.title }}
          size="2xs"
        />{say("openRoom")}</Button
      >
    </div>
  {:else if item.kind === "inbox"}
    <div>
      {#if progress.finished}<Button onclick={oninbox}
          ><Icon icon="inbox-01" size={16} />{say("openInbox")}</Button
        >{:else}<Button
          data-welcome-finish
          onclick={() => {
            session.finish();
            onfinish?.();
          }}><Icon icon="arrow-right" size={16} />{say("seeAll")}</Button
        >{/if}
    </div>
  {/if}
{/snippet}

<section
  data-welcome
  class="flex h-full min-h-0 flex-col md:my-2 md:mr-2 md:rounded-r-surface md:bg-background"
>
  <header
    data-welcome-header
    class={[
      "flex h-13 shrink-0 items-center gap-2 border-b px-5 transition-[opacity,translate,border-color] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      reveal === 0 || reveal === 1
        ? "pointer-events-none -translate-y-2 border-transparent opacity-0"
        : "border-border",
    ]}
  >
    <!-- The welcome's title turns into the DM's (chat's face and name) in place, a crossfade. -->
    <span
      class="grid min-w-0 flex-1 items-center [&>*]:col-start-1 [&>*]:row-start-1"
      data-welcome-title={over ? "dm" : "welcome"}
    >
      <span
        aria-hidden={over}
        class={[
          "flex min-w-0 items-center gap-2 transition-[opacity,translate] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
          over && "pointer-events-none -translate-y-1 opacity-0",
        ]}
        ><Icon icon="stars-01" size={16} /><span class="text-sm font-semibold"
          >{say("row")}</span
        ><span class="truncate text-xs text-muted-foreground"
          >{say("guideNote")}</span
        ></span
      >
      <span
        aria-hidden={!over}
        class={[
          "flex min-w-0 items-center gap-2 transition-[opacity,translate] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
          !over && "pointer-events-none translate-y-1 opacity-0",
        ]}
        ><Avatar subject={{ kind: "chat" }} size="xs" /><span
          class="text-sm font-semibold">{say("guide")}</span
        ><span class="truncate text-xs text-muted-foreground"
          >{say("guideNote")}</span
        ></span
      >
    </span>
    {#if phase === "welcome"}<Badge variant="warning" class="ml-auto shrink-0"
        >{say("preview")}</Badge
      >{/if}
    {#if phone && over}<Button
        size="sm"
        variant="ghost"
        class="ml-auto shrink-0"
        data-welcome-to-inbox
        onclick={() => onfinish?.()}
        ><Icon icon="inbox-01" size={16} />{say("dmEnd")}</Button
      >{/if}
  </header>
  {#if phase === "dm"}<!-- Your DM with @chat: the room's own chat (Chat.svelte) in the room's chat column
       (RoomLayoutFrame's data-room-chat: full width, 24px gutters, at the foot), the welcome's lines as its history. -->
    <div
      bind:this={scroller}
      data-welcome-dm
      class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 md:px-6"
    >
      <Chat
        room={dmRoom}
        thread="main"
        list={history}
        vb={bridge}
        actions={chatActions}
        onloadolder={() => {}}
        live={false}
        rum={false}
      />
    </div>{:else}
    <div
      bind:this={scroller}
      class={[
        "min-h-0 flex-1 overflow-y-auto transition-[padding] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
        phase === "settling" && "px-4 md:px-6",
      ]}
    >
      <!-- The first run's column starts at the top of the page and grows down, as ChatGPT's first run (msg 394). At the
         end it widens to the room's full chat column (its auto margins follow the max-width), and the cards fold. -->
      <div
        class={[
          "mx-auto flex flex-col transition-[max-width,padding] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
          phase === "settling"
            ? "max-w-full px-0 pt-9 pb-6"
            : "max-w-2xl px-3 pt-9 pb-32",
        ]}
      >
        {#each visible as item, i (i)}
          {@const message = messages[i]}
          {@const after = message ? before(i) : undefined}
          <!-- A line of the same speaker right under the last one: 10px between them, so the guide's lines read as lines,
             not one paragraph (Rafael). The name-to-text gap and the gap between groups stay the chat's. -->
          <!-- One spacing rule for the whole conversation (Rafael): 12px between two blocks of one speaker (a line, a
             list, a card, the icon list), before and after a card alike; a new speaker keeps the chat's own gap. -->
          <div
            data-welcome-line={i}
            data-welcome-kind={item.kind}
            class={[
              "scroll-mt-4 animate-in transition-[padding] duration-300 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:0.5rem] motion-reduce:animate-none motion-reduce:transition-none",
              i > 0 &&
                (!message || (after && continues(after, message))) &&
                (phase === "settling" ? "pt-0" : BLOCK_GAP),
            ]}
          >
            {#if message}<Message
                {message}
                previous={after}
                vb={bridge}
                room={chatRoom}
                actions={chatActions}
                still
              />{/if}
            {#if item.kind !== "guide" && item.kind !== "you"}
              <!-- A card goes in the body column of the message above it (the chat's row shape). At the end it folds
                 (its row to 0, faded): the DM's history keeps only what was said. -->
              <div
                class={[
                  "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
                  phase === "settling"
                    ? "grid-rows-[0fr] opacity-0"
                    : "grid-rows-[1fr]",
                ]}
                inert={phase !== "welcome"}
              >
                <!-- Clipped only while it folds: at rest a clip cuts the focus rings, borders and shadows at the card's
                     edges (Rafael: "cortando cards e inputs"). -->
                <div
                  class={["min-h-0", phase !== "welcome" && "overflow-hidden"]}
                >
                  <div class={[MESSAGE_ROW, "px-3"]}>
                    <div class={MESSAGE_AVATAR}></div>
                    <div class="min-w-0 flex-1">{@render line(item)}</div>
                  </div>
                </div>
              </div>{/if}
          </div>
        {/each}
      </div>
    </div>{/if}
  <!-- The app's composer comes up under the DM (its row grows from 0, 300 ms; at once with reduced motion). @chat
       reads no message (it answers nothing, and its channel is receive-only: src/chatChannel.ts), so what you send
       goes to your Inbox, where your agents answer; the line over the composer says so, and the Inbox opens. -->
  <div
    class={[
      "grid shrink-0 transition-[grid-template-rows] duration-300 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      phase === "welcome" ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
    ]}
    inert={phase === "welcome"}
  >
    <div class="min-h-0 overflow-hidden" data-welcome-composer>
      <p
        class="m-0 px-4 pt-2 text-center text-xs text-muted-foreground md:px-6"
      >
        {say("dmFoot")}
      </p>
      <Composer
        room={dmRoom}
        thread="main"
        vb={bridge}
        drafts={dmDrafts}
        request={sendToInbox}
        upload={noUpload}
        navigate={() => {}}
        agents={dmAgents}
      />
    </div>
  </div>
</section>
