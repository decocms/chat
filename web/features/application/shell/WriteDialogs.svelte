<script lang="ts">
  import type { MeResult } from "../../../../shared/schemas";
  import NewThreadLauncher from "../../app-navigation/NewThreadLauncher.svelte";
  import { macKeys, newThreadShortcut } from "../../app-navigation/shortcut";
  import { createBroadcastApi } from "../../broadcasts/api";
  import BroadcastComposer from "../../broadcasts/BroadcastComposer.svelte";
  import { broadcastComposerOpen } from "../../broadcasts/composer";
  import { applicationLocale } from "../copy";
  import type { Shell } from "./shell.svelte";
  const props: { shell: Shell; me: MeResult } = $props();
  const shell = $derived(props.shell);
  const actions = $derived(shell.services.actions);
  const broadcasts = createBroadcastApi();
  // A broadcast was sent: its thread in your smart Inbox opens ("Comunicado: …", sent to N people). Its delivery goes on
  // in the background; nothing opens when the read fails.
  async function openSent(id: string) {
    try {
      const { broadcast } = await broadcasts.get(
        id,
        AbortSignal.timeout(15_000),
      );
      if (!broadcast.tracker) return;
      const { book_id: roomId, thread } = broadcast.tracker;
      shell.go({ roomId, thread });
    } catch {
      /* It is in the Inbox too. */
    }
  }
</script>

<!-- "Nova thread" (the Inbox's + menu, a room's +, ⌥⌘N): one dialog over any page, a drawer on a phone. -->
<NewThreadLauncher
  me={props.me}
  t={shell.services.t}
  locale={applicationLocale(shell.lang)}
  phone={shell.phone}
  mac={macKeys}
  shortcut={newThreadShortcut}
  onScreen={shell.place.roomId}
  run={actions.newThreadRoom.run}
  readRoom={actions.newThreadRoom.read}
  readAgents={actions.newThreadRoom.agents}
  upload={actions.newThreadRoom.upload}
  openThread={actions.openInboxThread}
/>
<!-- "Novo comunicado" (the + of a new DM): one dialog over any page, its draft kept until it is sent. -->
<BroadcastComposer
  bind:open={() => broadcastComposerOpen.current, broadcastComposerOpen.set}
  me={props.me}
  lang={shell.lang}
  t={shell.services.t}
  api={broadcasts}
  onsent={openSent}
/>
