<script lang="ts">
  import Badge from "../../../lib/studio/Badge.svelte";
  import { fieldDeltaTone } from "../chartProjection";
  import type { CardNodeProps } from "./types";

  /** A label, its value, how much it changed and a line under it. */
  let { element }: CardNodeProps<"Field"> = $props();
</script>

<div class="flex min-w-0 flex-col gap-0.5">
  <dt
    class="whitespace-pre-wrap text-xs leading-4 font-medium text-muted-foreground"
  >
    {element.props.label}
  </dt>
  <dd class="m-0 whitespace-pre-wrap break-words leading-5">
    {element.props.value}
    {#if element.props.delta}<Badge
        variant={fieldDeltaTone(element.props.delta, element.props.good)}
        >{element.props.delta}</Badge
      >{/if}
  </dd>
  {#if element.props.trend}<small
      class="block whitespace-pre-wrap text-xs text-muted-foreground"
      >{element.props.trend}</small
    >{/if}
</div>
