<script lang="ts">
  import type { InboxPreviewWho } from "../inbox";
  /** Who wrote last, before the text: "✓✓ Você:", an agent's name or a person's. */
  let { who, you }: { who: InboxPreviewWho; you: string } = $props();
</script>

{#if who?.kind === "you"}<span
    class="mr-1 tracking-[-3px] text-muted-foreground"
    aria-hidden="true">✓✓</span
  ><b class="font-medium">{you}:</b>{" "}
{:else if who?.kind === "agent"}<!-- The agent by its plain name, as a person's. --><b
    data-inbox-agent={who.name}
    class="font-medium text-muted-foreground">{who.name}:</b
  >{" "}
{:else if who?.kind === "person"}<b class="font-medium text-muted-foreground"
    >{who.name}:</b
  >{" "}
{/if}
