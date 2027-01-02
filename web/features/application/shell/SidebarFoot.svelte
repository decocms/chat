<script lang="ts">
  import { untrack, type ComponentProps } from "svelte";
  import Requests from "../../app-navigation/Requests.svelte";
  import CallPanel from "../../call/CallPanel.svelte";
  import { callHub } from "../../call/hub";
  import NotifyOffer from "../../notifications/NotifyOffer.svelte";
  import AppOffer from "../../user-center/AppOffer.svelte";
  import InboxShortcut from "../../user-center/InboxShortcut.svelte";
  import UpdateRow from "../../user-center/UpdateRow.svelte";
  import UserCenter from "../../user-center/UserCenter.svelte";
  import DmAgents from "./DmAgents.svelte";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell } = $props();
  const NO_INVITES: ComponentProps<typeof Requests>["invites"] = [];
  const shell = untrack(() => props.shell),
    { appInstalled, callbacks } = shell.services.navigation;
  // The call I am in is the app's (callHub): off a room (Home, the archive, the settings), the list's foot shows its
  // panel; opening it goes back to the call's room, whose view opens the stage.
  const calls = callHub(),
    liveCall = calls.live;
  const call = $derived(liveCall.current);
  // The panel takes me to the call's room with the stage open (the room's view takes the ask: hub.openStage).
  function openCall(camera: boolean) {
    if (!shell.current() || !call) return;
    const { room } = call;
    calls.openStage(room, camera);
    shell.go(`/b/${room}`);
  }
  const openStage = () => openCall(false);
  const openCamera = () => openCall(true);
</script>

{#snippet callPanel()}{#if call}<CallPanel
      call={call.session}
      title={call.title}
      onopen={openStage}
      oncamera={openCamera}
      t={shell.services.t}
    />{/if}{/snippet}
<UserCenter above={call ? callPanel : undefined}
  ><UpdateRow
    show={!!shell.services.personal.state.current.updateAvailable}
    lang={shell.lang}
  /><NotifyOffer
    owner={shell.services.pwa}
    lang={shell.services.language}
    row
  /><AppOffer
    installed={appInstalled.current}
    lang={shell.lang}
  />{#if shell.account.me}<Requests
      center
      invites={shell.account.me.invites ?? NO_INVITES}
      requests={shell.account.me.requests}
      lang={shell.lang}
      onjoin={callbacks.answerInvite}
      onanswer={callbacks.answerRequest}
    />{#if !shell.place.smartDesk}<!-- Not in the smart Inbox: its summary is where you act (Pamela, 2026-12-17). --><InboxShortcut
        waits={shell.account.me.waits}
        lang={shell.lang}
        onopen={shell.openInbox}
      />{/if}{/if}{#if shell.place.dmRoute || shell.place.listRoute}<DmAgents
      lang={shell.lang}
      summary={!shell.place.dmRoute}
    />{/if}</UserCenter
>
