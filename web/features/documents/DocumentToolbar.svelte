<script lang="ts">
  import { untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import { cn } from "../../lib/studio/cn";
  import type { AgentMarkView } from "../agents/model";
  import type { DocumentSession } from "./session";
  import { headingOf, paneItems, tasksDone } from "./toolbar/panes";
  import PaneTab from "./toolbar/PaneTab.svelte";
  import { moveTab } from "./toolbar/tabKeys";
  import type { DocumentPane } from "./types";
  const bar: {
    owner: DocumentSession;
    room: Room;
    pane: DocumentPane;
    lang: string;
    counts?: Partial<Record<DocumentPane, number | string>>;
    agentTitle?: string;
    /** The ✻ (`agentMark`): unused: the agents are in Equipe. */
    agent?: AgentMarkView;
    onPane(pane: DocumentPane): void;
    compact?: boolean;
    sideFileName?: string;
    /** Only these panes (the phone's bottom-bar tab), in this order. */
    only?: readonly DocumentPane[];
    /** Inside the room's single top bar (desktop): no height, border or padding of its own. */
    bare?: boolean;
    /** Panes the host already offers elsewhere (the header's ✻ for agents). */
    exclude?: readonly DocumentPane[];
  } = $props();
  const ownerState = untrack(() => bar.owner.state);
  const view = $derived(ownerState.current);
  const en = $derived(bar.lang === "en");
  const compact = $derived(bar.compact === true);
  const epic = () =>
    bar.room.epics.find(({ id }) => id === view.target?.epicId);
  const docTitle = () =>
    headingOf(view.text) || epic()?.title || bar.room.book.title;
  const titleOf = (id: DocumentPane, label: string) => {
    if (id === "doc") return docTitle();
    return id === "view" ? label : undefined;
  };
  // Only Reminders and the doc's tasks keep a count; how many files, apps or decisions there are is noise.
  const countOf = (id: DocumentPane) => {
    if (id === "doc") return (compact && tasksDone(epic())) || bar.counts?.doc;
    return id === "reminders" ? bar.counts?.reminders : undefined;
  };
  const lookOf = (id: DocumentPane) => ({
    compact,
    bare: bar.bare === true,
    labelled: bar.only !== undefined || id === "doc" || id === "view",
  });
  const frame = () => {
    if (bar.bare) return "";
    return compact
      ? "border-b border-border bg-background p-2"
      : "h-room-header border-b border-border px-2";
  };
</script>

<div
  class={cn(
    "flex min-w-0 items-center gap-2 font-sans text-foreground",
    frame(),
  )}
>
  <div
    role={compact ? "toolbar" : "tablist"}
    aria-label={en ? "Room panels" : "Painéis da sala"}
    onkeydown={moveTab}
    class={cn(
      "flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]",
      // overflow-x clips vertically too: room for the corner badges (-top-1, -right-1).
      bar.bare && "-my-1.5 py-1.5 pr-1.5",
    )}
  >
    {#each paneItems(en, bar) as item (item.id)}<PaneTab
        {item}
        look={lookOf(item.id)}
        selected={bar.pane === item.id}
        disabled={view.denied && item.id !== "doc"}
        title={titleOf(item.id, item.label)}
        count={countOf(item.id)}
        onpick={bar.onPane}
      />{/each}
  </div>
</div>
