<script lang="ts">
  import type { PanelProps } from "../../app/panels";
  import { kindsOf, type FilesView } from "./model";

  /** The kinds of file as small pills, the one you are on filled. */
  let {
    view,
    vb,
    onshow,
  }: {
    view: FilesView;
    vb: PanelProps["vb"];
    onshow: (kind: string) => void;
  } = $props();
  const show = (kind: string) => () => onshow(kind);
</script>

<div
  class="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]"
  aria-label={vb.t("Arquivos")}
>
  {#each kindsOf(view) as [kind, label] (kind)}
    <button
      type="button"
      data-fkind={kind}
      aria-pressed={view.kind === kind}
      class={[
        "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 font-sans text-xs font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
        view.kind === kind
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-background text-foreground hover:bg-accent",
      ]}
      onclick={show(kind)}
      >{vb.t(label)}<span
        class={view.kind === kind ? "opacity-70" : "text-muted-foreground"}
        >{view.counts[kind]}</span
      ></button
    >
  {/each}
</div>
