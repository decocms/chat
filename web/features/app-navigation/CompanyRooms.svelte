<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import RailButton from "./RailButton.svelte";
  import CompanyRoomRow from "./CompanyRoomRow.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import { homeText, type HomeLanguage } from "../home/copy";
  import type { DecoOrg, OrgRoom } from "../../../shared/schemas";
  /**
   * "Salas da empresa": a 2×2 grid button that opens the rooms open to your
   * company email domain that you did not join (GET /api/org/rooms), each with
   * who opened it and Entrar (joins and opens it). They stay out of the room
   * list, so it only holds the rooms you are in. On the rail (desktop) it sits
   * right above search and opens a popover beside it; on a phone (the Chats
   * bar, above the search field) it opens a sheet from the bottom.
   * A room opened to the company after you last looked (`new`) puts a dot on
   * the button and a "Nova" pill on its row, first in the list; closing the
   * list makes them seen.
   * With ?preview=orgs only (web/features/orgs/flag.ts): your deco organizations (Studio) come first, each with
   * "Abrir" for its main room when main rooms are on (src/orgMain.ts ORG_MAIN_ROOMS). A session with no access to
   * them (signed in before 2026-12-18) gets "Entrar de novo". Without the flag the list is as before.
   */
  let {
    rooms,
    orgs: orgsIn = [],
    orgsState: orgsStateIn = "fresh",
    lang,
    phone = false,
    row = false,
    side = "right",
    onjoin,
    onopenorg,
    onopen,
    onclose,
  }: {
    rooms: readonly OrgRoom[];
    /** Your deco organizations and their main rooms (GET /api/org/rooms). */
    orgs?: readonly DecoOrg[];
    /** "none": this session can't read your organizations (sign in again). */
    orgsState?: "fresh" | "stale" | "none";
    lang: HomeLanguage;
    /** Opens an organization's main room. */
    onopenorg?: (main: string) => void;
    /** The phone bar's round button instead of the rail's. */
    phone?: boolean;
    /** A row of the phone home's announcements (UserCenter phone) in place of a button: "Ver todas (N)", under the
     *  first rooms drawn there as cards (Requests `company`; Gimenes, df22340d msgs 3388, 3404, 3405). */
    row?: boolean;
    /** The rail's button: where its tooltip and list open (above, in the foot row of the rail with names). */
    side?: "right" | "top";
    /** Joins a room open to your company and opens it. */
    onjoin?: (room: string) => Promise<void>;
    /** Called each time the list opens: reads it again and marks what it shows as seen. */
    onopen?: () => void;
    /** Called when the list closes: nothing in it is new anymore. */
    onclose?: () => void;
  } = $props();
  // Hidden without ?preview=orgs: no org list, no "Entrar de novo".
  const orgs = $derived(ORGS_PREVIEW ? orgsIn : []);
  const orgsState = $derived(ORGS_PREVIEW ? orgsStateIn : "fresh");
  const mobile = new MediaQuery(MOBILE_QUERY);
  let open = $state(false),
    busy = $state<string | null>(null),
    failed = $state<string | null>(null),
    sheet = $state<HTMLElement | null>(null);
  const title = $derived(homeText(lang, "companyRooms"));
  const fresh = $derived(rooms.filter((room) => room.new).length);
  const label = $derived(
    fresh === 0
      ? title
      : fresh === 1
        ? homeText(lang, "companyRoomsNewOne")
        : homeText(lang, "companyRoomsNew", { n: fresh }),
  );
  // What was new while the list is open stays new until it closes: a reread after the server marked it seen says
  // `new: false`, and the pill must not vanish under the reader.
  let kept = $state<ReadonlySet<string>>(new Set());
  $effect(() => {
    if (!open) return;
    const add = rooms.filter((room) => room.new && !kept.has(room.id));
    if (add.length) kept = new Set([...kept, ...add.map((room) => room.id)]);
  });
  const isNew = (room: OrgRoom) => room.new || kept.has(room.id);
  // Unseen first (the server sorts them so too).
  const sorted = $derived(
    [...rooms].sort((a, b) => Number(isNew(b)) - Number(isNew(a))),
  );
  let wasOpen = false;
  $effect(() => {
    if (open === wasOpen) return;
    wasOpen = open;
    if (open) {
      failed = null;
      onopen?.();
    } else {
      kept = new Set();
      onclose?.();
    }
  });
  async function join(room: string) {
    if (busy || !onjoin) return;
    busy = room;
    failed = null;
    try {
      await onjoin(room);
      open = false;
    } catch {
      failed = room;
    } finally {
      busy = null;
    }
  }
</script>

<!-- The dot: the app's notification red (Count, bg-destructive), solid, ringed in the surface it sits on, at the button's top-right corner. -->
{#snippet dot(ring: string)}{#if fresh}<span
      aria-hidden="true"
      data-company-rooms-dot
      class="pointer-events-none absolute top-0.5 right-0.5 size-2.5 rounded-full bg-destructive ring-2 {ring}"
    ></span>{/if}{/snippet}

{#snippet trigger(props: Record<string, unknown>)}{#if row}<button
      {...props}
      type="button"
      data-company-rooms-button
      data-new={fresh || undefined}
      aria-label={label}
      class="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-sm text-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      ><span
        class="relative flex size-10 shrink-0 items-center justify-center rounded-lg bg-background"
        ><Icon icon="grid-01" class="size-5" />{@render dot(
          "ring-background",
        )}</span
      ><span class="flex min-w-0 flex-1 flex-col"
        ><span class="truncate font-medium">{title}</span><span
          class="truncate text-xs leading-4 text-muted-foreground"
          >{homeText(lang, "companyRoomsAll", { n: rooms.length })}</span
        ></span
      ><Icon
        icon="chevron-right"
        class="size-4 shrink-0 text-muted-foreground"
      /></button
    >{:else if phone}<Button
      {...props}
      variant="secondary"
      data-company-rooms-button
      data-new={fresh || undefined}
      aria-label={label}
      class="relative size-10 shrink-0 rounded-full p-0"
      ><Icon icon="grid-01" class="size-5" />{@render dot(
        "ring-background",
      )}</Button
    >{:else}<RailButton
      {...props}
      icon="grid-01"
      {label}
      {side}
      data-company-rooms-button
      data-new={fresh || undefined}
    >
      {#snippet badge()}{@render dot("ring-sidebar")}{/snippet}
    </RailButton>{/if}{/snippet}

{#snippet orgList()}{#if orgs.length}<p
      class="m-0 px-2 pt-1 text-xs font-medium text-muted-foreground"
    >
      {homeText(lang, "yourOrgs")}
    </p>
    <ul data-deco-orgs class="m-0 flex list-none flex-col gap-0.5 p-0">
      {#each orgs as org (org.id)}<li
          data-deco-org={org.id}
          class="flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5"
        >
          <RoomAvatar size="sm" title={org.name} {lang} surface="background" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-sm font-medium">{org.name}</span>
            {#if org.main}<span
                class="truncate text-xs leading-4 text-muted-foreground"
                >{homeText(lang, "orgMainRoom")}</span
              >{/if}
          </span>
          {#if org.main}{@const main = org.main}<Button
              size="xs"
              variant="secondary"
              class="shrink-0"
              disabled={!onopenorg}
              onclick={() => {
                open = false;
                onopenorg?.(main);
              }}>{homeText(lang, "open")}</Button
            >{/if}
        </li>{/each}
    </ul>{:else if orgsState === "none"}<div
      data-deco-orgs-signin
      class="flex items-center gap-3 px-2 py-2"
    >
      <p class="m-0 min-w-0 flex-1 text-xs text-muted-foreground">
        {homeText(lang, "orgsSignIn")}
      </p>
      <Button
        size="xs"
        variant="outline"
        class="shrink-0"
        href="/auth/studio/start?next=%2F"
        >{homeText(lang, "signInAgain")}</Button
      >
    </div>{/if}{/snippet}

{#snippet list()}{@render orgList()}{#if orgs.length}<p
      class="m-0 px-2 pt-2 text-xs font-medium text-muted-foreground"
    >
      {title}
    </p>{/if}{#if rooms.length === 0}<p
      data-company-rooms-empty
      class="m-0 px-2 py-6 text-center text-sm text-muted-foreground"
    >
      {homeText(lang, "companyRoomsEmpty")}
    </p>{:else}<ul
      class="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-0"
    >
      {#each sorted as room (room.id)}{@const who =
          room.opened_by_name || room.opened_by || ""}
        <CompanyRoomRow
          {room}
          {lang}
          sub={homeText(lang, room.people === 1 ? "openedByOne" : "openedBy", {
            who,
            n: room.people,
          })}
          failed={failed === room.id ? homeText(lang, "joinFailed") : ""}
        >
          {#snippet badge()}{#if isNew(room)}<Badge
                variant="default"
                size="sm"
                data-company-room-new
                class="shrink-0">{homeText(lang, "newRoom")}</Badge
              >{/if}{/snippet}
          {#snippet action()}<Button
              size="xs"
              class="shrink-0"
              disabled={!!busy || !onjoin}
              aria-busy={busy === room.id || undefined}
              onclick={() => join(room.id)}>{homeText(lang, "join")}</Button
            >{/snippet}
        </CompanyRoomRow>{/each}
    </ul>{/if}{/snippet}

{#if mobile.current}{@render trigger({
    "aria-haspopup": "dialog",
    "aria-expanded": open,
    onclick: () => (open = true),
  })}
  <Drawer bind:open>
    <DrawerContent
      side="bottom"
      closeLabel={homeText(lang, "close")}
      bind:ref={sheet}
      onOpenAutoFocus={(event) => {
        // Focus the sheet, not its ×: no ring or tooltip on open, Tab still walks the rows.
        event.preventDefault();
        sheet?.focus();
      }}
      tabindex={-1}
      data-company-rooms
      class="gap-2 overflow-y-auto px-3 font-sans"
    >
      <div class="flex items-center gap-2 pl-2">
        <SheetTitle class="m-0 min-w-0 flex-1 truncate text-base font-semibold"
          >{title}</SheetTitle
        >
        <IconButton
          size="icon-sm"
          label={homeText(lang, "close")}
          class="text-muted-foreground"
          onclick={() => (open = false)}><Icon icon="x" /></IconButton
        >
      </div>
      {@render list()}
    </DrawerContent>
  </Drawer>{:else}<Popover bind:open>
    <PopoverTrigger>
      {#snippet child({ props })}{@render trigger(props)}{/snippet}
    </PopoverTrigger>
    <PopoverContent
      side={phone ? "bottom" : side}
      align={side === "top" ? "start" : "end"}
      sideOffset={8}
      data-company-rooms
      aria-label={title}
      class="flex max-h-[min(28rem,calc(100dvh-2rem))] w-80 max-w-[calc(100vw-16px)] flex-col gap-1 p-1.5 font-sans text-foreground"
    >
      <p class="m-0 px-2 pt-1.5 pb-1 text-sm font-semibold">{title}</p>
      {@render list()}
    </PopoverContent>
  </Popover>{/if}
