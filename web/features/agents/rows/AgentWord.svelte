<script lang="ts">
  import Spinner from "../../../lib/studio/Spinner.svelte";
  /** Its status beside its name, one word: muted, a spinner while it opens or reconnects. Its full text on hover. */
  let {
    word,
    label,
    spin = false,
  }: { word: string; label: string; spin?: boolean } = $props();
</script>

<span
  data-agent-status
  title={label}
  class="flex shrink-0 items-center gap-1 text-xs leading-5 text-muted-foreground"
  >{#if spin}<Spinner size="2xs" />{/if}{word}</span
>
