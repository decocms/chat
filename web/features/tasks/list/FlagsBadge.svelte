<script lang="ts">
  import Badge from "../../../lib/studio/Badge.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  /** What the chat says that is wrong, on the list or on one task. */
  let { flags }: { flags: readonly string[] } = $props();
</script>

<Badge
  variant="warning"
  title={`chat: ${flags.join(" · ")}`}
  class="max-w-full text-foreground"
  ><Icon icon="alert-triangle" /><span class="truncate"
    >{flags.join(" · ")}</span
  ></Badge
>
