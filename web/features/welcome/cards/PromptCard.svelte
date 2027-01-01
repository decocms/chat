<script lang="ts">
  import type { MeData } from "../../../../shared/schemas";
  import type { ApplicationLanguage } from "../../application/copy";
  import { CARD } from "../look";
  import { waitingStyle, type WelcomeAgent, type WelcomeLive } from "../model";
  import { welcomePrompt } from "../prompt";
  import PromptLine from "../PromptLine.svelte";
  import WaitingCalm from "../waiting/WaitingCalm.svelte";
  import WaitingChecklist from "../waiting/WaitingChecklist.svelte";
  import WaitingFace from "../waiting/WaitingFace.svelte";
  import WaitingMix from "../waiting/WaitingMix.svelte";
  /** The complete prompt for the AI you picked (prompt.ts): it does everything for you, in your language. Under it, the
   *  wait for your agent. */
  let {
    lang,
    me,
    pick,
    live,
    copied = $bindable(),
    helpOpen = $bindable(),
  }: {
    lang: ApplicationLanguage;
    me: MeData;
    pick: WelcomeAgent;
    live: WelcomeLive;
    copied: "idle" | "done" | "failed";
    helpOpen: boolean;
  } = $props();
  const writePrompt = () =>
    welcomePrompt(pick, lang, {
      origin: location.origin,
      name: me.name ?? "",
      email: me.email,
    });
  const prompt = $derived(writePrompt());
  // How the wait for your agent looks (Rafael, msg 427): `?waiting=a|b|c`; the mix by default.
  const style = waitingStyle(location.search);
</script>

<div class={CARD}>
  <!-- Once your agent is online the prompt is done with: the card keeps only who is online. -->
  {#if !live.online}<PromptLine {lang} {prompt} bind:copied />{/if}
  {#if style === "mix"}<WaitingMix
      {lang}
      {pick}
      {live}
      copied={copied === "done"}
      bind:helpOpen
    />{:else if style === "a"}<WaitingCalm
      {lang}
      {pick}
      {live}
      bind:helpOpen
    />{:else if style === "b"}<WaitingChecklist
      {lang}
      {pick}
      {live}
      copied={copied === "done"}
    />{:else}<WaitingFace {lang} {pick} {live} bind:helpOpen />{/if}
</div>
