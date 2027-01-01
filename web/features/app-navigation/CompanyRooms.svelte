<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import type { DecoOrg, OrgRoom } from "../../../shared/schemas";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import CompanyButton from "./company/CompanyButton.svelte";
  import CompanyList from "./company/CompanyList.svelte";
  import CompanyOrgs from "./company/CompanyOrgs.svelte";
  import CompanySheet from "./company/CompanySheet.svelte";
  import { createCompanyList } from "./company/list.svelte";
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
  const props: {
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
  const mobile = new MediaQuery(MOBILE_QUERY);
  const list = createCompanyList(() => props);
  const title = $derived(homeText(props.lang, "companyRooms"));
  const kind = () => {
    if (props.row) return "row";
    return props.phone ? "phone" : "rail";
  };
  const openSheet = () => {
    list.open = true;
  };
  const sheetWiring = () => ({
    "aria-haspopup": "dialog",
    "aria-expanded": list.open,
    onclick: openSheet,
  });
  const openOrg = (main: string) => {
    list.open = false;
    props.onopenorg?.(main);
  };
</script>

<!-- Your deco organizations are hidden without ?preview=orgs: no list, no "Entrar de novo". -->
{#snippet content()}{#if ORGS_PREVIEW}<CompanyOrgs
      orgs={props.orgs ?? []}
      state={props.orgsState ?? "fresh"}
      lang={props.lang}
      onopen={props.onopenorg && openOrg}
    />{/if}{#if ORGS_PREVIEW && props.orgs?.length}<p
      class="m-0 px-2 pt-2 text-xs font-medium text-muted-foreground"
    >
      {title}
    </p>{/if}<CompanyList
    {list}
    lang={props.lang}
    canJoin={!!props.onjoin}
  />{/snippet}

{#if mobile.current}<CompanyButton
    kind={kind()}
    rooms={props.rooms}
    lang={props.lang}
    side={props.side ?? "right"}
    wiring={sheetWiring()}
  />
  <CompanySheet bind:open={list.open} {title} lang={props.lang}
    >{@render content()}</CompanySheet
  >{:else}<Popover bind:open={list.open}>
    <PopoverTrigger>
      {#snippet child({ props: wiring })}<CompanyButton
          kind={kind()}
          rooms={props.rooms}
          lang={props.lang}
          side={props.side ?? "right"}
          {wiring}
        />{/snippet}
    </PopoverTrigger>
    <PopoverContent
      side={props.phone ? "bottom" : (props.side ?? "right")}
      align={props.side === "top" ? "start" : "end"}
      sideOffset={8}
      data-company-rooms
      aria-label={title}
      class="flex max-h-[min(28rem,calc(100dvh-2rem))] w-80 max-w-[calc(100vw-16px)] flex-col gap-1 p-1.5 font-sans text-foreground"
    >
      <p class="m-0 px-2 pt-1.5 pb-1 text-sm font-semibold">{title}</p>
      {@render content()}
    </PopoverContent>
  </Popover>{/if}
