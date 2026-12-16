<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { AGENT_TILES } from "../../lib/components/agent";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import { AGENT_NAME, WELCOME_AGENTS, type WelcomeAgent } from "./model";
  /**
   * The guide's first ask (Rafael, msg 265): one button per agent, filled with that agent's color (the avatar tokens:
   * Claude's orange, Codex black or white by theme) and its tile, then "Pular por agora". Once you picked or skipped, the
   * card stays in the conversation with your answer marked.
   */
  let {
    lang,
    picked,
    skipped,
    online,
    onpick,
    onskip,
  }: {
    lang: ApplicationLanguage;
    picked: WelcomeAgent | null;
    skipped: boolean;
    online: boolean;
    onpick: (agent: WelcomeAgent) => void;
    onskip: () => void;
  } = $props();
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
</script>

<div
  data-welcome-connect
  class="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-edge"
>
  <div class="flex flex-col gap-1">
    <h2 class="m-0 text-base font-semibold">{say("connectTitle")}</h2>
    <p class="m-0 text-sm text-muted-foreground">{say("connectNote")}</p>
  </div>
  <div class="grid grid-cols-2 gap-3">
    {#each WELCOME_AGENTS as agent (agent)}
      {@const chosen = picked === agent}
      <button
        type="button"
        data-welcome-agent={agent}
        aria-pressed={chosen}
        disabled={online}
        onclick={() => onpick(agent)}
        class={cn(
          "flex h-16 cursor-pointer items-center gap-3 rounded-xl px-3.5 text-left transition-[opacity,transform] duration-150 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:cursor-default",
          AGENT_TILES[agent],
          picked && !chosen && "opacity-40",
        )}
      >
        <Avatar
          subject={{ kind: "agent", via: agent }}
          size="md"
          class="ring-2 ring-current/25"
        />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-base leading-5 font-semibold"
            >{AGENT_NAME[agent]}</span
          >
        </span>
        <Icon
          icon={chosen ? "check-circle" : "arrow-right"}
          size={18}
          class="shrink-0 opacity-80"
        />
      </button>
    {/each}
  </div>
  {#if !picked && !online}<div class="flex items-center gap-3">
      <Button
        size="sm"
        variant="ghost"
        aria-pressed={skipped}
        data-welcome-skip
        onclick={onskip}>{say("skip")}</Button
      ><span class="text-xs text-muted-foreground">{say("skipNote")}</span>
    </div>{/if}
</div>
