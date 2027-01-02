<script lang="ts">
  import { untrack } from "svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import type { RichActions } from "../rich-text/types";
  import { paneFocus } from "../room-layout/focus";
  import FileViewer from "./FileViewer.svelte";
  import type { SideFileSession } from "./side";
  import SideFileBar from "./SideFileBar.svelte";
  let {
    owner,
    lang,
    actions,
    current,
    close,
  }: {
    owner: SideFileSession;
    lang: "pt" | "en";
    actions: RichActions;
    current(): boolean;
    fullscreen(id: string): void;
    close(): void;
  } = $props();
  const view = untrack(() => owner.state);
  const collapse = () => paneFocus.set(false);
  // Expand ends with the file: Esc, closing it, or leaving the pane.
  $effect(() => collapse);
  const escape = (event: KeyboardEvent) => {
    if (
      event.key === "Escape" &&
      paneFocus.current &&
      !event.defaultPrevented
    ) {
      // Handled: the same Esc must not also close what is under it (the Home's list closes its room on Esc).
      event.preventDefault();
      collapse();
    }
  };
  const select = (id: string) => {
    const target = current() ? owner.target() : null;
    if (target) owner.select(target, id);
  };
  const closeFile = () => {
    if (current()) close();
  };
</script>

<svelte:window onkeydown={escape} />

{#if view.current}
  <section
    data-side-file
    data-file-id={view.current.id}
    class="flex h-full min-h-0 flex-col"
  >
    {#key view.current}<Snapshot value={view.current}
        >{#snippet children(target)}<SideFileBar
            {owner}
            {target}
            {lang}
            {current}
            onselect={select}
            {close}
          />{/snippet}</Snapshot
      >{/key}
    <div class="flex min-h-0 flex-1 flex-col overflow-auto p-4">
      <FileViewer
        controller={owner.viewer}
        {lang}
        {actions}
        inline
        onselect={select}
        onclose={closeFile}
      />
    </div>
  </section>
{/if}
