<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { roomAgentText } from "../roomCopy";
  /** Equipe, under your name: a quiet "Adicionar agent" row. */
  let { lang, onclick }: { lang: "pt" | "en"; onclick: () => void } = $props();
</script>

<button
  type="button"
  data-agent-new
  data-agent-foot="connect"
  aria-haspopup="dialog"
  class="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 text-left font-sans text-sm text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  {onclick}
  ><span
    class="flex size-5 shrink-0 items-center justify-center rounded-md border border-dashed border-muted-foreground/60"
    ><Icon icon="plus" class="size-3.5" /></span
  >{roomAgentText(lang, "connectAgent")}</button
>
