<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import Icon from "../../lib/studio/Icon.svelte";
  import { BADGE_ICON, type BadgeKind } from "../waits/badge";
  import {
    doneTitle,
    firstDone,
    reviewChip,
    reviewJumps,
  } from "../waits/doneAction";
  /** The row over the composer as a thread opens with something that waits for you: the picture (RoomSkeleton) of what
   *  Composer draws. A mention has no row: the thread is read as it opens (shared state's `read`). Keep its classes and its order equal to Composer's. */
  let {
    waits,
    t,
  }: {
    waits: MeResult["waits"];
    t: (text: string, vars?: Record<string, string | number>) => string;
  } = $props();
  const wait = $derived(firstDone(waits, ["b"])),
    jumps = $derived(reviewJumps(waits));
  const PILL =
    "flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 font-sans text-xs font-medium text-foreground";
</script>

{#if wait || jumps.length}<div
    class="relative flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 pt-2 md:px-2"
  >
    {#if wait}<span data-ask-pill class={PILL}
        ><Icon icon={BADGE_ICON[wait.ref[0] as BadgeKind]} size={12} /><span
          class="truncate">{t(doneTitle(wait))}</span
        ><span class="shrink-0 text-muted-foreground">{t("Responder")}</span
        ></span
      >{/if}{#if jumps.length}<span data-review-chip class={PILL}
        ><Icon icon={BADGE_ICON.t} size={12} /><span class="truncate"
          >{reviewChip(jumps, t)}</span
        ><span class="shrink-0 text-muted-foreground">{t("Ver")}</span></span
      >{/if}
  </div>{/if}
