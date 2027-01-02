<script lang="ts">
  import { untrack } from "svelte";
  import type { MeResult } from "../../../../shared/schemas";
  import { createApplicationCopy } from "../../application/copy";
  import type { InboxSnapshot } from "../../application/inbox";
  import { PILL_END } from "../../phone-bar/look";
  import ChatList from "../ChatList.svelte";
  import HomeSearchResults from "../HomeSearchResults.svelte";
  import type { HomeBridge } from "../types";
  import Announcements from "./Announcements.svelte";
  import type { PhoneInbox } from "./inbox.svelte";
  import NewButton from "./NewButton.svelte";
  import PhoneHomeBar from "./PhoneHomeBar.svelte";
  import PhoneHomeHead from "./PhoneHomeHead.svelte";
  import PhoneThreads from "./PhoneThreads.svelte";
  /**
   * A phone: the home is the list of conversations, like a chat app (Gimenes #3800). Like WhatsApp's chats screen: its
   * own bar ("Conversas" / "Chats" and you; no inbox, Gimenes #4144), a search field and the list the foot bar picks
   * (PhoneTabs). The + makes a room or a message. With the phone's bar, its drawer does
   * (PhoneHomeFoot), and the list starts with its name. The shell hides the app's phone bar and the DM list under this
   * layout.
   */
  const props: {
    home: HomeBridge;
    me: MeResult;
    inbox: PhoneInbox;
    view: InboxSnapshot | undefined;
  } = $props();
  const t = $derived(
    createApplicationCopy(props.home.lang === "en" ? "en" : "pt"),
  );
  // A phone's list (the smart Inbox's foot bar, PhoneTabs, picks it): Threads is the threads that are for you in all
  // your rooms (ThreadInbox, "Pra você"); Salas is every room, group and DM. The page holds the Inbox open for it
  // (AppShell).
  const tab = $derived(props.home.smartTab);
  // The search in place (HomeSearch): with words in the field, its results take the place of the list and the
  // announcements, which stay drawn under them (hidden), so Back finds them as they were.
  const search = untrack(() => props.home.search?.state);
  const found = $derived(
    !!search?.current.open &&
      search.current.inline &&
      !!search.current.query.trim(),
  );
  const list = () => ({
    me: props.me,
    facts: props.home.personal.facts.current,
    now: props.home.personal.state.current.now,
    lang: props.home.lang,
    ago: props.home.ago,
    onmenu: props.home.onroommenu,
    mentioned: props.inbox.mentioned,
  });
</script>

<main
  data-view="home"
  data-home-layout="chats"
  data-home-tab={tab}
  class={[
    "min-h-full bg-background px-2 font-sans text-base leading-6 text-foreground",
    // The last row scrolls clear of the floating +, or of the phone's bar.
    props.home.pill
      ? PILL_END
      : tab
        ? "pb-[calc(9rem+env(safe-area-inset-bottom))]"
        : "pb-[calc(8rem+env(safe-area-inset-bottom))]",
  ]}
>
  {#if props.home.pill}<PhoneHomeHead
      home={props.home}
      inbox={props.inbox}
      {t}
    />{:else}<PhoneHomeBar
      home={props.home}
      inbox={props.inbox}
      {t}
      {found}
    />{/if}
  <Announcements home={props.home} me={props.me} hidden={found} />
  {#if !props.home.pill}<NewButton home={props.home} me={props.me} />{/if}
  {#if props.home.search && found}<HomeSearchResults
      search={props.home.search}
      {...list()}
    />{/if}
  {#if tab === "threads"}<PhoneThreads
      {...props}
      {t}
      hidden={found}
    />{:else}<ChatList
      hidden={found}
      kind={tab ?? "all"}
      onnavigate={props.home.onnavigate}
      {...list()}
    />{/if}
</main>
