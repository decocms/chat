<script lang="ts">
  import type { SidebarBridge } from "../../../app/sidebar";
  import Button from "../../../lib/studio/Button.svelte";
  import type { ScopedForYou } from "../inbox";
  import InboxSkeleton from "../InboxSkeleton.svelte";
  import { FOOT_AT_REST, nearEnd } from "../nearEnd";
  import type { ThreadList } from "./list.svelte";
  /** Under "Pra você": try again, or the next page. In view, the foot loads it (no click, msg 3381). */
  let {
    list,
    scope,
    vb,
  }: {
    list: ThreadList;
    scope: ScopedForYou | undefined;
    vb: Pick<SidebarBridge, "t">;
  } = $props();
</script>

{#if list.foot === "retry"}<Button
    variant="ghost"
    size="sm"
    class="my-2 self-center"
    onclick={scope?.retry}>{vb.t("Tentar de novo")}</Button
  >{:else if list.foot === "more"}<div
    data-inbox-more
    role="status"
    class={scope?.paging ? undefined : FOOT_AT_REST}
    use:nearEnd={list.footAsk()}
    aria-label={vb.t("Carregando…")}
  >
    <InboxSkeleton rows={1} />
  </div>{/if}
