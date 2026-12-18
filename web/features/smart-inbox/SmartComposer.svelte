<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import type { RoomAgentSession } from "../agents/room";
  import { smartComposer } from "./agents";
  /** An Inbox discussion always has a composer. A connected agent supplies its placeholder. */
  let {
    owner,
    t,
    composer,
  }: {
    owner: RoomAgentSession;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    /** The composer, with its placeholder (undefined: its own). */
    composer: Snippet<[string | undefined]>;
  } = $props();
  const view = untrack(() => owner.state);
  const mode = $derived(smartComposer($view.data, owner.account));
</script>

{@render composer(
  mode.kind === "on" ? t("Fale com @{name}…", { name: mode.name }) : undefined,
)}
