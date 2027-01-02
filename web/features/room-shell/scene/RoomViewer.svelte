<script lang="ts">
  import { untrack } from "svelte";
  import Snapshot from "../../../lib/components/Snapshot.svelte";
  import type { OpenedRoom } from "./openRoom";
  import type { SceneView } from "./types";
  import { ViewerWait } from "./viewer.svelte";
  import ViewerLoading from "./ViewerLoading.svelte";

  /** The viewer of the room's files. Its code loads with the first file. */
  const { room, view }: { room: OpenedRoom; view: SceneView | null } = $props();
  const { file, code } = untrack(() => ({
    file: room.owner.viewer.state,
    code: room.views.viewer.state,
  }));
  const shown = $derived(file.current);
  const loaded = $derived(code.current);
  const read = {
    get file() {
      return shown;
    },
    get module() {
      return loaded;
    },
  };
  const wait = untrack(() => new ViewerWait(room, read));
</script>

<svelte:document onpointerdowncapture={wait.preload} />
{#if view}{#if loaded.component}<loaded.component
      {...view.viewer}
    />{:else if shown.open && shown.target && wait.shows}{#key shown.target}<Snapshot
        value={shown.target}
        >{#snippet children(target)}<ViewerLoading
            {room}
            {target}
            phase={loaded.phase}
            name={shown.name}
          />{/snippet}</Snapshot
      >{/key}{/if}{/if}
