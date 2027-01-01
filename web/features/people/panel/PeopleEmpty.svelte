<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Icon from "../../../lib/studio/Icon.svelte";

  /** Only you here: invite someone, like Pinned's and Epics' empty rows. */
  let {
    t,
    oninvite,
  }: { t: ChatBridge["t"]; oninvite: (event: MouseEvent) => void } = $props();
  const ids = $props.id();
</script>

<button
  type="button"
  data-people-empty
  aria-haspopup="dialog"
  aria-labelledby={`${ids}-text`}
  class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-2 text-left font-sans text-sm leading-5 text-muted-foreground transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
  onclick={oninvite}
>
  <span class="flex size-5 shrink-0 items-center justify-center"
    ><Icon icon="user-plus-01" size={16} /></span
  >
  <span id={`${ids}-text`} class="min-w-0 truncate"
    >{t("Convidar alguém pra sala")}</span
  >
</button>
