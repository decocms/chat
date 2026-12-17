<script lang="ts">
  // One row of an inbox: a room's thread (InboxList) or a DM (DmNav). The thread passes its
  // progress and status tooltip; a DM is the simple variant, with neither. A thread of the Inbox that waits on you
  // (`ask`) says why and how urgent in the row; what is asked and what to do next are in its tooltip.
  import type { Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { localTimes } from "../chat/time";
  import {
    roomMenuTrigger,
    type OpenRoomMenu,
  } from "../app-navigation/roomMenuTrigger";
  import type { InboxPreviewWho } from "./inbox";
  import StateBadge from "../waits/StateBadge.svelte";
  import {
    badgeTip,
    type BadgeCopy,
    type StateBadgeInput,
  } from "../waits/badge";
  let {
    href,
    selected = false,
    title,
    place = null,
    time = null,
    count = null,
    strong = false,
    muted = false,
    done = false,
    preview = null,
    draft = null,
    pending = false,
    badge = null,
    t,
    progress,
    tip,
    labels,
    avatar,
    onopen,
    menu,
    menuOpen = false,
    shortcut = null,
    ask = null,
    pinned = null,
    dot = null,
    ...rest
  }: {
    /** Pinned on top of its list (the Inbox's "chat"): a pin after the title, with these words for a screen reader. */
    pinned?: string | null;
    /** Something new here that has no number (the Inbox's "chat": a notice, the summary): a red dot at the preview
     *  line's end, with these words for a screen reader. */
    dot?: string | null;
    /** A link (a DM) or, without it, a button (a thread). */
    href?: string;
    selected?: boolean;
    title: string;
    /** Where the row is (the Inbox: the room's name), at the start of the preview line ("room · Ana: …"). A room's
     *  own rows have none. */
    place?: string | null;
    time?: string | null;
    /** How many items the row stands for, beside the time: the number, and its words ("3 mensagens"). */
    count?: { n: number; label: string } | null;
    /** Unread: a bolder title and time. */
    strong?: boolean;
    /** A done thread: a quieter title. */
    muted?: boolean;
    /** A done thread: a ✓, and its avatar at 45%. */
    done?: boolean;
    /** Who wrote last, WhatsApp style: "✓✓ Você: …", "<agent mark> claude: …", "<b>Ana:</b> …", or the text alone.
     * The "Name:" is the preview's muted ink at medium weight, as WhatsApp's: never the title's color or bold. */
    preview?: { text: string; who: InboxPreviewWho } | null;
    /** An unsent draft of this thread on this device, WhatsApp style: it takes the preview's place, as a pencil and
     *  "Rascunho: …" with the label in the warning color. */
    draft?: { label: string; text: string } | null;
    /** The preview is still loading. */
    pending?: boolean;
    /** The row's one state badge (waits/badge.ts): what waits on you, else unread, else a thread of yours. */
    badge?: StateBadgeInput | null;
    /** The app's copy, for the badge's label and tooltip. */
    t: BadgeCopy;
    /** A thread's progress, 0..1, and its status text color (epicStatusLooks). */
    progress?: { value: number; color: string };
    /** On hover, the app's tooltip (portalled: never under the next row): its lines, the first one bolder. */
    tip?: string[];
    labels: { you: string };
    avatar: Snippet;
    onopen: (event: MouseEvent) => void;
    /** A thread: a right-click, a long press or Shift+F10 on the row opens its menu (roomMenuTrigger). */
    menu?: OpenRoomMenu;
    /** The row's menu is open: the row reads as hovered and its tooltip stays away. */
    menuOpen?: boolean;
    /** A thread among the list's first rows: its keys as the hint writes them ("⌘1", only while the pointer is on
     *  the row), its keys for `aria-keyshortcuts`, and the tooltip's line. The modifier with the digit opens the row
     *  (InboxList). */
    shortcut?: { hint: string; aria: string; tip: string } | null;
    /** What waits on you here (the Inbox's "Esperam por você"): the reason takes the preview's place after the room.
     *  No priority pill (Pamela, 2026-12-17: the priority shows only in chat's summary). The request's words and the
     *  next action are in the tooltip: the row keeps two lines (Gimenes #12975). */
    ask?: {
      reason: string;
      text: string;
      next: string;
      /** "Próxima ação", for a screen reader before `next`. */
      nextLabel: string;
    } | null;
    [key: `data-${string}`]: string | undefined;
  } = $props();
  // A time in the text ("… 17:30 UTC", a call thread's title) reads in this device's time zone.
  const oneLine = (text: string) =>
    localTimes(text).replace(/\s+/g, " ").trim();
  // One tooltip per row (Gimenes #8905): the badge's lines join the row's tooltip, and the badge drops its own.
  const lines = $derived.by(() => {
    if (!tip?.length) return tip;
    const extra = [
      ...(badge ? badgeTip(badge, t) : []),
      ...(count ? [count.label] : []),
      ...(shortcut ? [shortcut.tip] : []),
    ].filter((l) => !tip.includes(l));
    return [...tip, ...extra];
  });
  // The keyboard focus is an outline on the hover pill itself (the ::before, with its inset and radius), so it has
  // the pill's size and round corners (Gimenes: a ring on the whole row was a bigger, square box).
  const ROW =
    "group/row relative flex w-full min-w-0 cursor-pointer gap-2.5 border-0 bg-transparent px-3 py-2.5 text-left font-sans text-sidebar-foreground no-underline outline-none before:pointer-events-none before:absolute before:inset-x-1 before:inset-y-0.5 before:rounded-lg before:content-[''] hover:before:bg-sidebar-accent/70 focus-visible:before:bg-sidebar-accent/70 focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-ring max-md:py-3";
</script>

{#snippet body()}
  <span class="relative z-[1] shrink-0"
    ><!-- A done thread: the avatar of its opener at 45% (room f94aedb83899). Only the avatar, not the key hint. --><span
      data-inbox-avatar
      class={cn("block", done && "opacity-45")}>{@render avatar()}</span
    >{#if shortcut}<!-- The row's keys, only while the pointer is on the row. On the avatar's corner and out of the flow: the row does not move, and the title line keeps its time and the preview line its badge. --><kbd
        data-inbox-digit
        aria-hidden="true"
        class="pointer-events-none absolute -top-1.5 -left-2 inline-flex h-4 items-center justify-center rounded-sm border border-border bg-background px-1 font-sans text-[10px] leading-none font-medium whitespace-nowrap text-muted-foreground opacity-0 group-hover/row:opacity-100 max-md:hidden"
        >{shortcut.hint}</kbd
      >{/if}</span
  >
  <span class="relative z-[1] flex min-w-0 flex-1 flex-col gap-0.5">
    <span data-inbox-title-line class="flex h-5 min-w-0 items-center gap-1.5">
      <span
        class={cn(
          "min-w-0 flex-1 truncate text-[13px] leading-5",
          strong ? "font-semibold" : "font-medium",
          muted && "text-muted-foreground",
          pinned && "flex-none",
        )}>{localTimes(title)}</span
      >{#if pinned}<Icon
          icon="pin-02"
          size={12}
          aria-label={pinned}
          data-inbox-pinned
          class="shrink-0 text-muted-foreground"
        /><span class="flex-1"></span>{/if}
      {#if count}<!-- A count is red, as every notification count (Gimenes): the number, its words for a screen reader. --><span
          data-inbox-count
          role="img"
          aria-label={count.label}
          title={tip?.length ? undefined : count.label}
          class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums"
          >{count.n > 99 ? "99+" : count.n}</span
        >{/if}
      {#if time}<span
          class={cn(
            "shrink-0 text-[11px]",
            strong ? "text-foreground" : "text-muted-foreground",
          )}>{time}</span
        >{/if}
    </span>
    <!-- One fixed height with or without the 18px badge: opening a DM drops its count, and the rows under it must
         not move up 2px (Gimenes: Inbox ↔ Você shifted the list). -->
    <span
      data-inbox-preview-line
      class="flex h-[18px] min-w-0 items-center gap-1.5"
    >
      {#if pending}<Skeleton class="h-3 w-3/4" />{:else}<span
          class="min-w-0 flex-1 truncate text-xs text-muted-foreground"
          >{#if place}<span
              data-inbox-place
              class="font-medium text-foreground/70">{place}</span
            >{" · "}{/if}{#if ask}<span
              data-inbox-reason
              class="font-medium text-foreground/80">{ask.reason}</span
            >{:else if draft}<span data-inbox-draft
              ><Icon
                icon="pencil-01"
                size={12}
                class="mr-1 inline-block align-[-2px] text-warning"
              /><b class="font-medium text-warning">{draft.label}:</b
              >{" "}{oneLine(draft.text)}</span
            >{:else if preview}{#if preview.who?.kind === "you"}<span
                class="mr-1 tracking-[-3px] text-muted-foreground"
                aria-hidden="true">✓✓</span
              ><b class="font-medium">{labels.you}:</b>{" "}
            {:else if preview.who?.kind === "agent"}<!-- The agent by its plain name, as a person's. --><b
                data-inbox-agent={preview.who.name}
                class="font-medium text-muted-foreground">{preview.who.name}:</b
              >{" "}
            {:else if preview.who?.kind === "person"}<b
                class="font-medium text-muted-foreground">{preview.who.name}:</b
              >{" "}
            {/if}<span data-inbox-preview-text>{oneLine(preview.text)}</span
            >{/if}</span
        >{/if}
      {#if badge}<StateBadge
          input={badge}
          {t}
          tooltip={!tip?.length}
        />{/if}{#if dot}<span
          data-inbox-dot
          role="img"
          aria-label={dot}
          class="size-2 shrink-0 rounded-full bg-destructive"
        ></span>{/if}{#if done}<span class="text-xs text-muted-foreground"
          >✓</span
        >{/if}
    </span>
    {#if progress}<!-- The progress, a thin bar under the preview in the status color, out of the flow: every row has the same two lines' height (Gimenes #12975). A native value: no inline styles here. -->
      <progress
        aria-hidden="true"
        value={progress.value * 100}
        max="100"
        class={cn(
          "pointer-events-none absolute inset-x-0 -bottom-1.5 block h-[2px] w-full appearance-none overflow-hidden rounded-full border-0 bg-transparent [&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-current [&::-webkit-progress-bar]:bg-transparent [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-current",
          progress.color,
        )}
      ></progress>{/if}
  </span>
{/snippet}

{#snippet row(props: Record<string, unknown>)}{#if href}<a
      {...rest}
      {...props}
      {href}
      aria-current={selected ? "page" : undefined}
      class={cn(
        ROW,
        selected && "before:bg-sidebar-accent hover:before:bg-sidebar-accent",
      )}
      onclick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        if (event.currentTarget.isConnected) onopen(event);
      }}>{@render body()}</a
    >{:else}<button
      {...rest}
      {...props}
      type="button"
      use:roomMenuTrigger={menu}
      aria-keyshortcuts={[menu && "Shift+F10", shortcut?.aria]
        .filter(Boolean)
        .join(" ") || undefined}
      aria-current={selected ? "page" : undefined}
      class={cn(
        ROW,
        // A long press opens the row's menu, so on a touch screen it does not also select the title.
        menu && "pointer-coarse:select-none [-webkit-touch-callout:none]",
        (selected || menuOpen) &&
          "before:bg-sidebar-accent hover:before:bg-sidebar-accent",
      )}
      onclick={(event) => {
        if (event.currentTarget.isConnected) onopen(event);
      }}>{@render body()}</button
    >{/if}{/snippet}

{#if tip?.length}<Tooltip delayDuration={400} disabled={menuOpen}>
    <TooltipTrigger>
      {#snippet child({ props })}{@render row(props)}{/snippet}
    </TooltipTrigger>
    <TooltipContent
      side="right"
      sideOffset={6}
      class="flex max-w-64 flex-col gap-0.5 text-left text-balance"
      >{#each lines ?? [] as line, index (index)}<span
          class={index ? "font-normal opacity-80" : "font-semibold"}
          >{line}</span
        >{/each}</TooltipContent
    >
  </Tooltip>{:else}{@render row({})}{/if}
