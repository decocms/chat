<script lang="ts">
  import { epicActivity } from "../../chat/roomSearch";
  import RoomSearch from "../../chat/RoomSearch.svelte";
  import { threadTitle } from "../../room-sidebar/model";
  import type { Scene } from "./scene.svelte";
  import type { SceneView } from "./types";

  /** The search of the room's messages; on a phone, of its threads too. */
  const { scene, view }: { scene: Scene; view: SceneView } = $props();
  const room = $derived(view.sidebar.room);
  const vb = () => {
    const { name, ago, avatarVersion } = view.sidebar.vb;
    return { t: scene.services.t, name, ago, avatarVersion };
  };
  const title = (thread: string) => threadTitle(room, thread) ?? null;
</script>

<RoomSearch
  roomId={room.id}
  messages={room.messages}
  me={room.me}
  phone={scene.phone}
  threads={scene.phone ? epicActivity(room) : undefined}
  onopen={view.sidebar.onopen}
  epicTitle={title}
  vb={vb()}
  agentsById={view.chat?.vb.agentsById}
  search={scene.search}
  onjump={scene.jump}
/>
