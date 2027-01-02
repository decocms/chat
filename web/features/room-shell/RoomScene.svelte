<script lang="ts">
  import { untrack } from "svelte";
  import { provideBackCloses } from "../phone-bar/backCloses.svelte";
  import { providePhoneBar } from "../phone-bar/here";
  import { provideAgentRoom } from "../profile/agentLive";
  import { provideRichFileIndex } from "../rich-text/fileContext";
  import { agentRoomOf } from "./scene/agentRoom";
  import { openRoom } from "./scene/openRoom";
  import RoomPage from "./scene/RoomPage.svelte";
  import type { RoomSceneProps, SceneRead } from "./scene/types";

  /** A room, open while this is on screen: its data, its layout and its call start here and end here. RoomPage draws it. */
  const props: RoomSceneProps = $props();
  const { state: application, phoneBar } = untrack(
    () => props.presentation.services,
  );
  const read: SceneRead = {
    get app() {
      return $application;
    },
    get phoneBar() {
      return $phoneBar;
    },
    get view() {
      return $view;
    },
    get layout() {
      return $geometry;
    },
    get layer() {
      return $layer;
    },
  };
  const room = untrack(() => openRoom(props, read));
  const view = room.owner.state,
    { state: geometry, layer } = room.layout;
  provideRichFileIndex(room.owner.richFiles);
  provideBackCloses(room.layout);
  providePhoneBar(() => read.phoneBar && read.layout.mobile);
  provideAgentRoom(agentRoomOf(room, read));
  $effect(() => room.close);
</script>

<RoomPage {props} {room} {read} />
