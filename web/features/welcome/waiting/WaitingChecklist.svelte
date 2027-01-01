<script lang="ts" module>
  import type { WelcomeCopyKey } from "../copy";
  import type { StepState } from "../model";

  const STEPS: readonly WelcomeCopyKey[] = [
    "stepCopy",
    "stepPaste",
    "stepOnline",
  ];
  const MARK: Record<StepState, string> = {
    done: "bg-success text-success-foreground",
    current: "bg-foreground text-background",
    todo: "bg-muted text-muted-foreground",
  };
  const TEXT: Record<StepState, string> = {
    done: "text-foreground/70",
    current: "font-medium text-foreground",
    todo: "text-muted-foreground",
  };
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  import {
    AI_NAME,
    waitingSteps,
    type WelcomeAgent,
    type WelcomeLive,
  } from "../model";
  import WaitingHelp from "./WaitingHelp.svelte";
  /** B · live checklist: each step checks itself; help shows at the step where you stopped. */
  let {
    lang,
    pick,
    live,
    copied,
  }: {
    lang: ApplicationLanguage;
    pick: WelcomeAgent;
    live: WelcomeLive;
    /** You copied the prompt. */
    copied: boolean;
  } = $props();
  const plan = $derived(waitingSteps(copied, !!live.online, live.late));
  const say = (key: WelcomeCopyKey) =>
    welcomeText(lang, key, { client: AI_NAME[pick] });
</script>

<ol class="m-0 flex list-none flex-col gap-2 p-0" data-welcome-waiting="b">
  {#each STEPS as key, n (key)}
    {@const state = plan.steps[n]}
    <li class="flex flex-col gap-2">
      <span
        class="flex items-center gap-2.5 text-sm"
        data-welcome-online={n === 2 && live.online ? "" : undefined}
      >
        <span
          class={[
            "flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold transition-colors duration-300",
            MARK[state],
          ]}
          >{#if state === "done"}<Icon icon="check" size={12} />{:else}{n +
              1}{/if}</span
        >
        <span class={TEXT[state]}>{say(key)}</span>
        {#if state === "current" && n === 1}<Spinner
            class="size-3.5 text-muted-foreground"
          />{/if}
        {#if n === 2 && live.online}<span class="text-muted-foreground"
            >@{live.online}</span
          >{/if}
      </span>
      {#if plan.helpAt === n}<div class="pl-7">
          <WaitingHelp {lang} client={AI_NAME[pick]} copying={n === 0} />
        </div>{/if}
    </li>
  {/each}
</ol>
