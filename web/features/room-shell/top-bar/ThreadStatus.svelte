<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import EpicActions from "../../room-sidebar/EpicActions.svelte";
  import { HEADER_STATUS_WIDTH } from "../shape";
  import type { RoomHeaderProps } from "./types";

  /** A computer: the open thread's status. */
  const {
    epic,
    header,
    list,
  }: Pick<RoomHeaderProps, "header" | "list"> & { epic: Epic } = $props();
  const done = $derived(list && (() => list.ondone(epic.id)));
</script>

<!-- The thread's status (A fazer … Feito) is the first of the buttons on the right, in the room and beside the Home's
     list (Gimenes msg 3102). A narrow bar keeps only its icon. Phones have no pill (#4065): ⋮ → Status (msg 3651). -->
<div
  data-header-status
  data-bar-slot
  class={[
    "hidden shrink-0 items-center justify-end @max-xl/room-topbar:[--epic-status-detail:none] @max-xl/room-topbar:[--epic-status-padding:0px] md:flex",
    HEADER_STATUS_WIDTH,
  ]}
>
  <EpicActions {epic} owner={header.owner} t={header.vb.t} ondone={done} />
</div>
