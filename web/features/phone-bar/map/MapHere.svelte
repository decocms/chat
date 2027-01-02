<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import type { Translate } from "../../../lib/translate";
  import ListPills from "../../list-pills/ListPills.svelte";
  import type { PillsHere } from "../../list-pills/place.svelte";
  import EpicStatusChoices from "../../room-sidebar/EpicStatusChoices.svelte";
  import type { ThreadHeaderProps } from "../../room-sidebar/types";
  import { MAP_LABEL } from "./look";
  /** What this page shows or is, first in its drawer: the status of an open thread, or the filters of the threads list. */
  const props: {
    t: Translate;
    header: ThreadHeaderProps;
    epic?: Epic;
    filters?: PillsHere | null;
    /** A status was picked. */
    onpicked(): void;
  } = $props();
</script>

{#if props.filters}{@const { filters } = props}
  <div class="flex flex-col gap-1">
    <p class={MAP_LABEL}>{props.t("Mostrar")}</p>
    <ListPills
      pills={filters.pills}
      active={filters.active}
      onpick={filters.pick}
      label={props.t("Threads da sala")}
      class="-mx-3 px-3"
    />
  </div>{:else if props.epic}<div class="flex flex-col gap-1">
    <p class={MAP_LABEL}>{props.t("Status")}</p>
    <div
      role="radiogroup"
      aria-label={props.t("Status")}
      class="grid grid-cols-2 gap-1 *:px-2 *:aria-checked:bg-muted"
    >
      <EpicStatusChoices
        epic={props.epic}
        owner={props.header.owner}
        t={props.header.vb.t}
        via="header"
        look="sheet"
        onpicked={props.onpicked}
      />
    </div>
  </div>{/if}
