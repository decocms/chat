<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import { FOOT_FACE } from "./footShape";
  import { roomAgentText } from "./roomCopy";
  /** "Adicionar agent", always the last row of "Seus agents" (Gimenes, thread 0d4fa0f9 msg 11141): the list and its
   *  loading skeleton draw this same row, so it never moves. Without `onclick` (loading) it does nothing yet. */
  let { lang, onclick }: { lang: "pt" | "en"; onclick?: () => void } = $props();
</script>

<button
  type="button"
  data-agent-new={onclick ? "" : undefined}
  aria-haspopup="dialog"
  aria-disabled={onclick ? undefined : true}
  class="mt-px flex h-12 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent pr-2 pl-2.5 text-left font-sans text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  onclick={() => onclick?.()}
  ><span
    class={cn(
      FOOT_FACE,
      "flex items-center justify-center border-[1.5px] border-dashed border-muted-foreground/60",
    )}><Icon icon="plus" class="size-4" /></span
  >{roomAgentText(lang, "connectAgent")}</button
>
