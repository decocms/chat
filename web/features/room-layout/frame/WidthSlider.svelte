<script lang="ts">
  import type { RoomLayoutController, RoomLayoutState } from "../types";
  import type { Arrangement } from "./arrange";
  import { widthClass } from "./look";

  /** The edge between the chat and the column: drag it, or use the arrow keys. */
  const {
    now,
    view,
    label,
    bind,
  }: {
    now: Arrangement;
    view: RoomLayoutState;
    label: string;
    bind: RoomLayoutController["bindWidthInput"];
  } = $props();
  const widthInput = (node: HTMLInputElement) => ({ destroy: bind(node) });
</script>

<input
  use:widthInput
  type="range"
  min="260"
  max={view.documentMaximum}
  step="1"
  value={view.documentWidth}
  disabled={!view.active || now.overlay}
  aria-label={label}
  data-room-width
  class={widthClass(now, view.documentVisible)}
/>
