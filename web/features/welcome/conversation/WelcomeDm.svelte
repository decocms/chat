<script lang="ts">
  import { untrack } from "svelte";
  import Chat from "../../chat/Chat.svelte";
  import Composer from "../../composer/Composer.svelte";
  import type { ComposerDrafts } from "../../composer/drafts";
  import type { ComposerAgent, ComposerUpload } from "../../composer/types";
  import { dmRoom, NO_ACTIONS, welcomeBridge } from "./chatParts";
  import type { Company } from "./company.svelte";
  import { createDmSend, DM_ROOM } from "./dmSend";
  import { historyMessages, type Listener } from "./speech";
  import { welcomeText } from "../copy";
  import type { WelcomeLine } from "../model";
  import type { WelcomeSession } from "../session";
  /**
   * Your DM with @chat: the room's own chat (Chat.svelte) in the room's chat column (RoomLayoutFrame's data-room-chat:
   * full width, 24px gutters, at the foot), the welcome's lines as its history. Under it, the app's composer. @chat
   * reads no message (it answers nothing, and its channel is receive-only: src/chatChannel.ts), so what you send goes
   * to your Inbox (`toInbox`), where your agents answer; the line over the composer says so, and the Inbox opens once
   * it has the message. Until then the message shows here, as an unsent one does in a room (dmSend.ts). No line is made
   * up here, and nobody answers in this DM.
   */
  let {
    listener,
    lines,
    company,
    drafts,
    toInbox,
    oninbox,
  }: {
    listener: Listener;
    lines: readonly WelcomeLine[];
    company: Company;
    /** The app's: what you wrote is kept for your account, and sign-out removes it. */
    drafts: ComposerDrafts;
    toInbox: WelcomeSession["toInbox"];
    oninbox: () => void;
  } = $props();
  const history = $derived(historyMessages(lines, listener, company));
  const room = $derived(dmRoom(listener.me, listener.lang, history));
  const bridge = $derived(welcomeBridge(listener.me, listener.lang));
  function agentsOf({ me, progress, live }: Listener): ComposerAgent[] {
    const name = live.online ?? progress.pick;
    return name
      ? [{ name, email: me.email, kind: progress.pick ?? "claude" }]
      : [];
  }
  const noUpload: ComposerUpload = async () => {
    throw new Error(say("sendFailed"));
  };
  const say = (key: "sendFailed" | "dmFoot") => welcomeText(listener.lang, key);
  const nowhere = () => {};
  const writing = $derived({ ...room, id: DM_ROOM });
  let shown = true;
  const dm = untrack(() =>
    createDmSend({
      drafts,
      account: listener.me.email,
      toInbox: (text, clientId) => toInbox(text, clientId),
      // You left the DM while it went: you stay where you are.
      onaccepted: () => shown && oninbox(),
      noUpload,
    }),
  );
  $effect(() => {
    untrack(() => dm.resume(writing));
    return () => (shown = false);
  });
</script>

<div
  data-welcome-dm
  class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 md:px-6"
>
  <Chat
    {room}
    thread="main"
    list={history}
    vb={bridge}
    actions={NO_ACTIONS}
    outbox={dm.outbox}
    onloadolder={nowhere}
    live={false}
    rum={false}
  />
</div>
<div class="shrink-0" data-welcome-composer>
  <p class="m-0 px-4 pt-2 text-center text-xs text-muted-foreground md:px-6">
    {say("dmFoot")}
  </p>
  <Composer
    room={writing}
    thread="main"
    vb={bridge}
    {drafts}
    request={dm.request(writing)}
    upload={noUpload}
    navigate={nowhere}
    agents={agentsOf(listener)}
    voiceMessages={false}
  />
</div>
