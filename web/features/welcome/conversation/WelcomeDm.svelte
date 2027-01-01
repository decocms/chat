<script lang="ts">
  import type {
    CommandOutcome,
    RoomCommand,
  } from "../../../../shared/commands";
  import Chat from "../../chat/Chat.svelte";
  import Composer from "../../composer/Composer.svelte";
  import { createComposerDrafts } from "../../composer/drafts";
  import type { ComposerAgent, ComposerUpload } from "../../composer/types";
  import { dmRoom, NO_ACTIONS, welcomeBridge } from "./chatParts";
  import type { Company } from "./company.svelte";
  import { historyMessages, type Listener } from "./speech";
  import { welcomeText } from "../copy";
  import type { WelcomeLine } from "../model";
  /**
   * Your DM with @chat: the room's own chat (Chat.svelte) in the room's chat column (RoomLayoutFrame's data-room-chat:
   * full width, 24px gutters, at the foot), the welcome's lines as its history. Under it, the app's composer. @chat
   * reads no message (it answers nothing, and its channel is receive-only: src/chatChannel.ts), so what you send goes
   * to your Inbox (`toInbox`), where your agents answer; the line over the composer says so, and the Inbox opens. No
   * line is made up here, and nobody answers in this DM.
   */
  let {
    listener,
    lines,
    company,
    toInbox,
    oninbox,
  }: {
    listener: Listener;
    lines: readonly WelcomeLine[];
    company: Company;
    toInbox: (text: string) => Promise<void>;
    oninbox: () => void;
  } = $props();
  const history = $derived(historyMessages(lines, listener, company));
  const room = $derived(dmRoom(listener.me, listener.lang, history));
  const bridge = $derived(welcomeBridge(listener.me, listener.lang));
  const drafts = createComposerDrafts();
  // `dispose` reads `this`.
  const stop = () => drafts.dispose();
  $effect(() => stop);
  function agentsOf({ me, progress, live }: Listener): ComposerAgent[] {
    const name = live.online ?? progress.pick;
    return name
      ? [{ name, email: me.email, kind: progress.pick ?? "claude" }]
      : [];
  }
  async function send(command: RoomCommand): Promise<CommandOutcome> {
    const failed = { ok: false as const, error: say("sendFailed") };
    if (command.t !== "msg" || !command.text?.trim()) return failed;
    try {
      await toInbox(command.text);
    } catch {
      return failed;
    }
    oninbox();
    return { ok: true };
  }
  const noUpload: ComposerUpload = async () => {
    throw new Error(say("sendFailed"));
  };
  const say = (key: "sendFailed" | "dmFoot") => welcomeText(listener.lang, key);
  const nowhere = () => {};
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
    {room}
    thread="main"
    vb={bridge}
    {drafts}
    request={send}
    upload={noUpload}
    navigate={nowhere}
    agents={agentsOf(listener)}
    voiceMessages={false}
  />
</div>
