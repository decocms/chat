<script lang="ts" module>
  /** The two lists of the smart Inbox's sidebar on a computer (approved mock v5, item 3). */
  export type SmartSidebarTab = "all" | "dms";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * The home's sidebar on a computer with the smart Inbox (approved mock v5): one selector at its
   * top, Todas | DMs (Gimenes #12814, #12842; it was Conversas | DMs and a +). The rail's cube is the Inbox (the smart Inbox's room), so the
   * sidebar has no Inbox row. Conversas is one flat list, newest first: the threads for you and your rooms
   * (InboxNav `rooms`). DMs is the DM list (DmNav). From the selector of Pamela's "uma navegação" (#1225), with two
   * tabs. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    allCount = 0,
    dmsCount = 0,
    t,
    onpick,
    unreadFirst = false,
    onorder,
    action,
    chats,
    dms,
  }: {
    mode: SmartSidebarTab;
    /** The threads and DMs unread for you: Todas' red number. */
    allCount?: number;
    /** The DMs with something new: the DMs tab's red number. */
    dmsCount?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** Unread first, then by time (Gimenes #12837): the toggle at the row's end. */
    unreadFirst?: boolean;
    onorder?: (next: boolean) => void;
    /** The DMs tab's + (a new DM, NewMessage): drawn only on DMs, never squeezed. */
    action?: Snippet;
    /** The threads you follow and your DMs (InboxNav). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
  } = $props();
  // Each tab fits its label and "99+" side by side, never squeezed (Gimenes #12792), and the + beside them keeps its
  // size (#12809): each tab is as wide as its label and pill (flex-auto, no wrap) and shares what is left; the + never
  // shrinks.
  // Todas | DMs (Gimenes #12842: the "unread first" toggle replaces a Não lidas tab), then that toggle and, on DMs, the +
  // (#12837). The unread number is on Todas, the DMs' on DMs. Each tab is as wide as its
  // label and pill (flex-auto, no wrap, never narrower than that), so the row fits a 273px sidebar with "99+" on both.
  // Where the list comes in from when the tab changes: from the right going to a tab on the right, else the left.
  let enter = $state<"left" | "right" | null>(null);
  let shown: SmartSidebarTab | null = null;
  $effect.pre(() => {
    const next = mode;
    if (shown && shown !== next) {
      const order = ["all", "dms"];
      enter = order.indexOf(next) > order.indexOf(shown) ? "right" : "left";
    }
    shown = next;
  });
  const tabs = $derived([
    { id: "all" as const, label: t("Todas"), count: allCount },
    { id: "dms" as const, label: t("DMs"), count: dmsCount },
  ]);
</script>

<div data-home-sidebar={mode} class="flex min-h-0 flex-1 flex-col">
  <SidebarHeader class="md:pr-2 md:pl-2"
    ><ToggleGroup
      type="single"
      variant="segmented"
      aria-label={t("Lista da barra lateral")}
      data-home-tabs
      class="min-w-fit flex-1"
      bind:value={
        () => mode,
        (next) => {
          // A click on the chosen tab sends "": the tab stays.
          if ((next === "all" || next === "dms") && next !== mode) onpick(next);
        }
      }
      >{#each tabs as tab (tab.id)}<ToggleGroupItem
          value={tab.id}
          data-home-tab={tab.id}
          class="min-w-fit flex-auto gap-1 px-1.5 text-xs whitespace-nowrap data-[variant=segmented]:flex-auto"
          >{tab.label}{#if tab.count}<span
              data-home-tab-count
              class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums"
              >{tab.count > 99 ? "99+" : tab.count}</span
            >{/if}</ToggleGroupItem
        >{/each}</ToggleGroup
    ><!-- Todas has the "unread first" toggle; DMs only the + (Gimenes #12851). -->{#if mode !== "dms"}<IconButton
        size="icon-xs"
        tooltipSide="bottom"
        label={unreadFirst
          ? t("Não lidas primeiro (ligado)")
          : t("Não lidas primeiro")}
        aria-pressed={unreadFirst}
        data-home-unread-first={unreadFirst ? "on" : "off"}
        class={unreadFirst
          ? "shrink-0 bg-accent text-accent-foreground"
          : "shrink-0"}
        onclick={() => onorder?.(!unreadFirst)}
        ><Icon icon="switch-vertical-01" /></IconButton
      >{:else if action}<span
        data-home-tabs-action
        class="flex shrink-0 items-center justify-center"
        >{@render action()}</span
      >{/if}</SidebarHeader
  >
  {#each tabs as tab (tab.id)}{#if mode === tab.id}<div
        data-home-pane={tab.id}
        data-active
        data-enter={enter ?? undefined}
        class={[
          "flex min-h-0 flex-1 flex-col pt-3",
          // The list comes in from the side of the tab you went to, fading in (Gimenes #12852); the tabs' pill slides
          // (ToggleGroup). No motion with prefers-reduced-motion, nor on the first draw.
          enter &&
            "animate-in duration-200 ease-out [--tw-enter-opacity:0] motion-reduce:animate-none",
          enter === "right" && "[--tw-enter-translate-x:0.75rem]",
          enter === "left" && "[--tw-enter-translate-x:-0.75rem]",
        ]}
      >
        {#if tab.id === "dms"}{@render dms()}{:else}{@render chats()}{/if}
      </div>{/if}{/each}
</div>
