<script lang="ts">
  import { untrack } from "svelte";
  import type { RoomFile } from "../../app/panels";
  import FileFolders from "./FileFolders.svelte";
  import FileKinds from "./FileKinds.svelte";
  import FileTile from "./FileTile.svelte";
  import type { FilesView } from "./model";
  import type { FilesState } from "./session";
  import type { FilesProps } from "./types";

  /** The room's files: the kinds, then the folders, then a dense grid of tiles. */
  let {
    room,
    view,
    pending,
    vb,
    session,
    request,
    onopenfile,
    onfolderchange,
  }: Pick<
    FilesProps,
    "room" | "vb" | "session" | "request" | "onopenfile" | "onfolderchange"
  > & { view: FilesView; pending: FilesState["pending"] } = $props();
  let mounted = false;
  const start = () => {
    mounted = true;
    return () => {
      mounted = false;
    };
  };
  $effect(() => untrack(start));
  const showKind = (kind: string) => {
    if (mounted) session.select(kind, view.dir);
  };
  const enter = (directory: string) => {
    if (!mounted) return;
    session.select(view.kind, directory);
    onfolderchange();
  };
  const open = (file: RoomFile) => {
    if (mounted) session.open(file, onopenfile);
  };
  const pin = (file: RoomFile) => {
    if (mounted) void session.toggle(file, request);
  };
</script>

<!-- Kinds as small pills (the one you're on filled), then folders as compact chips, then a dense grid of
         tiles where the file comes first: a big preview, its name and one line of who/when; pin on hover. -->
{#if view.counts.all > 1}<FileKinds {view} {vb} onshow={showKind} />{/if}
<FileFolders {view} {vb} onenter={enter} />
{#if view.list.length}<div
    class="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2"
  >
    {#each view.list as file (file.id)}
      <FileTile
        {file}
        {room}
        {view}
        pending={$fileState.pending}
        {vb}
        onopen={open}
        onpin={pin}
      />
    {/each}
  </div>{/if}
{#if !view.list.length && !view.folders.length}<p>
    {vb.t("Nada aqui.")}
  </p>{/if}
