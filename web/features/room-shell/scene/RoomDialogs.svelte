<script lang="ts">
  import InviteDialog from "../../people/InviteDialog.svelte";
  import { livePin, pinnedBy } from "../../pins/model";
  import LiveFrame from "../../pins/LiveFrame.svelte";
  import SmartAgents from "../../smart-inbox/SmartAgents.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The room's dialogs: the invite, and the smart Inbox's "Seus agents" (one dialog for the agents' box, the phone bar
   *  and the usage card). */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const dialogs = $derived(scene.dialogs);
  const room = $derived(view.sidebar.room);
  const live = $derived(livePin(room, dialogs.live));
  const vb = () => {
    const { t, name, avatarVersion, notice } = view.sidebar.vb;
    return { t, name, avatarVersion, notice };
  };
</script>

{#key room.id}<InviteDialog
    bind:open={dialogs.inviting}
    {room}
    friends={view.sidebar.friends ?? []}
    vb={vb()}
    returnFocus={dialogs.inviteFrom}
  />{/key}
{#if scene.kind.smart && view.trigger}<SmartAgents
    bind:open={dialogs.agents}
    bind:tab={dialogs.agentsTab}
    owner={view.trigger.owner}
    origin={view.trigger.origin ?? ""}
    lang={scene.kind.lang}
    phone={scene.phone}
  />{/if}
{#if live}<LiveFrame
    href={live.href}
    host={live.host}
    by={pinnedBy(room, live.author)}
    onclose={dialogs.closeLive}
    t={view.sidebar.vb.t}
  />{/if}
