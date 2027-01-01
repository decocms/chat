<script lang="ts">
  import Progress from "../../lib/studio/Progress.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import type { AgentLive } from "./agentLive";
  import AgentUsage from "./AgentUsage.svelte";
  import {
    CARD_LINE,
    clientLabel,
    contextUsed,
    type AgentCardProps,
  } from "./card";
  import { profileText } from "./copy";

  /** How the agent is here: on or off, what it does now, its plan usage, its context and when it was last seen. */
  let { card, live }: { card: AgentCardProps; live: AgentLive } = $props();
  const percent = $derived(contextUsed(live));
  const doing = () => {
    if (live.working) return profileText(card.lang, "agentWorking");
    return profileText(
      card.lang,
      live.listening ? "agentListening" : "agentIdle",
    );
  };
  const seen = (when: string) => profileText(card.lang, "agentSeen", { when });
  function openTask() {
    if (live.task) card.onopen?.(live.task.msg_id, live.task.thread);
  }
</script>

<div
  data-agent-state
  class="flex min-w-0 items-center gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
>
  <span
    aria-hidden="true"
    class={[
      "size-2 shrink-0 rounded-full",
      live.listening ? "bg-brand" : "bg-muted-foreground",
    ]}
  ></span>
  <span class="min-w-0 flex-1 truncate"
    >{profileText(card.lang, live.on === false ? "agentOff" : "agentOn")} · {doing()}</span
  >
  {#if card.ontoggle && live.on !== null}<Switch
      data-agent-card-switch
      checked={live.on}
      aria-label={profileText(card.lang, "agentToggle")}
      onCheckedChange={card.ontoggle}
    />{/if}
</div>
{#if live.task}<button
    type="button"
    data-agent-task={live.task.msg_id}
    disabled={!card.onopen}
    onclick={openTask}
    class="flex min-w-0 flex-col rounded-lg border-0 bg-holo-line px-2 py-1.5 text-left text-holo-foreground ring-1 ring-holo-line enabled:cursor-pointer enabled:hover:underline"
  >
    <span class={CARD_LINE}>{profileText(card.lang, "agentDoing")}</span>
    <span class="line-clamp-2 text-xs"
      >{live.task.note || `#${live.task.msg_id}`}</span
    >
  </button>{/if}
<AgentUsage
  tone="holo"
  usage={live.usage}
  lang={card.lang}
  client={clientLabel(card)}
  machine={live.machine}
/>
{#if percent !== null}<section
    data-agent-context-section
    aria-label={profileText(card.lang, "agentContext")}
    class="flex flex-col gap-1.5 rounded-lg bg-holo-line px-2 py-1.5 ring-1 ring-holo-line"
  >
    <div data-agent-context class="flex flex-col">
      <div class="flex items-baseline justify-between gap-2">
        <h3 class="m-0 text-[0.6875rem] font-semibold text-holo-foreground">
          {profileText(card.lang, "agentContext")}
        </h3>
        <span data-agent-context-percent class="tabular-nums {CARD_LINE}"
          >{percent}%</span
        >
      </div>
      <Progress
        value={percent}
        aria-label={`${profileText(card.lang, "agentContext")} ${percent}%`}
        class="mt-1 h-0.5 bg-holo-line"
      />
    </div>
  </section>{/if}
{#if live.seen_at !== null && card.ago}<span data-agent-seen class={CARD_LINE}
    >{seen(card.ago(live.seen_at))}</span
  >{/if}
