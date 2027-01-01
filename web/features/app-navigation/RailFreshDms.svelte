<script lang="ts">
  import type { MeResult } from "../../../shared/schemas";
  import type { Facts } from "../../../shared/state/types";
  import { cn } from "../../lib/studio/cn";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { freshDms } from "./barPlace";
  import type { AppNavigationSession } from "./controller";
  import RailDm from "./RailDm.svelte";
  /** Desktop: DMs with something new, right under Home (like Discord); the room tiles follow. */
  let {
    controller,
    me,
    facts,
    roomId,
    lang,
    named,
  }: {
    controller: AppNavigationSession;
    me: MeResult | null;
    facts: Facts;
    /** The room on screen: an open DM is not news. */
    roomId: string | null;
    lang: HomeLanguage;
    named: boolean;
  } = $props();
  const fresh = $derived(freshDms(me, facts, roomId));
</script>

{#if fresh.length}<div
    data-rail-dms
    class={cn(
      "flex shrink-0 flex-col gap-2.5 py-1.5 max-md:hidden",
      named ? "items-stretch" : "items-center",
    )}
  >
    <div
      role="list"
      aria-label={homeText(lang, "dms")}
      class={cn(
        "flex flex-col gap-2.5",
        named ? "items-stretch" : "items-center",
      )}
    >
      {#each fresh as { row, entry } (row.room.id)}<RailDm
          {entry}
          {row}
          {lang}
          {named}
          onnavigate={controller.callbacks.navigate}
          onmenu={controller.openMenu}
        />{/each}
    </div>
    <span
      aria-hidden="true"
      class={cn("h-px bg-border", named ? "w-full" : "w-9")}
    ></span>
  </div>{/if}
