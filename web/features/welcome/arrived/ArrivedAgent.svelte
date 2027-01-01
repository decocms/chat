<script lang="ts" module>
  const MENTION = {
    claude: "text-agent-claude-text",
    codex: "text-agent-codex-text",
  };
</script>

<script lang="ts">
  import type { Message } from "../../../../shared/room";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import CardInset from "../../../lib/studio/CardInset.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  import type { Landing } from "../landing";
  import ArrivedStep from "./ArrivedStep.svelte";
  import { HEAD, mention, stageOf, STEPS } from "./stage";
  /** How your agent's call goes: it answers in the room itself, live; nothing here speaks for it. */
  let {
    lang,
    agent,
    messages,
    onconnect,
  }: {
    lang: ApplicationLanguage;
    agent: NonNullable<Landing["agent"]>;
    messages: readonly Message[];
    onconnect: () => void;
  } = $props();
  let now = $state(Date.now());
  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });
  const stage = $derived(stageOf(agent, messages, now));
  const title = () => {
    const [key] = HEAD[stage];
    return mention(welcomeText(lang, key, { agent: agent.name }), agent.name);
  };
  const line = $derived(title());
</script>

<CardInset
  class="flex flex-col gap-2.5 rounded-control"
  data-welcome-landing-agent={stage}
  aria-live="polite"
>
  <div class="flex items-start gap-2.5">
    <Avatar subject={{ kind: "agent", via: agent.kind }} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <p class="m-0 font-medium">
        {line.before}<span class={MENTION[agent.kind]}>{line.at}</span
        >{line.after}
      </p>
      <p class="m-0 text-xs text-muted-foreground">
        {welcomeText(lang, HEAD[stage][1])}
      </p>
    </div>
    {#if stage === "away"}<Button
        size="sm"
        variant="outline"
        onclick={onconnect}>{welcomeText(lang, "landTurnOn")}</Button
      >{/if}
  </div>
  {#if STEPS[stage].length}<ul
      class="m-0 flex list-none flex-col gap-1.5 p-0 pl-10.5 text-xs text-muted-foreground"
    >
      {#each STEPS[stage] as step (step.key)}<ArrivedStep
          {lang}
          {step}
          agent={agent.name}
        />{/each}
    </ul>{/if}
</CardInset>
