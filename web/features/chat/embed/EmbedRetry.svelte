<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  /** "Tentar de novo" under a frame that failed. Mount it once for each frame (`{#key generation}`): a press on the
   *  button of an old frame, still on the page, does not restart the new one. */
  let {
    generation,
    label,
    retry,
  }: {
    generation: number;
    label: string;
    retry: (generation: number) => void;
  } = $props();
  const own = untrack(() => generation);
  function again(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (event.currentTarget.isConnected) retry(own);
  }
</script>

<Button variant="outline" onclick={again}>{label}</Button>
