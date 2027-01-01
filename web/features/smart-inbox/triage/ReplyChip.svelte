<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  /** A short answer: a click puts it in the field, which keeps the focus. */
  let { text, onpick }: { text: string; onpick: (text: string) => void } =
    $props();
  const keepFocus = (event: PointerEvent) => event.preventDefault();
  const pick = () => onpick(text);
</script>

<Button
  variant="outline"
  size="xs"
  class="shrink-0 rounded-full"
  data-triage-suggestion
  onpointerdown={keepFocus}
  onclick={pick}>{text}</Button
>
