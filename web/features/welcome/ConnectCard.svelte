<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { AGENT_TILES } from "../../lib/components/agent";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { ApplicationLanguage } from "../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import { AI_NAME, WELCOME_AGENTS, type WelcomeAgent } from "./model";
  /**
   * The guide's first ask (Rafael, msg 265; Pamela, Dec 2026: "Qual IA você usa?"): one button per AI (Claude,
   * ChatGPT, OpenCode) with the tool it opens under its name, filled with that agent's color (the avatar tokens:
   * Claude's orange, Codex black or white by theme) and its tile, then "Conectar depois". Once you picked or skipped, the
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
  const VIA = {
    claude: "viaClaude",
    codex: "viaCodex",
    opencode: "viaOpencode",
  } as const satisfies Record<WelcomeAgent, WelcomeCopyKey>;
</script>

<div
  data-welcome-connect
  class="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-edge"
>
  <h2 class="m-0 text-base font-semibold">{say("connectTitle")}</h2>
  <!-- The tool under each AI wraps, never cut, and the tile grows with it; the grid row keeps the tiles of a row one height
       (Pamela, deco.chat thread 84a670d1: important text gets the height it needs). -->
  <div class="grid grid-cols-2 gap-3 max-md:grid-cols-1">
    {#each WELCOME_AGENTS as agent (agent)}
      {@const chosen = picked === agent}
      <button
        type="button"
        data-welcome-agent={agent}
        aria-pressed={chosen}
        disabled={online}
        onclick={() => onpick(agent)}
        class={cn(
          "flex min-h-16 cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left transition-[opacity,transform] duration-150 last:odd:col-span-full hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:translate-y-px disabled:cursor-default",
          // The one you did not pick goes quiet in the card's own colors (an orange tile at 40% turns muddy on dark).
          picked && !chosen
            ? "bg-muted text-muted-foreground"
            : AGENT_TILES[agent],
        )}
      >
        <Avatar
          subject={{ kind: "agent", via: agent }}
          size="md"
          class={cn(
            "ring-2 ring-current/25",
            picked && !chosen && "opacity-60 grayscale",
          )}
        />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-base leading-5 font-semibold">{AI_NAME[agent]}</span
          >
          <span class="text-xs opacity-80">{say(VIA[agent])}</span>
        </span>
        <Icon
          icon={chosen ? "check-circle" : "arrow-right"}
          size={18}
          class="shrink-0 opacity-80"
        />
      </button>
    {/each}
  </div>
</div>
<!-- "Conectar depois" (Pamela, thread 84a670d1): a secondary button of normal width under the card, weaker than the
     AIs. -->
{#if !picked && !online}<Button
    variant="secondary"
    class="mt-3"
    aria-pressed={skipped}
    data-welcome-skip
    onclick={onskip}>{say("skip")}</Button
  >{/if}
