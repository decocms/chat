<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import InputGroup from "../../lib/studio/InputGroup.svelte";
  import InputGroupAddon from "../../lib/studio/InputGroupAddon.svelte";
  import InputGroupInput from "../../lib/studio/InputGroupInput.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { roomIcon, type RoomSummary } from "../home/model";
  import { badge } from "../../../shared/state/select";
  import type { Facts } from "../../../shared/state/types";
  import StateBadge from "../waits/StateBadge.svelte";
  import CallBadge from "../rooms/CallBadge.svelte";
  import { RAIL_COUNT_AT } from "../rooms/railBadges";
  import RailPill from "./RailPill.svelte";
  import { folderLabel, folderSignals, type RailFolder } from "./railFolders";
  import { KBD_CLASS } from "./shortcut";
  import { roomMenuTrigger, type MenuPoint } from "./roomMenuTrigger";
  import { knownTint, tintText } from "./tints";
  /**
   * A folder on the rail (like Discord's server folders). Closed: one tile with
   * the first four rooms' icons in a 2×2 grid, the red number of what waits on
   * you in all of them, the edge dot when any has news, and the green
   * speaker when a call is on in any of them. Open: a header tile
   * (the folder icon, in the folder's color) and its rooms below it, on one
   * solid block. A click opens or closes it; a right-click opens its menu.
   * A double click or F2 opens its name field beside it (`naming`), with the
   * name selected: Enter or a click outside saves, Esc cancels. A folder just
   * made opens it empty: Enter keeps its first room's name, Esc undoes it.
   * The tile's content takes no pointer: the first click swaps it (the 2×2
   * icons for the folder icon), and a double click needs one target.
   */
  let {
    folder,
    rooms,
    open,
    lang,
    facts,
    selected = false,
    target = false,
    ontoggle,
    onmenu,
    naming = null,
    onrename,
    onname,
    oncancelname,
    named = false,
    children,
  }: {
    folder: RailFolder;
    rooms: readonly RoomSummary[];
    open: boolean;
    lang: HomeLanguage;
    /** The state module's facts: the closed folder's red number is the `badge` of its rooms, its mark their news. */
    facts: Facts;
    /** The open room is in this folder: a closed folder shows the current bar. */
    selected?: boolean;
    /** A dragged room is over it: let go to put it in. */
    target?: boolean;
    ontoggle: () => void;
    onmenu?: (trigger: HTMLElement, point?: MenuPoint) => void;
    /** Its name field is open: `made` for a folder just made. */
    naming?: { made: boolean } | null;
    /** A double click or F2: open the name field. */
    onrename?: () => void;
    /** Enter or a click outside, with what was typed. */
    onname?: (typed: string) => void;
    /** Esc. */
    oncancelname?: () => void;
    /** The rail with names (railNames.ts): the head is a row with the folder's name, the block the rail's width. */
    named?: boolean;
    /** The rooms, each a rail tile (AppNavigation sorts them). */
    children: Snippet;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const name = $derived(folderLabel(folder, rooms) ?? t("Pasta"));
  let head = $state<HTMLElement | null>(null),
    tileButton = $state<HTMLButtonElement | null>(null),
    field = $state<HTMLInputElement | null>(null),
    typed = $state("");
  // Each opening starts from the name it has (a folder just made: empty, its first room's name as the hint).
  $effect(() => {
    if (naming) typed = naming.made ? "" : (folder.name ?? "");
  });
  const waiting = $derived(
    badge(facts, { rooms: rooms.map((room) => room.id) }),
  );
  const signals = $derived(folderSignals(rooms, facts, waiting));
  const pill = $derived(
    open ? "idle" : selected ? "selected" : (signals.unread ?? "idle"),
  );
  const call = $derived(
    signals.call.length
      ? homeText(lang, "inCall", { names: signals.call.join(", ") })
      : "",
  );
  const details = $derived(
    [
      t(rooms.length === 1 ? "{n} sala" : "{n} salas", { n: rooms.length }),
      call,
      signals.count
        ? homeText(lang, "waiting", { n: signals.count })
        : signals.unread
          ? homeText(lang, signals.unread === "human" ? "newHuman" : "newAgent")
          : "",
    ].filter(Boolean),
  );
</script>

{#snippet tile()}
  <RailPill state={pill} />
  {#if open}<Icon
      icon="folder"
      class={cn("pointer-events-none size-5", tintText(knownTint(folder.tint)))}
    />{:else}<span
      data-rail-folder-icons
      class="pointer-events-none grid grid-cols-2 grid-rows-2 gap-0.5 p-1"
      >{#each rooms.slice(0, 4) as room (room.id)}<Avatar
          subject={{
            kind: "room",
            title: room.title ?? "deco.chat",
            picture: roomIcon(room),
          }}
          size="3xs"
          class="size-[0.8125rem] rounded-xs"
        />{/each}</span
    >{/if}
  {#if !open}<StateBadge
      input={{ count: waiting }}
      {lang}
      size="tray"
      class={RAIL_COUNT_AT}
    />{/if}
  {#if !open && call}<CallBadge label={call} corner="top" />{/if}
{/snippet}

<div
  data-rail-folder={folder.id}
  data-open={open || undefined}
  class={cn(
    "flex flex-col rounded-[1.0625rem] outline-offset-2 transition-colors duration-200 ease-out motion-reduce:transition-none",
    named ? "w-full items-stretch" : "w-12 items-center",
    open ? "bg-sidebar-accent py-1.5" : "bg-transparent",
    target && "outline-2 outline-solid outline-foreground",
  )}
>
  <div
    data-rail-folder-head
    class={cn("relative flex select-none", named && "w-full")}
    use:roomMenuTrigger={onmenu}
    bind:this={head}
  >
    <Tooltip>
      <TooltipTrigger>
        {#snippet child({ props })}
          <button
            {...props}
            type="button"
            draggable="false"
            data-rail-folder-tile
            aria-expanded={open}
            aria-label={[name, ...details].join(" · ")}
            aria-keyshortcuts={onmenu
              ? onrename
                ? "Shift+F10 F2"
                : "Shift+F10"
              : undefined}
            bind:this={tileButton}
            class={cn(
              "relative flex shrink-0 cursor-pointer items-center border-0 p-0 outline-offset-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring motion-reduce:transition-none",
              named
                ? [
                    "group h-9 w-full min-w-0 justify-start gap-2.5 rounded-xl bg-transparent pr-2 pl-2 text-left text-sm font-medium text-sidebar-foreground",
                    open ? "hover:bg-sidebar" : "hover:bg-sidebar-accent",
                  ]
                : [
                    "size-9 justify-center rounded-[0.6875rem]",
                    open
                      ? "bg-transparent hover:bg-sidebar"
                      : "bg-sidebar-accent hover:bg-muted",
                  ],
            )}
            onclick={(event) => {
              if (event.currentTarget.isConnected) ontoggle();
            }}
            ondblclick={(event) => {
              if (!onrename) return;
              event.preventDefault();
              onrename();
            }}
            onkeydown={(event) => {
              if (event.key !== "F2" || !onrename) return;
              event.preventDefault();
              onrename();
            }}
          >
            {#if named}<span
                class={cn(
                  "relative flex size-9 shrink-0 items-center justify-center rounded-[0.6875rem] transition-colors duration-150 motion-reduce:transition-none",
                  !open && "bg-sidebar-accent group-hover:bg-muted",
                )}>{@render tile()}</span
              ><span class="min-w-0 truncate">{name}</span
              >{:else}{@render tile()}{/if}
          </button>
        {/snippet}
      </TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={8}
        class="flex max-w-64 flex-col gap-0.5 py-1.5 text-left"
      >
        <span>{name}</span>
        <span class="font-normal opacity-60">{details.join(" · ")}</span>
      </TooltipContent>
    </Tooltip>
  </div>
  {#if naming && head}<Popover
      open
      onOpenChange={(open) => {
        if (!open) onname?.(typed);
      }}
    >
      <PopoverContent
        customAnchor={head}
        side="right"
        align="start"
        sideOffset={10}
        class="w-64 p-1.5"
        data-folder-name-field={folder.id}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          field?.focus();
          field?.select();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (tileButton?.isConnected)
            tileButton.focus({ preventScroll: true });
        }}
        onEscapeKeydown={(event) => {
          event.preventDefault();
          oncancelname?.();
        }}
      >
        <form
          onsubmit={(event) => {
            event.preventDefault();
            onname?.(typed);
          }}
        >
          <InputGroup>
            <InputGroupAddon class="pr-0"
              ><Icon
                icon="folder"
                class={tintText(knownTint(folder.tint))}
              /></InputGroupAddon
            ><InputGroupInput
              bind:ref={field}
              bind:value={typed}
              maxlength={40}
              autocomplete="off"
              spellcheck={false}
              aria-label={t("Nome da pasta")}
              placeholder={t("Nome da pasta")}
            />
          </InputGroup>
          <p
            class="m-0 mt-1.5 flex flex-wrap items-center gap-1 px-1 text-xs text-muted-foreground"
          >
            <kbd class={KBD_CLASS}>Enter</kbd>{naming.made
              ? t("criar")
              : t("salvar")}
            <span aria-hidden="true">·</span>
            <kbd class={KBD_CLASS}>Esc</kbd>{naming.made
              ? t("desfazer")
              : t("cancelar")}
            {#if !naming.made}<span aria-hidden="true">·</span>{t(
                rooms.length === 1 ? "{n} sala" : "{n} salas",
                { n: rooms.length },
              )}{/if}
          </p>
        </form>
      </PopoverContent>
    </Popover>{/if}
  <!-- Opens and closes in under 250 ms (height and opacity, ease-out); reduced motion just shows or hides it. -->
  <div
    data-rail-folder-rooms
    inert={!open}
    class={cn(
      "grid w-full transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
    )}
  >
    <div
      role="list"
      aria-label={name}
      class={cn(
        "flex min-h-0 flex-col",
        named ? "items-stretch" : "items-center",
        open ? "overflow-visible" : "overflow-hidden",
      )}
    >
      {@render children()}
    </div>
  </div>
</div>
