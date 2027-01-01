<script lang="ts">
  // The plans' week in the smart Inbox (approved mock v5, items 2 and 5): the "Uso da semana" card at the top of the doc
  // "Hoje", one line per agent; a click opens "Seus agents" on Uso e ritmo (plans/UsageTab), which says more. An agent
  // with no reading says "sem dado".
  import Icon from "../../lib/studio/Icon.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import UsageCardLine from "./plans/UsageCardLine.svelte";
  import { usageWords } from "./plans/words";
  import { usageLines, weekReset } from "./usage";
  const props: {
    /** Your agents: the lines are read here. */
    owner: RoomAgentSession;
    lang: "pt" | "en";
    /** Opens "Seus agents" on Uso e ritmo. */
    onopen: () => void;
  } = $props();
  const id = $props.id();
  const agents = $derived(props.owner.state);
  const words = $derived(usageWords(props.lang));
  const lines = $derived(usageLines($agents.data?.mine, $agents.now));
  const renews = () => weekReset(lines);
</script>

<!-- Its name is all that it says: the title and each plan's line. -->
<button
  type="button"
  {id}
  aria-labelledby={id}
  data-smart-usage="card"
  class="flex w-full cursor-pointer flex-col gap-2.5 rounded-surface border border-border bg-card px-3 py-3 text-left font-sans text-sm text-foreground hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-ring"
  onclick={props.onopen}
>
  <span class="flex items-center gap-2"
    ><b class="flex-1 font-semibold">{words.text("smartUsageWeek")}</b
    >{#if renews()}<span class="text-xs text-muted-foreground"
        >{words.renews(renews())}</span
      >{/if}<Icon
      icon="chevron-right"
      size={14}
      class="text-muted-foreground"
    /></span
  >
  {#each lines as line (line.key)}<UsageCardLine {line} {words} />{:else}<span
      class="text-xs text-muted-foreground">{words.text("smartUsageNone")}</span
    >{/each}
</button>
