<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import CallPanel from "../../call/CallPanel.svelte";
  import type { RoomCall } from "./call.svelte";

  /** The call that I am in, here or in another room: its place, its controls and the way back to its stage. */
  const { call, t }: { call: RoomCall; t: Translate } = $props();
</script>

<CallPanel
  call={call.elsewhere?.session ?? call.session}
  title={call.elsewhere?.title ?? call.title}
  onopen={call.openLive}
  oncamera={call.openLiveCamera}
  {t}
/>
