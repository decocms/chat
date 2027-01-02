<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import type { Translate } from "../../../lib/translate";
  import type { PillsHere } from "../../list-pills/place.svelte";
  import EpicStatusChoices from "../../room-sidebar/EpicStatusChoices.svelte";
  import type { ThreadHeaderProps } from "../../room-sidebar/types";
  import { MAP_LABEL } from "./look";
  import MapFilters from "./MapFilters.svelte";
  /** What this page shows or is, first in its drawer: the status of an open thread, or the filters of the threads list. */
  const props: {
    t: Translate;
    header: ThreadHeaderProps;
    epic?: Epic;
    filters?: PillsHere | null;
    /** A status or a filter was picked. */
    onpicked(): void;
  } = $props();
</script>

{#if props.filters}<MapFilters
    t={props.t}
    filters={props.filters}
    label={props.t("Threads da sala")}
    onpicked={props.onpicked}
  />{:else if props.epic}<div class="@container flex flex-col gap-1">
    <p class={MAP_LABEL}>{props.t("Status")}</p>
    <!-- One under the other, each in as many lines as it needs, when large text leaves no room for two beside. -->
    <div
      role="radiogroup"
      aria-label={props.t("Status")}
      class="grid grid-cols-2 gap-1 *:px-2 *:aria-checked:bg-muted @max-[16rem]:grid-cols-1 @max-[16rem]:[&_span]:whitespace-normal"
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
