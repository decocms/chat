<script lang="ts" module>
  /** The smart Inbox's three places on a phone (approved mock v5; from Pamela's "uma navegação",
   *  #1225; Gui: one menu, at the foot). */
  export type PhoneTab = "inbox" | "threads" | "rooms";
</script>

<script lang="ts">
  // The phone's one bar at the foot of the home and of the smart Inbox (Gui, nav mobile,
  // c59b2cf1; the PhoneTabs of Inbox v2, deleted in #1185, back with three places in #1225): Inbox (the smart Inbox's
  // room: your agent's review), Threads (the threads for you in all your rooms, the old "Pra você" chip) and Salas (every
  // room, group and DM, the old "Todas" chip). The shell draws it (AppShell). Every notification number is red (Gimenes), in the one StateBadge.
  import RailPill from "../app-navigation/RailPill.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { cn } from "../../lib/studio/utils";
  import StateBadge from "../waits/StateBadge.svelte";
  import VibeCube from "./VibeCube.svelte";
  let {
    current,
    inboxCount = 0,
    threadsCount = 0,
    t,
    onpick,
  }: {
    current: PhoneTab;
    /** What needs you (the smart Inbox's "Precisa de você"). */
    inboxCount?: number;
    /** The threads unread for you (the desktop rail's number). */
    threadsCount?: number;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: PhoneTab) => void;
  } = $props();
  const TAB =
    "relative flex h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent font-sans text-[11px] leading-4 font-medium outline-offset-[-4px] focus-visible:outline-2 focus-visible:outline-ring";
  const tabs = $derived([
    { id: "inbox" as const, label: t("Inbox"), count: inboxCount },
    { id: "threads" as const, label: t("Threads"), count: threadsCount },
    { id: "rooms" as const, label: t("Salas"), count: 0 },
  ]);
</script>

<nav
  data-phone-tabs
  aria-label={t("Abas do início")}
  class="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-background pt-0.5 pb-[env(safe-area-inset-bottom)] md:hidden"
>
  {#each tabs as tab (tab.id)}<button
      type="button"
      data-phone-tab={tab.id}
      aria-current={current === tab.id ? "page" : undefined}
      class={cn(
        TAB,
        current === tab.id ? "text-foreground" : "text-muted-foreground",
      )}
      onclick={() => {
        if (current !== tab.id) onpick(tab.id);
      }}
      ><!-- One 24px box for the cube and the icons, so each number sits at the same place; one badge for both
        numbers, the sidebar's (StateBadge), so they have the same height and font (Gimenes, df22340d). --><span
        class="relative flex size-6 items-center justify-center"
        ><!-- Layers and a grid (Gimenes, msg 2918): an outline when the tab is not open, filled when it is; the cube
          is grey and faded when Inbox is not open, in colour when it is. -->{#if tab.id === "inbox"}<VibeCube
            size="xs"
            class={current === "inbox" ? undefined : "opacity-55 grayscale"}
          />{:else}<Icon
            icon={tab.id === "threads" ? "layers-two-01" : "grid-01"}
            size={24}
            fill={current === tab.id ? "currentColor" : "none"}
            data-phone-tab-icon={current === tab.id ? "filled" : "outline"}
          />{/if}{#if tab.count}<span
            data-phone-tab-count
            class="absolute -top-1.5 -right-2.5 flex"
            ><StateBadge
              input={{ count: tab.count }}
              {t}
              size="tray"
              surface="background"
              tooltip={false}
            /></span
          >{/if}</span
      >{tab.label}<!-- The desktop rail's mark, along the foot (Gimenes chose B, df22340d): a wide bar under the open
        tab only; news is the number, without a bar (Gimenes, msg 2863). --><RailPill
        state={current === tab.id ? "selected" : "idle"}
        class="bottom-0.5 rounded-full"
      /></button
    >{/each}
</nav>
