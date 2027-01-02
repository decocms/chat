<script lang="ts">
  import DmNav from "../../app-navigation/DmNav.svelte";
  import { openNewThread } from "../../app-navigation/newThreadLauncher";
  import NewMessage from "../../app-navigation/NewMessage.svelte";
  import { newThreadShortcut } from "../../app-navigation/shortcut";
  import { openBroadcastComposer } from "../../broadcasts/composer";
  import type { SearchFilter } from "../../chat/roomSearch";
  import type { ComposerDrafts } from "../../composer/drafts";
  import { inboxFilter } from "../../list-pills/model";
  import ChatPinned from "../../smart-inbox/ChatPinned.svelte";
  import SmartSidebar from "../../smart-inbox/SmartSidebar.svelte";
  import WelcomeRow from "../../welcome/WelcomeRow.svelte";
  import InboxNav from "../InboxNav.svelte";
  import type { ListBox } from "./listBox.svelte";
  import { searchPeople } from "./searchPeople";
  import type { Shell } from "./shell.svelte";
  import SidebarSearch from "./SidebarSearch.svelte";
  const props: {
    shell: Shell;
    listBox: ListBox;
    drafts: ComposerDrafts | undefined;
  } = $props();
  const shell = $derived(props.shell);
  const people = $derived(searchPeople(shell));
  const newThread = () => openNewThread({ mode: "inbox" });
</script>

<!-- One "chat" row: once the welcome is your DM with @chat, the pinned "chat" (ChatPinned, always drawn since #1379,
     with a stand-in before the Inbox has a line) is that row, and this one goes. It used to wait for the Inbox's row in
     /api/me, so a new account (an Inbox with no line yet) had two "chat" rows. -->
{#snippet welcomeTop()}{#if shell.welcome.row !== "dm"}<WelcomeRow
      lang={shell.services.language}
      state={shell.welcome.row}
      current={shell.welcome.shown}
      onopen={shell.welcome.openRow}
    />{/if}{/snippet}
{#snippet pinned()}<ChatPinned
    me={shell.account.me}
    facts={shell.services.personal.facts.current}
    selected={shell.place.smartDesk || shell.welcome.dmHere}
    lang={shell.lang}
    now={shell.services.personal.state.current.now}
    onopen={shell.openInbox}
  />{/snippet}
{#snippet action()}{#if shell.account.me}<NewMessage
      me={shell.account.me}
      lang={shell.services.language}
      onconnect={shell.services.navigation.callbacks.connect}
      ondismiss={shell.services.navigation.callbacks.dismiss}
      ongroup={shell.services.navigation.callbacks.group}
      onbroadcast={openBroadcastComposer}
      onthread={newThread}
      shortcut={newThreadShortcut}
    />{/if}{/snippet}
{#snippet chats()}<InboxNav
    owner={shell.inbox}
    filter={inboxFilter(shell.desk.mode)}
    services={shell.services}
    drafts={props.drafts}
  />{/snippet}
<!-- DMs: by time only (Gimenes #12851), "Você" among them (Pamela, as the desktop app). -->
{#snippet dms()}<DmNav
    controller={shell.services.navigation}
    lang={shell.services.language}
    header={false}
    flat
  />{/snippet}
{#snippet search(value: SearchFilter)}{#if shell.smartRoom.room}<SidebarSearch
      {shell}
      room={shell.smartRoom.room}
      {value}
    />{/if}{/snippet}
<SmartSidebar
  mode={shell.desk.mode}
  t={shell.services.t}
  onpick={shell.desk.pick}
  onclose={props.listBox.beside ? props.listBox.toggle : undefined}
  counts={shell.account.signedIn ? shell.counts : undefined}
  top={shell.welcome.session ? welcomeTop : undefined}
  {search}
  searchLabel={shell.smartRoom.inbox
    ? shell.services.t("Buscar no Inbox")
    : shell.services.t("Buscar na conversa")}
  searchPeople={people}
  {pinned}
  {action}
  {chats}
  {dms}
/>
