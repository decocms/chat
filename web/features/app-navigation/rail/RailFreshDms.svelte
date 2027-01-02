<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import { freshDms } from "./place";
  import type { AppNavigationSession } from "../controller";
  import RailDm from "../RailDm.svelte";
  /** Desktop: DMs with something new, right under Home (like Discord); the room tiles follow. */
  let {
    controller,
    lang,
    named,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    named: boolean;
  } = $props();
  const {
    personal: { state: personal, facts },
    state: nav,
  } = $derived(controller);
  const fresh = $derived(
    freshDms(personal.current.me, facts.current, nav.current.roomId),
  );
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
