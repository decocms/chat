<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";

  /** The last row of both forms. */
  let { busy, label }: { busy: boolean; label: string } = $props();
</script>

<div class="flex justify-end">
  <Button type="submit" disabled={busy} data-bot-submit
    >{#if busy}<Spinner size="xs" />{/if}{label}</Button
  >
</div>
