<script lang="ts">
  import Button from "./Button.svelte";
  import Input from "./Input.svelte";

  /** The last step of a text filter: what to look for. */
  let {
    value = $bindable(),
    onapply,
  }: { value: string; onapply: (value: string) => void } = $props();

  function apply() {
    if (value) onapply(value);
  }
  function applyOnEnter(event: KeyboardEvent) {
    if (event.key !== "Enter" || !value) return;
    // Without this the same key press would activate the trigger that focus returns to.
    event.preventDefault();
    apply();
  }
</script>

<div class="p-2">
  <Input
    autofocus
    placeholder="Enter value..."
    bind:value
    onkeydown={applyOnEnter}
    class="h-8"
  />
  <Button size="sm" class="w-full mt-2" onclick={apply} disabled={!value}>
    Apply
  </Button>
</div>
