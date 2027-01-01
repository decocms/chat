<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { Translate } from "../../../lib/translate";
  import InboxSkeleton from "../../room-sidebar/InboxSkeleton.svelte";
  import { FOOT_AT_REST, nearEnd } from "../../room-sidebar/nearEnd";
  import type { Paging } from "./paging.svelte";
  /** The foot of the list while there is more to read: the next page's loading row, "Mostrar mais", or what failed. */
  const props: {
    t: Translate;
    foot: Paging;
    /** How many rows are drawn. */
    count: number;
    onretry?: () => void;
  } = $props();
  const end = () => ({ ask: props.foot.next, key: props.foot.again });
</script>

{#if props.foot.failed}<div
    data-thread-inbox-failed
    role="status"
    class="flex flex-col items-center gap-1 px-4 py-4 text-center text-sm text-muted-foreground"
  >
    {props.t("Não deu para carregar as threads.")}
    {#if props.onretry}<Button variant="ghost" size="sm" onclick={props.onretry}
        >{props.t("Tentar de novo")}</Button
      >{/if}
  </div>{:else if props.foot.paused}<div class="flex justify-center py-2">
    <Button variant="ghost" size="sm" onclick={props.foot.goOn}
      >{props.t("Mostrar mais")}</Button
    >
  </div>{:else}<!-- One loading row per page: the next page's rows take its place and a new row follows
         them, so the row never moves down (a moved row counts as a layout shift; Gimenes, df22340d msg 3296). -->
  {#key props.count}<div
      data-thread-inbox-more
      use:nearEnd={end()}
      role="status"
      class={props.foot.paging ? undefined : FOOT_AT_REST}
      aria-label={props.t("Carregando…")}
    >
      <InboxSkeleton rows={1} />
    </div>{/key}{/if}
