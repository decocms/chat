// The inbox row's anatomy (room-sidebar/InboxRow.svelte, Gimenes #8691): the same box (px-3 py-2.5, gap-2.5), the
// icon in the thread avatar's column and size (size-8, a phone's size-10), a title line and a detail line, so the
// pins and the threads under them read as one list.
export const rowClass =
  "group/pin relative z-[1] flex h-auto min-w-0 flex-1 items-center gap-2.5 rounded-none border-0 bg-transparent px-3 py-2.5 font-sans text-sm text-inherit no-underline outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring max-md:py-3";
export const kindClass =
  "inline-grid size-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted max-md:size-10";
export const markerClass =
  "size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/pin:opacity-100 group-focus-visible/pin:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none";
