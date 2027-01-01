<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  /** A line over the field while something that you said is on its way. */
  let { text, ...rest }: { text: string } & HTMLAttributes<HTMLElement> =
    $props();
</script>

<p
  role="status"
  {...rest}
  class="m-0 flex items-center gap-2 text-xs text-muted-foreground"
>
  <Spinner size="2xs" />
  {text}
</p>
