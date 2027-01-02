<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import ListPills from "../../list-pills/ListPills.svelte";
  import type { PillsHere } from "../../list-pills/place.svelte";
  import { MAP_LABEL } from "./look";
  /** "Mostrar": the filters of the list on screen. Picking one closes the drawer, to show the list. */
  const props: {
    t: Translate;
    filters: PillsHere;
    /** The row's name for a screen reader. */
    label: string;
    onpicked(): void;
  } = $props();
  const pick = (id: string) => {
    props.filters.pick(id);
    props.onpicked();
  };
</script>

<div class="flex flex-col gap-1">
  <p class={MAP_LABEL}>{props.t("Mostrar")}</p>
  <ListPills
    pills={props.filters.pills}
    active={props.filters.active}
    onpick={pick}
    label={props.label}
    class="-mx-3 px-3"
  />
</div>
