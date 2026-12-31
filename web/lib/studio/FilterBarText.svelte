<script lang="ts">
  import Button from "./Button.svelte";
  import type { FilterDraft } from "./filterDraft.svelte";
  import Input from "./Input.svelte";

  /** The last step of a text filter: what to look for. */
  let {
    draft,
    onapply,
  }: { draft: FilterDraft; onapply: (value: string) => void } = $props();

  function apply() {
    if (draft.value) onapply(draft.value);
  }
  function keydown(event: KeyboardEvent) {
    if (event.key !== "Enter" || !draft.value) return;
    // Without this the same key press would activate the trigger that focus returns to.
    event.preventDefault();
    apply();
  }
</script>

<div class="p-2">
  <Input
    autofocus
    placeholder="Enter value..."
    bind:value={draft.value}
    onkeydown={keydown}
    class="h-8"
  />
  <Button size="sm" class="w-full mt-2" onclick={apply} disabled={!draft.value}>
    Apply
  </Button>
</div>
