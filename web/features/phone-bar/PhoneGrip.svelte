<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { PILL_GRIP_ALONE, PILL_GRIP_FIELD } from "./look";
  /** The handle of the bar: a tap opens the drawer, and the bar that has it takes the pull (pull.ts). A screen reader and a
   *  keyboard have the name beside it, which does the same. */
  let {
    field = false,
    onopen,
  }: {
    /** Over the field of a conversation. */
    field?: boolean;
    onopen?: () => void;
  } = $props();
</script>

<Button
  variant="ghost"
  data-phone-bar-grip
  aria-hidden="true"
  tabindex={-1}
  class={field ? PILL_GRIP_FIELD : PILL_GRIP_ALONE}
  onclick={onopen}
  ><span class="h-1 w-10 rounded-full bg-muted-foreground/40"></span></Button
>
