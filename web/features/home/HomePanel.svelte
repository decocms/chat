<script lang="ts" module>
  import type { Wait } from "./model";

  const NO_WAITS: readonly Wait[] = [];
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { badge, roomRows } from "../../../shared/state/select";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { homeText } from "./copy";
  import { Desk } from "./desk/desk.svelte";
  import DeskHome from "./desk/DeskHome.svelte";
  import { byImportance } from "./deskHand";
  import { keepAccountFresh } from "./fresh.svelte";
  import HomeSkeleton from "./HomeSkeleton.svelte";
  import { PhoneInbox } from "./phone/inbox.svelte";
  import PhoneHome from "./phone/PhoneHome.svelte";
  import TabMark from "./TabMark.svelte";
  import type { HomeBridge } from "./types";
  /** The home: on a phone your conversations (PhoneHome), else the desk (DeskHome), which is also a phone's home before
   *  the first conversation. What you picked in one (a pill, a filter) stays while the other is on screen. */
  const props: HomeBridge = $props();
  const account = () => props.personal.state.current;
  const facts = () => props.personal.facts.current;
  const away = () => props.away ?? false;
  const inbox = untrack(() => props.inbox?.state);
  const threads = new PhoneInbox(() => ({
    facts: facts(),
    me: account().me,
    view: inbox?.current,
  }));
  const waits = $derived(byImportance(account().me?.waits ?? NO_WAITS));
  const desk = new Desk(() => waits);
  const mobile = new MediaQuery(MOBILE_QUERY);
  keepAccountFresh(() => props.personal, away);
  const loading = () =>
    (!account().me && !account().error) ||
    (props.smartTab === "threads" && threads.loading);
</script>

<TabMark waiting={badge(facts(), "all")} away={away()} />
{#if mobile.current && loading()}
  <!-- A phone while your account loads, and on Threads until the list's first page too: the search, rows and + where
       the home draws them (Gimenes msg 3437). The one skeleton of a load: the list draws no second one (msg 4121). -->
  <HomeSkeleton
    label={homeText(props.lang, "loading")}
    lang={props.lang}
    chats
    pill={props.pill}
  />
{:else if mobile.current && account().me && roomRows(facts(), "all").length}
  <PhoneHome
    home={props}
    me={account().me!}
    inbox={threads}
    view={inbox?.current}
  />
{:else}
  <DeskHome home={props} {desk} />
{/if}
