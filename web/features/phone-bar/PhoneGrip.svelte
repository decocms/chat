<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import { PILL_GRIP_ALONE, PILL_GRIP_FIELD } from "./look";
  /** The handle of the bar: a tap opens the drawer, and the bar that has it takes the pull (pull.ts). In a room a screen
   *  reader and a keyboard have the name beside it, which does the same. The home has no such name: the handle has one. */
  let {
    field = false,
    label,
    expanded = false,
    onopen,
  }: {
    /** Over the field of a conversation. */
    field?: boolean;
    /** Nothing else in the bar opens the drawer: what the handle does, for a screen reader and a keyboard. */
    label?: string;
    expanded?: boolean;
    onopen?: () => void;
  } = $props();
</script>

<Button
  variant="ghost"
  data-phone-bar-grip
  aria-hidden={label ? undefined : "true"}
  aria-label={label}
  aria-haspopup={label ? "dialog" : undefined}
  aria-expanded={label ? expanded : undefined}
  tabindex={label ? 0 : -1}
  class={field ? PILL_GRIP_FIELD : PILL_GRIP_ALONE}
  onclick={onopen}
  ><span class="h-1 w-10 rounded-full bg-muted-foreground/40"></span></Button
>
