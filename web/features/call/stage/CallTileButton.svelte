<script lang="ts" module>
  import type { AvatarSize } from "../../../lib/studio/avatar";
  import type { Translate } from "../../../lib/translate";
  import type { Tile, TileSize } from "./people.svelte";

  export type TileProps = {
    person: Tile;
    size: TileSize;
    /** The width of a tile of the grid (layout.ts). */
    width: string;
    face: AvatarSize;
    /** The version of the person's picture. */
    version: number | null | undefined;
    /** What the tile needs to open its menu. */
    menu?: Record<string, unknown>;
    t: Translate;
    onpress: () => void;
  };
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { mirrored } from "../camera/mirror";
  import { FITTED_ONE } from "../layout";
  import { putOnStageText, seeScreenText } from "../words";
  import CallTileMarks from "./CallTileMarks.svelte";
  import { stream } from "./stream";

  /** A person in the call: the camera, or the face on the person's color. The green ring: speaking now. A click puts
   *  that person on the stage (and takes them off); with a screen on the stage, it picks whose screen. */
  const props: TileProps = $props();
  const size = $derived(props.size);
  const person = $derived(props.person);
  // Only another stream goes to the video again, not each change in the call.
  const camera = $derived(person.camera);
</script>

<button
  {...props.menu}
  type="button"
  data-call-tile
  data-speaking={person.speaking || undefined}
  aria-pressed={person.onStage}
  aria-label={person.picksScreen
    ? seeScreenText(person.name, props.t)
    : putOnStageText(person.name, props.t)}
  class={[
    "relative flex min-h-0 min-w-0 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-0 p-0 text-call-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    person.color,
    // Every tile is 16:9 (in a box that is a size container: the grid, the stage of one person).
    "aspect-video",
    size === "grid" && props.width,
    size === "big" && FITTED_ONE,
    size === "small" && "h-20 md:h-24",
  ]}
  onclick={props.onpress}
  >{#if camera}<!-- Muted: a camera's picture has no sound, the voices play apart. -->
    <video
      use:stream={camera}
      autoplay
      playsinline
      muted
      data-call-cam
      class={[
        "size-full bg-call-chip",
        size === "big" ? "object-contain" : "object-cover",
        person.mine && mirrored.current && "-scale-x-100",
      ]}
    ></video>{:else}<Avatar
      subject={{
        kind: "person",
        email: person.email,
        version: props.version,
      }}
      size={props.face}
    />{/if}<span
    aria-hidden="true"
    class={[
      "pointer-events-none absolute inset-0 rounded-xl ring-inset",
      person.speaking ? "ring-3 ring-success" : "ring-0",
    ]}
  ></span><span
    class={[
      "absolute flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-md bg-call-chip text-call-foreground",
      size === "small"
        ? "bottom-1 left-1 px-1.5 py-0.5 text-2xs"
        : "bottom-2 left-2 px-2 py-1 text-xs",
    ]}
    ><span class="truncate">{person.name}</span><CallTileMarks
      muted={person.muted}
      silenced={person.silenced}
      sharing={person.sharing}
      t={props.t}
    /></span
  ></button
>
