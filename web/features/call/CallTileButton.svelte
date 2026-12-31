<script lang="ts">
  import type { CallPeer } from "../../../shared/room";
  import Avatar from "../../lib/components/Avatar.svelte";
  import CallTileMarks from "./CallTileMarks.svelte";
  import { mirrored } from "./CameraDialog.svelte";
  import { faceSize, FITTED_ONE } from "./layout";
  import type { Stage, TileSize } from "./stage.svelte";
  import { stream } from "./stream";
  import { putOnStageText, seeScreenText } from "./words";

  /** A person in the call: the camera, or the face on the person's color. The green ring: speaking now. A click puts
   *  that person on the stage (and takes them off); with a screen on the stage, it picks whose screen. */
  let {
    stage,
    peer,
    size,
    menu = {},
  }: {
    stage: Stage;
    peer: CallPeer;
    size: TileSize;
    /** What the tile needs to open its menu. */
    menu?: Record<string, unknown>;
  } = $props();
  const t = $derived(stage.props.t);
  const name = $derived(stage.name(peer.email));
  const cam = $derived(stage.cameraOf(peer.email));
  const face = () => faceSize(size, !!stage.props.fill, stage.grid.rows);
  const press = () => stage.press(peer);
</script>

<button
  {...menu}
  type="button"
  data-call-tile
  data-speaking={stage.isSpeaking(peer.email) || undefined}
  aria-pressed={stage.isOnStage(peer.email)}
  aria-label={stage.shown && stage.sharesScreen(peer)
    ? seeScreenText(name, t)
    : putOnStageText(name, t)}
  class={[
    "relative flex min-h-0 min-w-0 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-0 p-0 text-call-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    stage.colorOf(peer.email),
    // Every tile is 16:9 (in a box that is a size container: the grid, the stage of one person).
    "aspect-video",
    size === "grid" && stage.grid.width,
    size === "big" && FITTED_ONE,
    size === "small" && "h-20 md:h-24",
  ]}
  onclick={press}
  >{#if cam}<!-- Muted: a camera's picture has no sound, the voices play apart. -->
    <video
      use:stream={cam}
      autoplay
      playsinline
      muted
      data-call-cam
      class={[
        "size-full bg-call-chip",
        size === "big" ? "object-contain" : "object-cover",
        stage.isMe(peer.email) && $mirrored && "-scale-x-100",
      ]}
    ></video>{:else}<Avatar
      subject={{
        kind: "person",
        email: peer.email,
        version: stage.props.avatar(peer.email),
      }}
      size={face()}
    />{/if}<span
    aria-hidden="true"
    class={[
      "pointer-events-none absolute inset-0 rounded-xl ring-inset",
      stage.isSpeaking(peer.email) ? "ring-3 ring-success" : "ring-0",
    ]}
  ></span><span
    class={[
      "absolute flex max-w-[calc(100%-1rem)] items-center gap-1 rounded-md bg-call-chip text-call-foreground",
      size === "small"
        ? "bottom-1 left-1 px-1.5 py-0.5 text-2xs"
        : "bottom-2 left-2 px-2 py-1 text-xs",
    ]}
    ><span class="truncate">{name}</span><CallTileMarks {stage} {peer} /></span
  ></button
>
