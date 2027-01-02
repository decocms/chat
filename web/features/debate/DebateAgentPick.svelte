<script lang="ts">
  import Checkbox from "../../lib/studio/Checkbox.svelte";

  /** One agent in the form of "Liberar conversa": picked or not. */
  const {
    id,
    label,
    checked,
    ontoggle,
  }: {
    id: string;
    label: string;
    checked: boolean;
    ontoggle: (id: string, on: boolean) => void;
  } = $props();
  const change = (on: boolean) => ontoggle(id, on);
</script>

<div data-debate-agent={id} class="flex items-center gap-2 text-sm">
  <Checkbox
    id={`debate-agent-${id}`}
    {checked}
    onCheckedChange={change}
  /><label for={`debate-agent-${id}`} class="cursor-pointer truncate"
    >{label}</label
  >
</div>
