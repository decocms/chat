<script lang="ts">
  import type { ApplicationLanguage } from "../application/copy";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { flowText, type FlowCopyKey } from "./copy";
  import type { FlowFrame } from "./model";

  /** One screen of the onboarding flow preview, drawn with the app's components and mock data. */
  let { frame, lang }: { frame: FlowFrame; lang: ApplicationLanguage } =
    $props();
  const say = (key: FlowCopyKey) => flowText(lang, key);
  /** What setup.sh prints (public/setup.sh): its own words, not translated. */
  const SETUP_STEPS = [
    "1/6 deco.chat app and its deco-chat CLI",
    "2/6 deco-chat in Claude Code",
    "3/6 herdr (where your Claudes open, herdr.dev)",
    "4/6 herdr-core (the terminals your agents run in)",
    "5/6 Connect this computer",
    "6/6 deco.chat app (menu bar)",
  ];
  const OFFERS: { icon: IconName; title: FlowCopyKey; note: FlowCopyKey }[] = [
    { icon: "inbox-01", title: "offerMorning", note: "offerMorningNote" },
    { icon: "folder-plus", title: "offerProject", note: "offerProjectNote" },
    { icon: "phone-01", title: "offerPhone", note: "offerPhoneNote" },
    { icon: "users-01", title: "offerTeam", note: "offerTeamNote" },
  ];
  const STEPS: { key: FlowCopyKey; done: boolean }[] = [
    { key: "checkAgent", done: true },
    { key: "checkReview", done: true },
    { key: "checkProject", done: true },
    { key: "checkPhone", done: false },
    { key: "checkTeam", done: false },
  ];
</script>

{#snippet script(lines: FlowCopyKey[])}
  <div class="flex gap-2.5">
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-foreground"
      ><Icon icon="cube-01" size={16} /></span
    >
    <div class="flex min-w-0 flex-col gap-1">
      <div class="flex items-center gap-1.5 text-xs font-medium">
        {say("script")}<Badge variant="muted" size="sm"
          >{say("scriptBadge")}</Badge
        >
      </div>
      {#each lines as line (line)}<p class="m-0 text-sm text-foreground">
          {say(line)}
        </p>{/each}
    </div>
  </div>
{/snippet}

{#snippet agent(lines: FlowCopyKey[])}
  <div class="flex gap-2.5">
    <Avatar subject={{ kind: "agent", via: "claude" }} size="chat" />
    <div class="flex min-w-0 flex-col gap-1">
      <div class="text-xs font-medium">@claude</div>
      {#each lines as line (line)}<p class="m-0 text-sm text-foreground">
          {say(line)}
        </p>{/each}
    </div>
  </div>
{/snippet}

{#snippet person(line: string)}
  <div class="flex justify-end">
    <p class="m-0 rounded-2xl bg-muted px-3 py-2 text-sm text-foreground">
      {line}
    </p>
  </div>
{/snippet}

{#snippet composer()}
  <div
    class="mt-auto flex h-10 shrink-0 items-center rounded-xl bg-card px-3 text-sm text-muted-foreground shadow-edge"
  >
    {say("composer")}
  </div>
{/snippet}

{#snippet codeLine(code: string)}
  <div class="flex items-center gap-2">
    <code
      class="min-w-0 flex-1 truncate rounded-control bg-muted px-2.5 py-1.5 font-mono text-xs text-foreground"
      >{code}</code
    ><Button size="xs" variant="outline"
      ><Icon icon="copy-01" size={12} />{say("copy")}</Button
    >
  </div>
{/snippet}

{#snippet check(done: boolean, key: FlowCopyKey, busy = false)}
  <li class="flex items-center gap-2 text-sm">
    {#if busy}<Spinner
        class="size-4 text-muted-foreground"
      />{:else if done}<Icon
        icon="check-circle"
        size={16}
        class="text-success"
      />{:else}<Icon
        icon="circle"
        size={16}
        class="text-muted-foreground"
      />{/if}
    <span class={done ? "text-foreground" : "text-muted-foreground"}
      >{say(key)}</span
    >
    {#if busy}<span class="text-xs text-muted-foreground">{say("waiting")}</span
      >{/if}
  </li>
{/snippet}

{#snippet body()}
  {#if frame.id === "start"}
    <div class="flex min-h-0 flex-1 flex-col gap-4 p-5">
      {@render script(["hello", "what", "whichAgent"])}
      <div class="flex flex-wrap gap-2 pl-9.5">
        <Button size="sm" variant="outline"
          ><Avatar subject={{ kind: "agent", via: "claude" }} size="sm" />Claude
          Code</Button
        ><Button size="sm" variant="outline"
          ><Avatar
            subject={{ kind: "agent", via: "codex" }}
            size="sm"
          />Codex</Button
        ><Button size="sm" variant="ghost">{say("noAgent")}</Button>
      </div>
      {@render composer()}
    </div>
  {:else if frame.id === "webPath"}
    <div class="flex min-h-0 flex-1 flex-col gap-3 p-5">
      {@render person("Claude Code")}
      {@render script(["webIntro"])}
      <div class="flex flex-col gap-2 pl-9.5">
        <div class="flex flex-col gap-2 rounded-xl bg-card p-3 shadow-edge">
          <div class="flex items-center gap-2 text-sm font-medium">
            <Icon icon="download-01" size={16} />{say("pathApp")}<Badge
              variant="lime"
              size="sm">{say("recommended")}</Badge
            >
          </div>
          <p class="m-0 text-xs text-muted-foreground">{say("pathAppNote")}</p>
          {@render codeLine(
            "curl -fsSL https://chat.decocms.com/setup.sh | sh",
          )}
        </div>
        <div class="flex flex-col gap-2 rounded-xl bg-card p-3 shadow-edge">
          <div class="flex items-center gap-2 text-sm font-medium">
            <Avatar subject={{ kind: "agent", via: "claude" }} size="sm" />{say(
              "pathCode",
            )}
          </div>
          <p class="m-0 text-xs text-muted-foreground">{say("pathCodeNote")}</p>
          {@render codeLine(
            "Read https://chat.decocms.com/llms.txt and set up deco.chat",
          )}
        </div>
      </div>
    </div>
  {:else if frame.id === "webTerminal"}
    <div class="flex min-h-0 flex-1 gap-4 bg-muted p-5">
      <div
        class="flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl bg-foreground p-4 font-mono text-xs text-background"
      >
        <p class="m-0 opacity-60">
          $ curl -fsSL https://chat.decocms.com/setup.sh | sh
        </p>
        {#each SETUP_STEPS as line, i (line)}<p
            class={["m-0 flex items-center gap-1.5", i === 4 && "font-bold"]}
          >
            <Icon icon="check" size={12} />{line}
          </p>{/each}
      </div>
      <div class="flex w-64 shrink-0 flex-col gap-3">
        <div
          class="flex flex-col gap-3 rounded-xl bg-card p-4 text-sm shadow-edge"
        >
          <span
            class="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground"
            ><Icon icon="cube-01" size={18} /></span
          >
          <p class="m-0 font-medium">{say("authTitle")}</p>
          <p class="m-0 text-xs text-muted-foreground">{say("authNote")}</p>
          <div class="flex gap-2">
            <Button size="sm" variant="outline" class="flex-1"
              >{say("deny")}</Button
            ><Button size="sm" class="flex-1">{say("allow")}</Button>
          </div>
        </div>
        <Badge variant="warning" size="lg">{say("personActs")}</Badge>
      </div>
    </div>
  {:else if frame.id === "webWait"}
    <div class="flex min-h-0 flex-1 flex-col gap-4 p-5">
      {@render script(["waitIntro"])}
      <ul
        class="m-0 ml-9.5 flex list-none flex-col gap-2.5 rounded-xl bg-card p-4 shadow-edge"
      >
        {@render check(true, "stepInstalled")}
        {@render check(true, "stepLogin")}
        {@render check(true, "stepMachine")}
        {@render check(false, "stepAgent", true)}
      </ul>
      <p class="m-0 ml-9.5 text-xs text-muted-foreground">{say("waitNote")}</p>
      {@render composer()}
    </div>
  {:else if frame.id === "deskOn"}
    <div class="flex min-h-0 flex-1 flex-col gap-4 p-5">
      {@render person("Claude Code")}
      {@render script(["deskIntro"])}
      <div
        class="ml-9.5 flex flex-col gap-3 rounded-xl bg-card p-4 shadow-edge"
      >
        <div class="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon icon="app-laptop" size={14} />{say("thisMac")}
          <Badge variant="success" size="sm">{say("online")}</Badge>
        </div>
        <div class="flex items-center gap-2.5">
          <Avatar subject={{ kind: "agent", via: "claude" }} size="xl" />
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="text-sm font-medium">Claude Code</span>
            <span class="text-xs text-muted-foreground">2.1.42</span>
          </div>
          <Button size="sm">{say("ligar")}</Button>
        </div>
        <Button size="xs" variant="ghost" class="self-start"
          ><Icon icon="plus" size={12} />{say("otherAgent")}</Button
        >
      </div>
      {@render composer()}
    </div>
  {:else if frame.id === "deskStarting"}
    <div class="flex min-h-0 flex-1 flex-col gap-4 p-5">
      {@render script(["starting"])}
      <div class="ml-9.5 flex items-center gap-2">
        <Button size="sm" variant="agent"
          ><Avatar
            subject={{ kind: "agent", via: "claude" }}
            size="base"
            data-slot="agent-avatar"
          />@claude<span class="text-xs text-muted-foreground"
            >{say("agentStarting")}</span
          ><Spinner class="size-3.5 text-muted-foreground" /></Button
        >
      </div>
      {@render composer()}
    </div>
  {:else if frame.id === "takeover"}
    <div class="flex min-h-0 flex-1 flex-col gap-3 p-5">
      {@render agent(["takeoverHello", "takeoverAsk"])}
      <div class="ml-9.5 grid grid-cols-2 gap-2">
        {#each OFFERS as offer (offer.title)}<div
            class="flex flex-col gap-1.5 rounded-xl bg-card p-3 shadow-edge"
          >
            <div class="flex items-center gap-2 text-sm font-medium">
              <Icon icon={offer.icon} size={16} />{say(offer.title)}
            </div>
            <p class="m-0 flex-1 text-xs text-muted-foreground">
              {say(offer.note)}
            </p>
            <Button size="xs" variant="outline" class="self-start"
              >{say("tryIt")}</Button
            >
          </div>{/each}
      </div>
      {@render composer()}
    </div>
  {:else if frame.id === "steps"}
    <div class="flex min-h-0 flex-1">
      <div class="flex min-w-0 flex-1 flex-col gap-3 p-5">
        {@render person(say("projectAsk"))}
        {@render agent(["projectDone"])}
        {@render composer()}
      </div>
      <aside
        class="flex w-64 shrink-0 flex-col gap-3 border-l border-border bg-card p-5"
      >
        <h2 class="m-0 text-lg font-semibold">{say("today")}</h2>
        <h3 class="m-0 text-sm font-medium">{say("firstSteps")}</h3>
        <ul class="m-0 flex list-none flex-col gap-2.5 p-0">
          {#each STEPS as step (step.key)}{@render check(
              step.done,
              step.key,
            )}{/each}
        </ul>
        <p class="m-0 mt-auto text-xs text-muted-foreground">
          {say("stepsNote")}
        </p>
      </aside>
    </div>
  {/if}
{/snippet}

<div
  class="flex size-full flex-col overflow-hidden rounded-xl bg-background text-foreground shadow-edge"
>
  {#if frame.chrome === "browser"}
    <div
      class="flex h-9 shrink-0 items-center gap-3 border-b border-border bg-muted px-3"
    >
      <span class="flex gap-1.5"
        >{#each [0, 1, 2] as dot (dot)}<span
            class="size-2.5 rounded-full bg-muted-foreground/30"
          ></span>{/each}</span
      >
      <span
        class="flex h-6 flex-1 items-center gap-1.5 rounded-md bg-background px-2.5 text-xs text-muted-foreground"
        ><Icon icon="lock-01" size={12} />chat.decocms.com</span
      >
    </div>
  {:else if frame.chrome === "computer"}
    <div
      class="flex h-9 shrink-0 items-center gap-2 border-b border-border bg-muted px-3 text-xs text-muted-foreground"
    >
      <Icon icon="monitor-01" size={14} />Terminal · {say("personActs")}
    </div>
  {:else}
    <div
      class="flex h-7 shrink-0 items-center gap-1.5 border-b border-border bg-muted px-3"
    >
      {#each [0, 1, 2] as dot (dot)}<span
          class="size-2.5 rounded-full bg-muted-foreground/30"
        ></span>{/each}
    </div>
  {/if}
  {#if frame.chrome !== "computer"}
    <div
      class="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4"
    >
      <Icon icon="inbox-01" size={16} />
      <span class="text-sm font-medium">{say("inbox")}</span>
      <span class="text-xs text-muted-foreground">{say("inboxNote")}</span>
    </div>
  {/if}
  {@render body()}
</div>
