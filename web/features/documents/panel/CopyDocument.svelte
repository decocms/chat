<script lang="ts" module>
  const LOOK = {
    idle: { icon: "copy-01", says: "Copiar doc" },
    done: { icon: "check", says: "Copiado" },
    failed: { icon: "alert-circle", says: "Não deu para copiar" },
  } as const;
  // Copy shows while the pointer is on the doc (always on a touch screen); not in ⋯.
  const ON_HOVER =
    "text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/document:opacity-100 pointer-coarse:opacity-100";
</script>

<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import { whenConnected } from "./connected";
  import type { DocumentCopy } from "./copyDocument.svelte";
  /** Copy doc, next to the pencil (Pamela, deco.chat thread 831557c7): the whole doc as Markdown. The button says it was
   *  copied, its icon a check and its tooltip "Copiado", for a moment. */
  let { copy, t }: { copy: DocumentCopy; t: (key: string) => string } =
    $props();
  const look = () => LOOK[copy.outcome];
  const press = whenConnected(() => void copy.run());
</script>

<IconButton
  label={t(look().says)}
  tooltipSide="bottom"
  size="icon"
  class={copy.outcome === "idle" ? ON_HOVER : "text-foreground"}
  data-document-copy
  onclick={press}><Icon icon={look().icon} size={18} /></IconButton
>
