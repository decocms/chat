<script lang="ts">
  import Icon from "../studio/Icon.svelte";
  import { cn } from "../studio/utils";
  /**
   * A failure next to where it started (ds-aviso v4): the style of a message's "Não enviada" line, a 12 px
   * `alert-circle` and the sentence in `destructive-text` (4.5:1 in light and dark). `text` is already translated.
   */
  let { text, class: className = "" }: { text: string; class?: string } =
    $props();
</script>

<p
  role="alert"
  data-inline-failure
  class={cn(
    "m-0 flex items-center gap-1 text-xs text-destructive-text",
    className,
  )}
>
  <Icon icon="alert-circle" size={12} class="shrink-0" />{text}
</p>
