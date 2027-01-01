<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import { AI_NAME, type WelcomeAgent, type WelcomeLive } from "../model";
  import WaitingHelp from "./WaitingHelp.svelte";
  /** A · calm status: a dot that breathes, green when your agent is in; help is a quiet link after a minute. */
  let {
    lang,
    pick,
    live,
    helpOpen = $bindable(),
  }: {
    lang: ApplicationLanguage;
    pick: WelcomeAgent;
    live: WelcomeLive;
    helpOpen: boolean;
  } = $props();
  const say = (key: WelcomeCopyKey) =>
    welcomeText(lang, key, { client: AI_NAME[pick] });
  const toggleHelp = () => (helpOpen = !helpOpen);
</script>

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
        class="text-muted-foreground">{say("waiting")}</span
      >{/if}
    {#if !live.online && live.late}<Button
        size="xs"
        variant="link"
        class="ml-auto text-muted-foreground"
        aria-expanded={helpOpen}
        onclick={toggleHelp}>{say("needHelp")}</Button
      >{/if}
  </p>
  {#if helpOpen && !live.online}<WaitingHelp
      {lang}
      client={AI_NAME[pick]}
    />{/if}
</div>
