<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText, type WelcomeCopyKey } from "../copy";
  import { FACE, FACE_DOT } from "../look";
  import {
    AI_NAME,
    waitingStep,
    type WaitingStep,
    type WelcomeAgent,
    type WelcomeLive,
  } from "../model";
  import WaitingHelp from "./WaitingHelp.svelte";
  /** The mix (Rafael): your agent's face and name, and under them the step you are on, in plain words. */
  let {
    lang,
    pick,
    live,
    copied,
    helpOpen = $bindable(),
  }: {
    lang: ApplicationLanguage;
    pick: WelcomeAgent;
    live: WelcomeLive;
    /** You copied the prompt. */
    copied: boolean;
    helpOpen: boolean;
  } = $props();
  const LINES: Record<WaitingStep, WelcomeCopyKey> = {
    copy: "mixCopy",
    paste: "mixPaste",
    connecting: "mixConnecting",
    online: "agentOnline",
  };
  const DOTS: Record<WaitingStep, string> = {
    copy: "bg-muted-foreground/50",
    paste: "bg-muted-foreground/50",
    connecting: "animate-pulse bg-muted-foreground motion-reduce:animate-none",
    online: "bg-success",
  };
  const step = $derived(waitingStep(copied, live));
  const say = (key: WelcomeCopyKey) =>
    welcomeText(lang, key, { client: AI_NAME[pick] });
  const toggleHelp = () => (helpOpen = !helpOpen);
</script>

<div class="flex flex-col gap-3" data-welcome-waiting="mix">
  <div class="flex items-center gap-3">
    <span
      class={[
        FACE,
        step === "online" ? "scale-100" : "scale-95 opacity-50 grayscale",
      ]}
      ><Avatar subject={{ kind: "agent", via: pick }} size="md" /><span
        class={[FACE_DOT, DOTS[step]]}
      ></span></span
    >
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="text-sm font-medium"
        >{live.online ? `@${live.online}` : AI_NAME[pick]}</span
      >
      <span
        data-welcome-step={step}
        data-welcome-online={step === "online" ? "" : undefined}
        class={[
          "flex items-center gap-1.5 text-xs",
          step === "online" ? "text-success" : "text-muted-foreground",
        ]}
        >{#if step === "paste" || step === "connecting"}<Spinner
            class="size-3"
          />{/if}{say(LINES[step])}{#if step === "online"}<Icon
            icon="check"
            size={12}
          />{/if}</span
      >
    </span>
    {#if step !== "online" && live.late}<Button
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
