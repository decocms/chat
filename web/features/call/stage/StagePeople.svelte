<script lang="ts">
  import type { CallPeer } from "../../../../shared/room";
  import type { CallStageProps } from "../CallStage.svelte";
  import { faceSize } from "../layout";
  import { screenText } from "../words";
  import CallTile from "./CallTile.svelte";
  import type { FullScreen } from "./fullScreen.svelte";
  import type { StagePeople, TileSize } from "./people.svelte";
  import StageGrid from "./StageGrid.svelte";
  import StagePerson from "./StagePerson.svelte";
  import StageStrip from "./StageStrip.svelte";
  import { stream } from "./stream";

  /** The stage's middle: a shared screen, one person, or everyone in a grid. */
  const props: Pick<CallStageProps, "call" | "avatar" | "fill" | "t"> & {
    people: StagePeople;
    full: FullScreen;
    /** I am in the call, not on my way in. */
    live: boolean;
  } = $props();
  const people = $derived(props.people);
  const face = (size: TileSize) =>
    faceSize(size, !!props.fill, people.grid.rows);
  const press = (peer: CallPeer) => () => people.press(peer);
</script>

{#snippet tile(peer: CallPeer, size: TileSize)}<CallTile
    person={people.tile(peer)}
    {size}
    width={people.grid.width}
    face={face(size)}
    version={props.avatar(peer.email)}
    live={props.live}
    call={props.call}
    t={props.t}
    onpress={press(peer)}
  />{/snippet}
<div
  class={[
    "relative flex min-h-0 flex-col gap-2 px-3",
    // Phones: the stage sits in the room's attention slot (30% of its height, RoomLayoutFrame), so the
    // people get what the top bar and the controls leave of it.
    props.fill ? "flex-1" : "h-[calc(30cqh-7rem)] min-h-24",
  ]}
>
  {#if people.shown}<!-- A shared screen takes the stage; the people go in a row under it. -->
    <div
      class="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl bg-call-chip"
    >
      <!-- Muted: the screen has no sound of its own, the voices play apart. -->
      <video
        {@attach props.full.screen}
        use:stream={people.shown}
        autoplay
        playsinline
        muted
        aria-label={people.sharer === null
          ? props.t("Sua tela, como os outros veem")
          : screenText(people.sharer, props.t)}
        class="size-full object-contain"
        ondblclick={props.full.toggle}
      ></video>
    </div>
    <StageStrip
      people={people.list}
      {tile}
      data-call-people=""
    />{:else if people.pinned}<StagePerson
      peer={people.pinned}
      people={people.list}
      {tile}
    />{:else}<StageGrid {people} {tile} />{/if}
</div>
