<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import { FACE, FACE_DOT } from "../look";
  import { AI_NAME, type WelcomeAgent, type WelcomeLive } from "../model";
  import WaitingHelp from "./WaitingHelp.svelte";
  /** C · presence: your agent's face, dim until it connects, then it lights up. */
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
  const say = (key: WelcomeCopyKey) => welcomeText(lang, key);
  const toggleHelp = () => (helpOpen = !helpOpen);
</script>

<div class="flex flex-col gap-3" data-welcome-waiting="c">
  <div class="flex items-center gap-3">
    <span
      class={[
        FACE,
        live.online ? "scale-100" : "scale-95 opacity-40 grayscale",
      ]}
      ><Avatar subject={{ kind: "agent", via: pick }} size="md" /><span
        class={[
          FACE_DOT,
          live.online ? "bg-success" : "bg-muted-foreground/50",
        ]}
      ></span></span
    >
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="text-sm font-medium"
        >{live.online ? `@${live.online}` : AI_NAME[pick]}</span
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
        onclick={toggleHelp}>{say("notShown")}</Button
      >{/if}
  </div>
  {#if helpOpen && !live.online}<WaitingHelp
      {lang}
      client={AI_NAME[pick]}
    />{/if}
</div>
