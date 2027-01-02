<script lang="ts">
  import MessageApp from "../MessageApp.svelte";
  import { messageAppKey, type messageAppParts } from "../messageApps";
  import { mentionAuthor } from "../model";
  import { textMode } from "./look";
  import Rich from "./Rich.svelte";
  import type { MessageScene } from "./types";
  type Parts = NonNullable<ReturnType<typeof messageAppParts>>;
  type Marker = Extract<Parts[number], { marker: unknown }>["marker"];
  /** A text with apps on lines of their own: each app is drawn in its place. */
  let {
    parts,
    liveApps,
    message,
    room,
    actions,
    vb,
  }: MessageScene & { parts: Parts; liveApps?: ReadonlySet<string> } = $props();
  const live = (marker: Marker) =>
    !!liveApps?.has(messageAppKey(message.id, marker.occurrence));
  const openOf =
    ({ connection, tool, args }: Marker) =>
    () =>
      actions.openApp?.({ connection, tool, ...(args && { args }) });
</script>

{#each parts as part, index (index)}{#if "marker" in part}<MessageApp
      apps={actions.apps!}
      marker={part.marker}
      live={live(part.marker)}
      open={openOf(part.marker)}
    />{:else}<Rich
      text={part.text}
      mode={textMode(message)}
      author={mentionAuthor(message, vb)}
      {room}
      {actions}
      {vb}
    />{/if}{/each}
