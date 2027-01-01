<script lang="ts">
  import { createApplicationCopy } from "../application/copy";
  import RichNodes from "../rich-text/RichNodes.svelte";
  import type { RichActions, RichContext } from "../rich-text/types";
  import { createDiagram } from "./preview/diagram.svelte";
  let {
    source,
    context,
    actions,
    lang,
  }: {
    source: string;
    context: RichContext;
    actions: RichActions;
    lang: string;
  } = $props();
  const uid = $props.id();
  const diagram = createDiagram(() => ({ source, context }), uid);
  const failed = () =>
    createApplicationCopy(lang === "en" ? "en" : "pt")(
      "Não deu para mostrar o diagrama.",
    );
</script>

<figure
  bind:this={diagram.host}
  aria-label={lang === "en" ? "Diagram" : "Diagrama"}
  class="my-3 overflow-x-auto rounded-control border border-border bg-card p-4 text-foreground [&_svg]:max-w-full [&_svg]:h-auto [&_path]:stroke-current [&_path]:fill-none [&_line]:stroke-current [&_rect]:stroke-current [&_rect]:fill-muted [&_polygon]:stroke-current [&_polygon]:fill-muted [&_text]:fill-current [&_text]:font-sans [&_text]:text-sm"
>
  {#if diagram.phase === "loading"}<p
      role="status"
      class="m-0 text-muted-foreground"
    >
      {lang === "en" ? "Loading diagram…" : "Carregando diagrama…"}
    </p>{:else if diagram.phase === "error"}<p
      role="status"
      class="m-0 text-muted-foreground"
    >
      {failed()}
    </p>
    <pre
      class="overflow-auto whitespace-pre-wrap font-mono text-xs">{source}</pre>{:else}<RichNodes
      nodes={diagram.nodes}
      {actions}
    />{/if}
</figure>
