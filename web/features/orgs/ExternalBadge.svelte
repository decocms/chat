<script lang="ts">
  import Badge from "../../lib/studio/Badge.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  /**
   * "Externo" next to a name (Google Meet's "External", Dex in the meeting "AI service x product", 2026-12-17):
   * the person is in the room but not in the room's org. The same badge in the member list, the @ list, a message's
   * author line and the person's card. `hint` is the tooltip ("De fora da <org>…").
   */
  let {
    label,
    hint,
  }: {
    label: string;
    hint?: string;
  } = $props();
</script>

{#if hint}<Tooltip>
    <TooltipTrigger>
      {#snippet child({ props })}<Badge
          {...props}
          variant="muted"
          size="sm"
          tabindex={0}
          data-external-badge><Icon icon="globe-01" />{label}</Badge
        >{/snippet}
    </TooltipTrigger>
    <TooltipContent class="max-w-64">{hint}</TooltipContent>
  </Tooltip>{:else}<Badge variant="muted" size="sm" data-external-badge
    ><Icon icon="globe-01" />{label}</Badge
  >{/if}
