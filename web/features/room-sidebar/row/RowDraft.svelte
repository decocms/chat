<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { oneLine } from "./row";
  /** Your unsent draft, in the preview's place. */
  let { label, text }: { label: string; text: string } = $props();
</script>

<span data-inbox-draft
  ><Icon
    icon="pencil-01"
    size={12}
    class="mr-1 inline-block align-[-2px] text-warning"
  /><b class="font-medium text-warning">{label}:</b>{" "}{oneLine(text)}</span
>
