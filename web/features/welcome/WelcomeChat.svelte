<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import type { MeData, OrgRoom } from "../../../shared/schemas";
  import { createRoomApi } from "../../app/transport";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import SearchInput from "../../lib/studio/SearchInput.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { createAccountApi } from "../account/api";
  import type { ApplicationLanguage } from "../application/copy";
  import { createHomeApi } from "../home/api";
  import { setupPrompt } from "../smart-inbox/agents";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import ConnectCard from "./ConnectCard.svelte";
  import {
    AGENT_NAME,
    ORG_SEARCH_AT,
    filterRooms,
    lineDelay,
    revealOf,
    roomCards,
    script,
    suggestTitle,
    type WelcomeLine,
    type WelcomeReveal,
  } from "./model";
  import type { WelcomeSession } from "./session";
  /**
   * The welcome conversation (a preview behind `?preview=welcome`): the guide's script in the chat's shape. The first
   * run opens with only this column, at the top of the page; the product comes in around it (AppShell, `onreveal`).
   * Real data where the product has it: your rooms and their last line, the rooms open to your company and joining
   * them, your computers' runner and agents, a first @ to your agent in your own DM, making a room. The guide itself is
   * a script (model.ts). Quiet on purpose (Rafael, msg 394): room between the speakers, few boxes, a card only where
   * there is something to do.
   */
  let {
    session,
    me,
    lang,
    onopen,
    oninbox,
    onrooms,
    onreveal,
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
  } = $props();
  const view = untrack(() => session.state);
  const say = (key: WelcomeCopyKey, vars?: Record<string, string | number>) =>
    welcomeText(lang, key, vars);
  const first = $derived((me.name || me.email).split(/\s+/)[0] ?? "");
  const progress = $derived($view.progress),
    live = $derived($view.live);
  const client = $derived(progress.pick ? AGENT_NAME[progress.pick] : "");
  const lines = $derived(script(progress, live, say("skip")));
  // The guide's lines come one after another, as typed (a first run, or a new step); a conversation you come back to
  // shows at once.
  let shown = $state(
    untrack(() =>
      progress.pick || progress.skipped ? script(progress, live, "").length : 1,
    ),
  );
  const visible = $derived(lines.slice(0, shown));
  const reduced = prefersReducedMotion;
  const typing = $derived(
    shown < lines.length && lines[shown]?.kind === "guide",
  );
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
        return say(item.key, { name: first, client });
      case "you":
        return item.text;
      case "agent":
        return say("agentHello", { name: first });
      case "connect":
      case "prompt":
      case "machine":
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
  $effect(() => {
    onreveal?.(reveal);
  });
  // Who speaks: a line opens a new group (name and face) when its speaker changes; the guide's cards belong to it.
  const speaker = (line: WelcomeLine | undefined) =>
    !line
      ? null
      : line.kind === "you"
        ? "you"
        : line.kind === "agent"
          ? "agent"
          : "guide";
  const rooms = $derived(roomCards(me.books));
  const prompt = setupPrompt(location.origin);
  let copied = $state<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      if (!navigator.clipboard) throw Error("unavailable");
      await navigator.clipboard.writeText(prompt);
      copied = "done";
    } catch {
      copied = "failed";
    }
  }
  // The rooms open to your company that you did not join: a list that scrolls, with a search past six.
  const account = createAccountApi(),
    home = createHomeApi();
  let open = $state<OrgRoom[] | null>(null),
    query = $state(""),
    joined = $state<Set<string>>(new Set()),
    joining = $state<string | null>(null);
  const openShown = $derived(filterRooms(open ?? [], query));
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
  // A first @: sent to your agent in your own DM (the room you have with yourself and your agents).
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
      await createRoomApi(me.dm).postMessage({ text });
      session.mentioned(text);
      asking = "idle";
    } catch {
      asking = "failed";
    }
  }
  onMount(() => {
    const stop = session.watch();
    account
      .orgRooms(AbortSignal.timeout(15_000))
      .then((r) => (open = r.rooms))
      .catch(() => (open = []));
    return stop;
  });
  // The newest line in view once the conversation is taller than the page.
  let scroller = $state<HTMLElement | null>(null);
  $effect(() => {
    void visible.length;
    if (scroller && scroller.scrollHeight > scroller.clientHeight)
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  });
  const HOW: { icon: IconName; key: WelcomeCopyKey }[] = [
    { icon: "message-circle-01", key: "howThreads" },
    { icon: "file-02", key: "howDoc" },
    { icon: "at-sign", key: "howMention" },
  ];
</script>

{#snippet guideFace()}<span
    class="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground"
    ><Icon icon="cube-01" size={16} /></span
  >{/snippet}
{#snippet youFace()}<Avatar
    subject={{
      kind: "person",
      email: me.email,
      version: me.avatar,
      name: me.name ?? undefined,
    }}
    size="sm"
  />{/snippet}
{#snippet agentFace()}<Avatar
    subject={{ kind: "agent", via: progress.pick ?? "claude" }}
    size="sm"
  />{/snippet}
{#snippet head(face: Snippet, name: string)}
  <div class="flex items-center gap-3">
    {@render face()}<span class="text-sm font-medium">{name}</span>
  </div>
{/snippet}
{#snippet text(body: string)}<p
    class="m-0 pl-11 text-[15px] leading-7 text-foreground/90"
  >
    {body}
  </p>{/snippet}
{#snippet card(content: Snippet)}
  <div
    class="ml-11 flex max-w-xl flex-col gap-3 rounded-2xl bg-card p-4 shadow-edge"
  >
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
    class="ml-11 flex max-w-xl items-center gap-3 rounded-2xl bg-card py-2 pr-2 pl-3 shadow-edge focus-within:shadow-md"
    onsubmit={submit}
  >
    {@render face()}
    <div class="flex min-w-0 flex-1 flex-col">{@render field()}</div>
    {@render action()}
  </form>
{/snippet}

{#snippet line(item: WelcomeLine)}
  {#if item.kind === "guide"}
    {@render text(say(item.key, { name: first, client }))}
  {:else if item.kind === "you"}
    {@render text(item.text)}
  {:else if item.kind === "agent"}
    {@render text(say("agentHello", { name: first }))}
  {:else if item.kind === "connect"}
    <div class="ml-11 max-w-xl">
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
      <div class="flex items-center gap-2">
        <code
          class="min-w-0 flex-1 truncate rounded-control bg-muted px-3 py-2 font-mono text-xs"
          >{prompt}</code
        ><Button size="sm" onclick={copy}
          ><Icon
            icon={copied === "done" ? "check" : "copy-01"}
            size={14}
          />{say(copied === "done" ? "copied" : "copyPrompt")}</Button
        >
      </div>
      {#if copied === "failed"}<p class="m-0 text-xs text-destructive">
          {say("copyFailed")}
        </p>{/if}
      {#if live.online}<p
          data-welcome-online
          class="m-0 flex items-center gap-2 text-sm font-medium text-success"
        >
          <Icon icon="check-circle" size={16} />{say("online")} · @{live.online}
        </p>{:else if live.late}<p
          class="m-0 flex items-center gap-2 text-sm text-warning"
        >
          <Icon icon="alert-circle" size={16} />{say("notYet")}
        </p>{:else}<p
          class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
        >
          <Spinner class="size-4" />{say("waiting", { client })}
        </p>{/if}
    {/snippet}
    {@render card(body)}
  {:else if item.kind === "machine" && live.machine && progress.pick}
    {@render text(say("found", { client, machine: live.machine.name }))}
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
      class="m-0 ml-9 flex max-w-xl list-none flex-col p-0"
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
        </li>{:else}<li class="px-2 text-sm text-muted-foreground">
          {say("roomsNone")}
        </li>{/each}
    </ul>
  {:else if item.kind === "org"}
    <div class="ml-11 flex max-w-xl flex-col gap-2" data-welcome-org>
      {#if (open?.length ?? 0) > ORG_SEARCH_AT}<SearchInput
          bind:value={query}
          placeholder={say("orgSearch")}
        />{/if}
      {#if open === null}<Spinner class="size-4 text-muted-foreground" />
      {:else if !open.length}<p class="m-0 text-sm text-muted-foreground">
          {say("orgNone")}
        </p>
      {:else}<ul
          class="m-0 flex max-h-72 list-none flex-col overflow-y-auto overscroll-contain rounded-2xl bg-muted/50 p-1.5"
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
    <ul class="m-0 ml-11 flex max-w-xl list-none flex-col gap-2.5 p-0">
      {#each HOW as entry (entry.key)}<li
          class="flex items-start gap-3 text-[15px] leading-7 text-foreground/90"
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
    {#if asking === "failed"}<p class="m-0 ml-11 text-xs text-destructive">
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
      {#if making === "failed"}<p class="m-0 ml-11 text-xs text-destructive">
          {say("failed")}
        </p>{/if}{/if}
  {:else if item.kind === "created" && progress.created}
    {@const made = progress.created}
    <div class="ml-11">
      <Button variant="outline" onclick={() => onopen(made.id)}
        ><Avatar
          subject={{ kind: "room", title: made.title }}
          size="2xs"
        />{say("openRoom")}</Button
      >
    </div>
  {:else if item.kind === "inbox"}
    <div class="ml-11">
      {#if progress.finished}<Button onclick={oninbox}
          ><Icon icon="inbox-01" size={16} />{say("openInbox")}</Button
        >{:else}<Button data-welcome-finish onclick={() => session.finish()}
          ><Icon icon="arrow-right" size={16} />{say("seeAll")}</Button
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
    <Icon icon="stars-01" size={16} /><span class="text-sm font-semibold"
      >{say("row")}</span
    ><span class="text-xs text-muted-foreground">{say("guideNote")}</span>
    <Badge variant="warning" class="ml-auto">{say("preview")}</Badge>
  </header>
  <div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto">
    <!-- The first run's column starts at the top of the page and grows down, as ChatGPT's first run (msg 394). -->
    <div class="mx-auto flex max-w-2xl flex-col px-6 pt-14 pb-32">
      {#each visible as item, i (i)}
        {@const who = speaker(item)}
        {@const opens = who !== speaker(visible[i - 1])}
        <div
          class={[
            "flex flex-col gap-2.5 animate-in duration-300 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:0.5rem] motion-reduce:animate-none",
            i === 0 ? "" : opens ? "mt-12" : "mt-6",
          ]}
        >
          {#if opens}{@render head(
              who === "you" ? youFace : who === "agent" ? agentFace : guideFace,
              who === "you"
                ? me.name || me.email
                : who === "agent"
                  ? `@${live.online ?? progress.pick}`
                  : say("guide"),
            )}{/if}
          {@render line(item)}
        </div>
      {/each}
      {#if typing}<div
          data-welcome-typing
          class={[
            "flex items-center gap-3 animate-in duration-200 [--tw-enter-opacity:0] motion-reduce:animate-none",
            speaker(visible.at(-1)) === "guide" ? "mt-6 pl-11" : "mt-12",
          ]}
        >
          {#if speaker(visible.at(-1)) !== "guide"}{@render guideFace()}{/if}<span
            class="flex items-center gap-1"
            aria-label={say("guide")}
            >{#each [0, 1, 2] as dot (dot)}<span
                class="size-1.5 animate-pulse rounded-full bg-muted-foreground/60"
              ></span>{/each}</span
          >
        </div>{/if}
    </div>
  </div>
</section>
