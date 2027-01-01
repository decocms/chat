<script lang="ts">
  import Progress from "../../../lib/studio/Progress.svelte";
  import { contextSections } from "../model";
  import {
    contextMeter,
    presenceDetail,
    presenceName,
    type PresenceAgent,
  } from "./presence";
  /** An agent's card: whose it is, where it listens, and what fills its context. */
  let {
    agent,
    person,
    t,
    ago,
    locale,
  }: {
    agent: PresenceAgent;
    /** The person's name. */
    person: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    ago: (ts: number) => string;
    locale: string;
  } = $props();
  const sections = $derived(contextSections(agent.context, t, locale));
</script>

<div class="space-y-0.5">
  <p data-hover-title class="m-0 font-medium">
    {presenceName(agent)} · {person}
  </p>
  <p class="m-0 text-muted-foreground">
    {presenceDetail(agent, t, ago)}
  </p>
</div>
{#each sections as section (section.key)}<div
    data-hover-section={section.key}
    class="space-y-1"
  >
    <p class="m-0 flex justify-between gap-2">
      <span class="font-medium">{section.label}</span><span
        class="whitespace-nowrap text-muted-foreground">{section.detail}</span
      >
    </p>
    <Progress
      value={section.percent}
      aria-label={section.label}
      class={contextMeter(section.percent)}
    />
  </div>{/each}
