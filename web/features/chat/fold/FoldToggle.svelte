<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";
  /** The line under a long message that opens or folds it. */
  let {
    controls,
    expanded,
    attach,
    t,
    ontoggle,
  }: {
    /** The id of what it folds. */
    controls: string;
    expanded: boolean;
    attach: Attachment<HTMLElement>;
    t: ChatBridge["t"];
    ontoggle: (keyboard: boolean) => void;
  } = $props();
  const press = (event: MouseEvent) => ontoggle(event.detail === 0);
</script>

<button
  type="button"
  data-message-fold-toggle
  {@attach attach}
  aria-controls={controls}
  aria-expanded={expanded}
  aria-label={expanded ? t("Recolher mensagem") : t("Expandir mensagem")}
  class="flex min-h-7 w-full cursor-pointer items-center gap-2 rounded-control border-0 bg-transparent p-0 text-muted-foreground outline-none before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-10"
  onclick={press}
  ><Icon
    icon="chevron-down"
    size={14}
    class={[
      "shrink-0 transition-transform duration-240 motion-reduce:transition-none",
      expanded && "rotate-180",
    ]
      .filter(Boolean)
      .join(" ")}
  /></button
>
