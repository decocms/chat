<script lang="ts">
  import type { Snippet } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  /** "Ver todas (N)" on the phone home, under the first rooms drawn there as cards (Requests `company`; Gimenes,
   *  df22340d msgs 3388, 3404, 3405). */
  let {
    label,
    title,
    sub,
    children,
    ...rest
  }: {
    label: string;
    title: string;
    sub: string;
    /** The dot, on the icon. */
    children: Snippet;
    "data-new"?: number;
  } = $props();
</script>

<button
  {...rest}
  type="button"
  data-company-rooms-button
  aria-label={label}
  class="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-sm text-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
  ><span
    class="relative flex size-10 shrink-0 items-center justify-center rounded-lg bg-background"
    ><Icon icon="grid-01" class="size-5" />{@render children()}</span
  ><span class="flex min-w-0 flex-1 flex-col"
    ><span class="truncate font-medium">{title}</span><span
      class="truncate text-xs leading-4 text-muted-foreground">{sub}</span
    ></span
  ><Icon
    icon="chevron-right"
    class="size-4 shrink-0 text-muted-foreground"
  /></button
>
