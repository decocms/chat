<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Action } from "./messageActions";
  /** One action of the hover bar: a round 28px button, centred on the bar's axis. */
  let { action }: { action: Action } = $props();
  const run = () => action.run();
</script>

<IconButton
  label={action.label}
  {...action.data}
  class="rounded-full text-muted-foreground hover:text-foreground"
  onclick={run}><Icon icon={action.icon} size={16} /></IconButton
>
