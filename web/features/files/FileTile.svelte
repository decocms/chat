<script lang="ts">
  import { previewImage } from "../../../shared/composition";
  import { kb, type PanelProps, type RoomFile } from "../../app/panels";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { extensionOf, isPinned, type FilesView } from "./model";
  import type { FilesState } from "./session";
  import type { FilesRoom } from "./types";

  /** One file: a big preview first, its name and one line of who and when; the pin shows on hover. */
  let {
    file,
    room,
    view,
    pending,
    vb,
    onopen,
    onpin,
  }: {
    file: RoomFile;
    room: FilesRoom;
    view: FilesView;
    /** The pin change on its way, of any file. */
    pending: FilesState["pending"];
    vb: PanelProps["vb"];
    onopen: (file: RoomFile) => void;
    onpin: (file: RoomFile) => void;
  } = $props();
  type Press = MouseEvent & { currentTarget: HTMLElement };
  const pinned = $derived(isPinned(room, file));
  /** "3 versões" in a folder, else the size. */
  const sizeText = () => {
    const n = view.versions.get(file.name) ?? 0;
    return n > 1 ? vb.t("{n} versões", { n }) : kb(file.size);
  };
  const open = (event: Press) => {
    if (event.currentTarget.isConnected) onopen(file);
  };
  const togglePin = (event: Press) => {
    if (event.currentTarget.isConnected) onpin(file);
  };
</script>

<article
  data-file-id={file.id}
  class="group/file relative min-w-0 overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/25"
>
  <button
    type="button"
    class="block w-full min-w-0 cursor-pointer border-0 bg-transparent p-0 text-left font-sans text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    title={file.name}
    onclick={open}
  >
    <span
      class="flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-border bg-muted"
      >{#if previewImage(file.type)}<img
          class="size-full object-contain p-2"
          src={`/api/books/${encodeURIComponent(room.id)}/files/${encodeURIComponent(file.id)}`}
          alt={file.name}
          width="152"
          height="114"
          loading="lazy"
        />{:else}<span
          class="flex flex-col items-center gap-1.5 text-muted-foreground"
          ><Icon icon="file-02" size={24} />{#if extensionOf(file)}<span
              class="text-[0.6875rem] font-semibold tracking-wide uppercase"
              >{extensionOf(file)}</span
            >{/if}</span
        >{/if}</span
    >
    <span class="flex flex-col gap-0.5 px-2.5 py-2"
      ><span class="truncate text-sm leading-5 font-medium"
        >{file.name.slice(view.prefix.length)}</span
      ><span class="truncate text-[0.6875rem] leading-4 text-muted-foreground"
        >{vb.name(file.author)} · {vb.ago(file.ts)} · {sizeText()}</span
      ></span
    >
  </button>
  <IconButton
    label={vb.t(pinned ? "Desafixar" : "Fixar na lateral")}
    aria-pressed={pinned}
    size="icon-xs"
    disabled={!!pending}
    aria-busy={pending?.id === file.id || undefined}
    class={[
      "absolute top-1.5 right-1.5 bg-background/90 shadow-sm backdrop-blur-sm transition-opacity aria-pressed:text-foreground focus-visible:opacity-100 group-hover/file:opacity-100 [@media(hover:none)]:opacity-100",
      pinned ? "opacity-100" : "opacity-0",
    ].join(" ")}
    onclick={togglePin}
    >{#if pending?.id === file.id}<Spinner size="xs" />{:else}<Icon
        icon="pin-02"
        size={14}
      />{/if}</IconButton
  >
</article>
