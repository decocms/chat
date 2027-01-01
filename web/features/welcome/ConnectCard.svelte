<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import AiTile from "./cards/AiTile.svelte";
  import { welcomeText, type WelcomeCopyKey } from "./copy";
  import { WELCOME_AGENTS, type WelcomeAgent } from "./model";
  /**
   * The guide's first ask (Rafael, msg 265; Pamela, Dec 2026: "Qual IA você usa?"): one button per AI (Claude,
   * ChatGPT) with the tool it opens under its name, filled with that agent's color (the avatar tokens:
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
</script>

<div
  data-welcome-connect
  class="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-edge"
>
  <h2 class="m-0 text-base font-semibold">{say("connectTitle")}</h2>
  <!-- The tool under each AI wraps, never cut, and the tile grows with it; the grid row keeps the two tiles one height
       (Pamela, deco.chat thread 84a670d1: important text gets the height it needs). -->
  <div class="grid grid-cols-2 gap-3 max-md:grid-cols-1">
    {#each WELCOME_AGENTS as agent (agent)}<AiTile
        {lang}
        {agent}
        {picked}
        disabled={online}
        {onpick}
      />{/each}
  </div>
</div>
<!-- "Conectar depois" (Pamela, thread 84a670d1): a secondary button of normal width under the card, weaker than the
     two AIs. -->
{#if !picked && !online}<Button
    variant="secondary"
    class="mt-3"
    aria-pressed={skipped}
    data-welcome-skip
    onclick={onskip}>{say("skip")}</Button
  >{/if}
