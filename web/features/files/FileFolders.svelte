<script lang="ts">
  import type { PanelProps } from "../../app/panels";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { parentOf, type FilesView } from "./model";

  /** The folder you are in, with the way back, and the folders inside it. */
  let {
    view,
    vb,
    onenter,
  }: {
    view: FilesView;
    vb: PanelProps["vb"];
    onenter: (directory: string) => void;
  } = $props();
  const goUp = () => onenter(parentOf(view.dir));
  const enter = (name: string) => () => onenter(view.prefix + name);
  const countText = (count: number) =>
    count === 1 ? vb.t("1 arquivo") : vb.t("{n} arquivos", { n: count });
</script>

{#if view.dir}<div class="flex min-w-0 items-center gap-1.5">
    <Button variant="ghost" size="sm" class="-ml-2" onclick={goUp}
      >← {vb.t("voltar")}</Button
    ><Icon icon="folder" size={16} class="shrink-0 text-muted-foreground" /><b
      class="truncate font-medium">{view.dir}/</b
    >
  </div>{/if}
{#if view.folders.length}<div class="flex flex-wrap gap-1.5">
    {#each view.folders as [name, count] (name)}<button
        type="button"
        data-fdir={view.prefix + name}
        class="inline-flex h-9 min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 font-sans text-sm transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        onclick={enter(name)}
        ><Icon
          icon="folder"
          size={16}
          class="shrink-0 text-muted-foreground"
        /><span class="truncate font-medium">{name}</span><span
          class="shrink-0 text-xs text-muted-foreground"
          title={countText(count)}>{count}</span
        ></button
      >{/each}
  </div>{/if}
