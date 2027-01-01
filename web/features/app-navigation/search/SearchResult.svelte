<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import type { HomeLanguage } from "../../home/copy";
  import { targetHref } from "../../home/model";
  import type { AppNavigationSession } from "../controller";
  import { RESULT_CLASS } from "./look";
  import SearchResultActions from "./SearchResultActions.svelte";
  import type { SearchSession } from "../search";
  import type { SearchRow } from "../searchRows";
  import SearchResultFace from "./SearchResultFace.svelte";
  /** One result of Cmd+K: a click or Enter opens it. A room has its star at the end and, in "Outras salas (N)", "Ligar
   *  agent". */
  const props: {
    row: SearchRow;
    index: number;
    selected: boolean;
    query: string;
    /** "Outras salas (N)": only the rooms that the rail leaves out. */
    others: boolean;
    search: SearchSession;
    controller?: AppNavigationSession;
    lang: HomeLanguage;
    live: () => boolean;
    /** After the star or "Ligar agent": the field gets the focus back. */
    onacted: () => void;
  } = $props();
  // A DM has no star and no switch.
  const room = $derived(
    props.controller && !props.row.room?.dm ? props.row.room : undefined,
  );
  const point = () => {
    if (!props.selected) props.search.select(props.index);
  };
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (!props.live() || !event.currentTarget.isConnected) {
      event.preventDefault();
      return;
    }
    if (
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    props.search.activateTarget(props.row.target);
  };
</script>

<div
  class="group/result relative"
  role="row"
  data-search-row={props.row.room?.id}
>
  <div
    role="gridcell"
    id={`result-${props.index}`}
    aria-selected={props.selected}
  >
    <a
      href={targetHref(props.row.target)}
      data-selected={props.selected ? "" : undefined}
      tabindex="-1"
      class={RESULT_CLASS}
      onpointermove={point}
      onclick={open}
    >
      <SearchResultFace row={props.row} query={props.query} lang={props.lang} />
      <span
        aria-hidden="true"
        class="hidden text-muted-foreground in-data-selected:inline-flex"
        >↵</span
      >{#if room}<!-- Room for the star (and "Ligar agent"), which sit over the row's end. -->
        <span
          aria-hidden="true"
          class={cn("shrink-0", props.others ? "w-36" : "w-6 max-md:hidden")}
        ></span>{/if}
    </a>
  </div>
  {#if room && props.controller}<SearchResultActions
      controller={props.controller}
      {room}
      others={props.others}
      lang={props.lang}
      onacted={props.onacted}
    />{/if}
</div>
