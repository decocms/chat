<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import type { Rail } from "./rail.svelte";
  import RailQuiet from "./RailQuiet.svelte";
  /** "Outras salas (N)" at the end of the rooms outside folders: it opens Cmd+K with only them. */
  let { rail }: { rail: Rail } = $props();
  const search = (element: HTMLElement) =>
    rail.controller.openSearch(element, rail.quiet);
</script>

<div
  role="listitem"
  data-rail-quiet-loose
  class={cn("mt-2.5 flex shrink-0", !rail.named && "justify-center")}
>
  <RailQuiet
    count={rail.quiet.length}
    open={false}
    others
    named={rail.named}
    lang={rail.lang}
    ontoggle={search}
  />
</div>
