<script lang="ts" module>
  import type { OrgRoom } from "../../../../shared/schemas";

  const NO_ROOMS: readonly OrgRoom[] = [];
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import type { MeResult } from "../../../../shared/schemas";
  import CompanyRooms from "../../app-navigation/CompanyRooms.svelte";
  import Requests from "../../app-navigation/Requests.svelte";
  import NotifyOffer from "../../notifications/NotifyOffer.svelte";
  import InstallCard from "../../pwa/InstallCard.svelte";
  import { userCenterCount } from "../../user-center/count";
  import UpdateRow from "../../user-center/UpdateRow.svelte";
  import UserCenter from "../../user-center/UserCenter.svelte";
  import type { HomeBridge } from "../types";
  import { CARDS, companyRooms } from "./announcements";
  /**
   * The announcements (the phone's user center, Gimenes step 4): the desktop sidebar's rows, in its order, under the
   * search, then "Salas da empresa" (rooms open to your company: the old 2×2 button of the top bar). Room invites and
   * message requests are cards with their two answers. Each notice goes when it is done; inside a room only their
   * count shows, on ← (RoomHeader). This list draws only on a phone.
   */
  const props: {
    home: HomeBridge;
    me: MeResult;
    /** Out of sight but kept: the search shows its results. */
    hidden: boolean;
  } = $props();
  // The services' stores: the same ones for the app's life.
  const { pwa, company, orgs } = untrack(() => ({
    pwa: props.home.pwa.state,
    company: props.home.company,
    orgs: props.home.orgs,
  }));
  const update = () => props.home.personal.state.current.updateAvailable;
  // How many rows the user center has (the bar's avatar shows the number).
  const count = () =>
    userCenterCount({ update: update(), pwa: $pwa, me: props.me });
  const rooms = $derived(company?.current ?? NO_ROOMS);
  const places = $derived(orgs?.current);
  const open = $derived(
    companyRooms(props.me, rooms, places?.list.length ?? 0),
  );
</script>

{#if count() || open.cards.length || open.more}<div
    hidden={props.hidden}
    class="mb-2 px-2"
  >
    <UserCenter phone
      ><UpdateRow show={!!update()} lang={props.home.lang} /><InstallCard
        owner={props.home.pwa}
        lang={props.home.lang}
        row
      /><NotifyOffer
        owner={props.home.pwa}
        lang={props.home.lang}
        row
      /><Requests
        center
        cards
        variant="list"
        limit={CARDS}
        company={open.cards}
        oncompany={props.home.oncompany}
        invites={props.me.invites ?? []}
        requests={props.me.requests}
        lang={props.home.lang}
        onjoin={props.home.onjoin}
        onanswer={props.home.onanswer}
      />{#if open.more}<CompanyRooms
          phone
          row
          {rooms}
          orgs={places?.list ?? []}
          orgsState={places?.state ?? "fresh"}
          lang={props.home.lang}
          onjoin={props.home.oncompany}
          onopenorg={props.home.onorg}
          onopen={props.home.oncompanyopen}
          onclose={props.home.oncompanyclose}
        />{/if}<!-- No "N precisam de você · Abrir Inbox" here: the foot bar's Inbox tab carries that number and opens
          the Inbox (Gimenes, df22340d msg 3484). The computer's sidebar keeps it (AppShell). --></UserCenter
    >
  </div>{/if}
