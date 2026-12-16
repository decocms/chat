<script lang="ts">
  import { onMount, untrack, type Snippet } from "svelte";
  import type { MeData, OrgRoom } from "../../../shared/schemas";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import Input from "../../lib/studio/Input.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { createAccountApi } from "../account/api";
  import type { ApplicationLanguage } from "../application/copy";
  import { createHomeApi } from "../home/api";
  import { setupPrompt } from "../smart-inbox/agents";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import ConnectCard from "./ConnectCard.svelte";
  import {
    AGENT_NAME,
    lineDelay,
    revealOf,
    roomCards,
    script,
    type WelcomeReveal,
  } from "./model";
  import type { WelcomeSession } from "./session";
  /**
   * The welcome conversation (a preview behind `?preview=welcome`): the guide's script in the chat's shape, beside the
   * Inbox's sidebar, where its row "Boas-vindas" opened it. Real data where the product has it: your rooms, the rooms
   * open to your company, your computers' runner and agents, making a room. The guide itself is a script (model.ts).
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
  // shows at once. Lines that come later (an answer, the agent online) keep that pace.
  let shown = $state(
    untrack(() =>
      progress.pick || progress.skipped ? script(progress, live, "").length : 1,
    ),
  );
  const visible = $derived(lines.slice(0, shown));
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
    const timer = setTimeout(() => (shown += 1), lineDelay(next));
    return () => clearTimeout(timer);
  });
  const reveal = $derived(revealOf(progress, visible));
  $effect(() => {
    onreveal?.(reveal);
  });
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
  // The rooms open to your company that you did not join (the onboarding's list).
  const account = createAccountApi(),
    home = createHomeApi();
  let open = $state<OrgRoom[]>([]);
  let joining = $state<string | null>(null);
  async function join(room: string) {
    joining = room;
    try {
      await account.joinOrg(room, AbortSignal.timeout(15_000));
      onrooms();
      onopen(room);
    } catch {
      joining = null;
    }
  }
  let idea = $state(""),
    making = $state<"idle" | "busy" | "failed">("idle");
  async function make(event: SubmitEvent) {
    event.preventDefault();
    const text = idea.trim();
    if (!text || making === "busy") return;
    making = "busy";
    try {
      const made = await home.startRoom(text, AbortSignal.timeout(30_000));
      session.created({ id: made.id, title: text });
      onrooms();
      making = "idle";
    } catch {
      making = "failed";
    }
  }
  onMount(() => {
    const stop = session.watch();
    account
      .orgRooms(AbortSignal.timeout(15_000))
      .then((r) => (open = r.rooms.slice(0, 3)))
      .catch(() => {});
    return stop;
  });
  // The newest line in view: the conversation grows at its foot, as a chat does.
  let scroller = $state<HTMLElement | null>(null);
  $effect(() => {
    void visible.length;
    scroller?.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  });
  const HOW: { icon: IconName; key: WelcomeCopyKey }[] = [
    { icon: "message-circle-01", key: "howThreads" },
    { icon: "file-02", key: "howDoc" },
    { icon: "at-sign", key: "howMention" },
  ];
</script>

{#snippet who(
  avatar: Snippet,
  name: string,
  body: Snippet,
  tone: "guide" | "other" = "other",
)}
  <div class="flex gap-3" data-welcome-line={tone}>
    <div class="shrink-0 pt-0.5">{@render avatar()}</div>
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex items-baseline gap-2">
        <span class="text-sm font-semibold">{name}</span><span
          class="text-xs text-muted-foreground">{say("now")}</span
        >
      </div>
      {@render body()}
    </div>
  </div>
{/snippet}
{#snippet guideFace()}<span
    class="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground"
    ><Icon icon="cube-01" size={16} /></span
  >{/snippet}
{#snippet card(content: Snippet)}
  <div
    class="ml-11 flex max-w-xl flex-col gap-3 rounded-xl bg-card p-4 shadow-edge"
  >
    {@render content()}
  </div>
{/snippet}
{#snippet roomRow(
  title: string,
  note: string,
  action: WelcomeCopyKey,
  go: () => void,
  busy = false,
)}
  <div
    class="flex items-center gap-3 rounded-lg bg-background p-2.5 shadow-edge"
  >
    <Avatar subject={{ kind: "room", title }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium">{title}</span>
      {#if note}<span class="truncate text-xs text-muted-foreground"
          >{note}</span
        >{/if}
    </div>
    <Button
      size="sm"
      variant={action === "join" ? "outline" : "default"}
      disabled={busy}
      onclick={go}
      >{#if busy}<Spinner class="size-3.5" />{/if}{say(action)}</Button
    >
  </div>
{/snippet}

{#snippet line(item: (typeof lines)[number])}
  {#if item.kind === "guide"}
    {#snippet text()}<p class="m-0 text-sm leading-6">
        {say(item.key, { name: first, client })}
      </p>{/snippet}
    {@render who(guideFace, say("guide"), text, "guide")}
  {:else if item.kind === "you"}
    {#snippet face()}<Avatar
        subject={{
          kind: "person",
          email: me.email,
          version: me.avatar,
          name: me.name ?? undefined,
        }}
        size="sm"
      />{/snippet}
    {#snippet text()}<p class="m-0 text-sm leading-6">{item.text}</p>{/snippet}
    {@render who(face, me.name || me.email, text)}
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
    {#snippet text()}<p class="m-0 text-sm leading-6">
        {say("found", { client, machine: live.machine?.name ?? "" })}
      </p>{/snippet}
    {@render who(guideFace, say("guide"), text, "guide")}
    {#snippet body()}
      <div class="flex items-center gap-3">
        <Avatar subject={{ kind: "agent", via: progress.pick }} size="base" />
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="text-sm font-semibold">{client}</span>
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
  {:else if item.kind === "agent" && progress.pick}
    {#snippet face()}<Avatar
        subject={{ kind: "agent", via: progress.pick }}
        size="sm"
      />{/snippet}
    {#snippet text()}<p class="m-0 text-sm leading-6">
        {say("agentHello", { name: first })}
      </p>{/snippet}
    {@render who(face, `@${live.online ?? progress.pick}`, text)}
  {:else if item.kind === "rooms"}
    <div class="ml-11 flex max-w-xl flex-col gap-2" data-welcome-rooms>
      {#each rooms as room (room.id)}{@render roomRow(
          room.title ?? "",
          "",
          "open",
          () => onopen(room.id),
        )}{:else}<p class="m-0 text-sm text-muted-foreground">
          {say("roomsNone")}
        </p>{/each}
      {#if open.length}<p class="m-0 mt-2 text-sm">{say("roomsOpen")}</p>
        {#each open as room (room.id)}{@render roomRow(
            room.title,
            room.people === 1
              ? say("person")
              : say("people", { count: room.people }),
            "join",
            () => void join(room.id),
            joining === room.id,
          )}{/each}{/if}
    </div>
  {:else if item.kind === "how"}
    {#snippet body()}
      {#each HOW as entry (entry.key)}<p
          class="m-0 flex items-start gap-2.5 text-sm"
        >
          <Icon
            icon={entry.icon}
            size={16}
            class="mt-0.5 shrink-0 text-muted-foreground"
          />{say(entry.key)}
        </p>{/each}
    {/snippet}
    {@render card(body)}
  {:else if item.kind === "create"}
    {#if !progress.created}<form
        class="ml-11 flex max-w-xl items-center gap-2"
        onsubmit={make}
      >
        <Input
          bind:value={idea}
          placeholder={say("createHint")}
          aria-label={say("createAsk")}
          class="flex-1"
        /><Button type="submit" disabled={!idea.trim() || making === "busy"}
          >{#if making === "busy"}<Spinner class="size-4" />{say(
              "creating",
            )}{:else}{say("create")}{/if}</Button
        >
      </form>
      {#if making === "failed"}<p class="m-0 ml-11 text-xs text-destructive">
          {say("failed")}
        </p>{/if}{/if}
  {:else if item.kind === "created" && progress.created}
    {@const made = progress.created}
    <div class="ml-11 max-w-xl">
      {@render roomRow(made.title, "", "openRoom", () => onopen(made.id))}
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
    <div
      class="mx-auto flex min-h-full max-w-3xl flex-col justify-end gap-4 px-8 py-6"
    >
      {#each visible as item, i (i)}<div
          class="flex flex-col gap-4 animate-in duration-300 ease-out [--tw-enter-opacity:0] [--tw-enter-translate-y:0.5rem] motion-reduce:animate-none"
        >
          {@render line(item)}
        </div>{/each}
      {#if typing}<div
          data-welcome-typing
          class="flex items-center gap-3 animate-in duration-200 [--tw-enter-opacity:0] motion-reduce:animate-none"
        >
          {@render guideFace()}<span
            class="flex items-center gap-2 text-sm text-muted-foreground"
            ><Spinner class="size-3.5" />{say("guide")}</span
          >
        </div>{/if}
    </div>
  </div>
</section>
