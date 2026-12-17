<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { setupPrompt } from "../smart-inbox/agents";
  import { flowText, type FlowCopyKey } from "./copy";
  import type { FrameId } from "./model";

  /** One proposed screen of the chat-first onboarding, at 1440x900, drawn with the app's components and mock data. */
  let { id, lang }: { id: FrameId; lang: ApplicationLanguage } = $props();
  const say = (key: FlowCopyKey) => flowText(lang, key);
  const prompt = setupPrompt("https://chat.decocms.com");
  const ROOMS_IN = [
    { title: "Lançamento do site novo", note: "Bia, Rui · 2 agents" },
    { title: "Produto · Roadmap", note: "Rui, Lia · 1 agent" },
  ];
  const ROOMS_OPEN = [
    { title: "Infra e custos", note: "Lia · aberta pra empresa" },
  ];
  const HOW: { icon: IconName; key: FlowCopyKey }[] = [
    { icon: "message-circle-01", key: "howThreads" },
    { icon: "file-02", key: "howDoc" },
    { icon: "at-sign", key: "howMention" },
  ];
  const skipped = $derived(id === "skip");
</script>

{#snippet guide(lines: FlowCopyKey[])}
  <div class="flex gap-3">
    <!-- The guide is chat, the room's built-in agent: its own face (Avatar kind "chat", #1320). -->
    <Avatar subject={{ kind: "chat" }} size="base" class="shrink-0" />
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <div class="flex items-baseline gap-2">
        <span class="text-sm font-semibold">{say("guide")}</span><span
          class="text-xs text-muted-foreground">{say("now")}</span
        >
      </div>
      {#each lines as line (line)}<p class="m-0 text-sm leading-6">
          {say(line)}
        </p>{/each}
    </div>
  </div>
{/snippet}

{#snippet agentLine(name: string, line: FlowCopyKey)}
  <div class="flex gap-3">
    <Avatar subject={{ kind: "agent", via: "claude" }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex items-baseline gap-2">
        <span class="text-sm font-semibold">{name}</span><span
          class="text-xs text-muted-foreground">{say("now")}</span
        >
      </div>
      <p class="m-0 text-sm leading-6">{say(line)}</p>
    </div>
  </div>
{/snippet}

{#snippet personLine(name: string, text: string)}
  <div class="flex gap-3">
    <Avatar subject={{ kind: "person", name }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex items-baseline gap-2">
        <span class="text-sm font-semibold">{name}</span><span
          class="text-xs text-muted-foreground">{say("now")}</span
        >
      </div>
      <p class="m-0 text-sm leading-6">{text}</p>
    </div>
  </div>
{/snippet}

{#snippet inline(content: Snippet)}
  <div
    class="ml-11 flex max-w-xl flex-col gap-3 rounded-xl bg-card p-4 shadow-edge"
  >
    {@render content()}
  </div>
{/snippet}

{#snippet pick()}
  <div class="ml-11 flex flex-wrap items-center gap-2">
    <Button variant="outline"
      ><Avatar subject={{ kind: "agent", via: "claude" }} size="2xs" />Claude
      Code</Button
    ><Button variant="outline"
      ><Avatar
        subject={{ kind: "agent", via: "codex" }}
        size="2xs"
      />Codex</Button
    ><Button variant="ghost">{say("skip")}</Button><span
      class="text-xs text-muted-foreground">{say("skipNote")}</span
    >
  </div>
{/snippet}

{#snippet promptCard(state: "copy" | "wait" | "late" | "online")}
  {#snippet body()}
    <div class="flex items-center gap-2">
      <code
        class="min-w-0 flex-1 truncate rounded-control bg-muted px-3 py-2 font-mono text-xs"
        >{prompt}</code
      ><Button size="sm"
        ><Icon icon={state === "copy" ? "copy-01" : "check"} size={14} />{say(
          state === "copy" ? "copyPrompt" : "copied",
        )}</Button
      >
    </div>
    {#if state === "online"}<p
        class="m-0 flex items-center gap-2 text-sm font-medium text-success"
      >
        <Icon icon="check-circle" size={16} />{say("online")} · @claude
      </p>{:else if state === "late"}<p
        class="m-0 flex items-center gap-2 text-sm text-warning"
      >
        <Icon icon="alert-circle" size={16} />{say("notYet")}
      </p>{:else}<p
        class="m-0 flex items-center gap-2 text-sm text-muted-foreground"
      >
        <Spinner class="size-4" />{say("waiting")}
      </p>{/if}
  {/snippet}
  {@render inline(body)}
{/snippet}

{#snippet deskCard(state: "found" | "starting")}
  {#snippet body()}
    <div class="flex items-center gap-3">
      <Avatar subject={{ kind: "agent", via: "claude" }} size="base" />
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="text-sm font-semibold">Claude Code 2.1</span>
        <span class="text-xs text-muted-foreground">MacBook da Ana</span>
      </div>
      {#if state === "found"}<Button>{say("connect")}</Button>{:else}<span
          class="flex items-center gap-2 text-sm text-muted-foreground"
          ><Spinner class="size-4" />{say("starting")}</span
        >{/if}
    </div>
    {#if state === "found"}<Button size="xs" variant="ghost" class="self-start"
        ><Avatar subject={{ kind: "agent", via: "codex" }} size="2xs" />{say(
          "useCodex",
        )}</Button
      >{/if}
  {/snippet}
  {@render inline(body)}
{/snippet}

{#snippet roomCard(title: string, note: string, action: FlowCopyKey)}
  <div
    class="flex items-center gap-3 rounded-lg bg-background p-2.5 shadow-edge"
  >
    <Avatar subject={{ kind: "room", title }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium">{title}</span>
      <span class="truncate text-xs text-muted-foreground">{note}</span>
    </div>
    <Button size="sm" variant={action === "join" ? "outline" : "default"}
      >{say(action)}</Button
    >
  </div>
{/snippet}

{#snippet conversation()}
  {#if id === "welcome"}
    {@render guide(["g1", "g2", "g3"])}
    {@render pick()}
  {:else if id === "webCopy" || id === "webWait"}
    {@render guide(["g3"])}
    {@render personLine(say("you"), "Claude Code")}
    {@render guide(["webCopy"])}
    {@render promptCard(id === "webCopy" ? "copy" : "late")}
    {#if id === "webWait"}
      {@render guide(["webHelp"])}
      <div class="ml-11 flex gap-2">
        <Button size="sm" variant="outline"
          ><Icon icon="copy-01" size={14} />{say("copyAgain")}</Button
        ><Button size="sm" variant="ghost">{say("skip")}</Button>
      </div>
    {/if}
  {:else if id === "deskFound" || id === "deskWait"}
    {@render guide(["g3"])}
    {@render personLine(say("you"), "Claude Code")}
    {@render guide(["deskFound"])}
    {@render deskCard(id === "deskFound" ? "found" : "starting")}
    {#if id === "deskWait"}
      <div class="flex items-center gap-3 text-xs text-muted-foreground">
        <span class="h-px flex-1 bg-border"></span>{say("ifMissing")}<span
          class="h-px flex-1 bg-border"
        ></span>
      </div>
      {@render guide(["deskMissing"])}
      <div class="ml-11 flex gap-2">
        <Button size="sm" variant="outline"
          ><Icon icon="refresh-cw-01" size={14} />{say("searchAgain")}</Button
        ><Button size="sm" variant="outline"
          ><Icon icon="link-external-01" size={14} />{say("howInstall")}</Button
        ><Button size="sm" variant="ghost">{say("skip")}</Button>
      </div>
    {/if}
  {:else if id === "online"}
    {@render personLine(say("you"), "Claude Code")}
    {@render guide(["webCopy"])}
    {@render promptCard("online")}
    {@render agentLine("@claude", "agentHello")}
    {@render guide(["showChat"])}
  {:else if id === "rooms"}
    {@render agentLine("@claude", "agentHello")}
    {@render guide(["showChat", "roomsIn"])}
    <div class="ml-11 flex max-w-xl flex-col gap-2">
      {#each ROOMS_IN as room (room.title)}{@render roomCard(
          room.title,
          room.note,
          "open",
        )}{/each}
    </div>
    {@render guide(["roomsOpen"])}
    <div class="ml-11 flex max-w-xl flex-col gap-2">
      {#each ROOMS_OPEN as room (room.title)}{@render roomCard(
          room.title,
          room.note,
          "join",
        )}{/each}
    </div>
  {:else if id === "howTo"}
    {@render guide(["howTitle"])}
    {#snippet how()}
      {#each HOW as item (item.key)}<p
          class="m-0 flex items-start gap-2.5 text-sm"
        >
          <Icon
            icon={item.icon}
            size={16}
            class="mt-0.5 shrink-0 text-muted-foreground"
          />{say(item.key)}
        </p>{/each}
    {/snippet}
    {@render inline(how)}
    {@render guide(["createAsk"])}
    {@render personLine(say("you"), say("createReply"))}
    {@render guide(["created"])}
    <div class="ml-11 max-w-xl">
      {@render roomCard(say("newRoom"), say("newRoomNote"), "openRoom")}
    </div>
  {:else if id === "skip"}
    {@render personLine("Bia Souza", say("skipBia"))}
    {@render agentLine("@claude-da-bia", "skipBiaAgent")}
    {@render personLine(say("you"), say("skipAna"))}
  {/if}
{/snippet}

<div
  class="flex size-full overflow-hidden rounded-2xl bg-background text-foreground"
>
  <nav class="flex w-14 shrink-0 flex-col items-center gap-3 bg-sidebar py-3">
    <span
      class="flex size-9 items-center justify-center rounded-lg bg-brand text-brand-foreground"
      ><Icon icon="cube-01" size={18} /></span
    >
    {#each ROOMS_IN as room (room.title)}<Avatar
        subject={{ kind: "room", title: room.title }}
        size="md"
      />{/each}
    <span
      class="flex size-9 items-center justify-center rounded-lg text-muted-foreground"
      ><Icon icon="plus" size={18} /></span
    >
  </nav>
  <aside
    class="flex w-68 shrink-0 flex-col border-r border-border bg-sidebar px-2 py-3"
  >
    <div
      class={[
        "flex h-9 items-center gap-2 rounded-lg px-2 text-sm",
        !skipped && "bg-sidebar-accent font-medium",
      ]}
    >
      <Icon icon="stars-01" size={16} />{say("welcomeRoom")}
    </div>
    <p class="m-0 mt-4 px-2 pb-1 text-xs text-muted-foreground">
      {say("yourRooms")}
    </p>
    {#each ROOMS_IN as room, i (room.title)}<div
        class={[
          "flex h-9 items-center gap-2 rounded-lg px-2 text-sm",
          skipped && i === 0 && "bg-sidebar-accent font-medium",
        ]}
      >
        <Avatar subject={{ kind: "room", title: room.title }} size="xs" /><span
          class="truncate">{room.title}</span
        >
      </div>{/each}
    <div class="mt-auto flex flex-col gap-2">
      {#if skipped}<div
          class="flex items-center gap-2.5 rounded-xl bg-card p-2.5 shadow-edge"
        >
          <span
            class="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground"
            ><Icon icon="cpu-chip-01" size={16} /></span
          >
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="text-sm font-medium">{say("nudge")}</span><span
              class="text-xs text-muted-foreground">{say("nudgeNote")}</span
            >
          </div>
          <Button size="xs">{say("connect")}</Button>
        </div>{/if}
      <div class="flex items-center gap-2.5 px-2 py-1.5">
        <Avatar subject={{ kind: "person", name: say("you") }} size="sm" /><span
          class="text-sm font-medium">{say("you")}</span
        >
      </div>
    </div>
  </aside>
  <main class="flex min-w-0 flex-1 flex-col">
    <header
      class="flex h-13 shrink-0 items-center gap-2 border-b border-border px-5"
    >
      {#if skipped}<Avatar
          subject={{ kind: "room", title: say("skipRoom") }}
          size="xs"
        /><span class="text-sm font-semibold">{say("skipRoom")}</span
        >{:else}<Icon icon="stars-01" size={16} /><span
          class="text-sm font-semibold">{say("welcomeRoom")}</span
        ><span class="text-xs text-muted-foreground">{say("guideNote")}</span
        >{/if}
      <Badge variant="warning" class="ml-auto">{say("proposal")}</Badge>
    </header>
    <div
      class="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden px-8 py-6"
    >
      {@render conversation()}
    </div>
    <div class="px-8 pb-6">
      <div
        class="flex h-12 items-center rounded-xl bg-card px-4 text-sm text-muted-foreground shadow-edge"
      >
        {say("composer")}
      </div>
    </div>
  </main>
</div>
