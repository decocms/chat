<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import EpicStatusChoices from "../../room-sidebar/EpicStatusChoices.svelte";
  import PhoneMenuSection from "./PhoneMenuSection.svelte";
  import type { RoomHeaderProps, Translate } from "./types";

  const {
    epic,
    header,
    list,
    t,
  }: Pick<RoomHeaderProps, "header" | "list"> & {
    epic: Epic;
    t: Translate;
  } = $props();
  const done = $derived(list && (() => list.ondone(epic.id)));
</script>

<PhoneMenuSection id="status" label={t("Status")}
  ><EpicStatusChoices
    {epic}
    owner={header.owner}
    t={header.vb.t}
    ondone={done}
    via="header"
  /></PhoneMenuSection
>
