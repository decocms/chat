<script lang="ts">
  import { AVATAR_TYPES } from "../api";

  /** The file field behind the picture buttons. The browser's file window is the only part that a person sees. */
  let {
    input = $bindable(),
    label,
    onchoose,
  }: {
    input?: HTMLInputElement;
    label: string;
    onchoose: (file: File | undefined) => void;
  } = $props();
  const accept = AVATAR_TYPES.join();
  function choose(event: Event & { currentTarget: HTMLInputElement }) {
    const field = event.currentTarget,
      file = field.files?.[0];
    // So the same file can come again.
    field.value = "";
    onchoose(file);
  }
</script>

<input
  bind:this={input}
  type="file"
  {accept}
  class="hidden"
  aria-label={label}
  data-hook-file
  onchange={choose}
/>
