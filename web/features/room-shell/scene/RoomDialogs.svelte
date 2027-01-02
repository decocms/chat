<script lang="ts">
  import DebateDialog from "../../debate/DebateDialog.svelte";
  import { debateForm } from "../../debate/form";
  import InviteDialog from "../../people/InviteDialog.svelte";
  import SmartAgents from "../../smart-inbox/SmartAgents.svelte";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The room's dialogs: the invite, and the smart Inbox's "Seus agents" (one dialog for the agents' box, the phone bar
   *  and the usage card). */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const dialogs = $derived(scene.dialogs);
  const room = $derived(view.sidebar.room);
  // "Liberar conversa": the thread whose form is open (the thread menus set it), while the room has it.
  const debating = $derived(
    room.epics.some((e) => e.id === debateForm.current)
      ? debateForm.current
      : "",
  );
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
{#if debating}<DebateDialog
    bind:open={() => !!debating, (on) => on || debateForm.set("")}
    {room}
    thread={debating}
    agents={view.chat?.vb.agentsById ?? {}}
    t={view.sidebar.vb.t}
    send={view.header.owner.command}
  />{/if}
{#if scene.kind.smart && view.trigger}<SmartAgents
    bind:open={dialogs.agents}
    bind:tab={dialogs.agentsTab}
    owner={view.trigger.owner}
    origin={view.trigger.origin ?? ""}
    lang={scene.kind.lang}
    phone={scene.phone}
  />{/if}
