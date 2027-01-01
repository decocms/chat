<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import EmbedRetry from "./EmbedRetry.svelte";
  import type { createEmbedFrame } from "./frame.svelte";
  /** The app's iframe, or why it is not there: no access, it did not open, it was closed. */
  let {
    frame,
    title,
    canRetry,
    vb,
  }: {
    frame: ReturnType<typeof createEmbedFrame>;
    title: string;
    canRetry: boolean;
    vb: ChatBridge;
  } = $props();
  const attach = (node: HTMLIFrameElement) => frame.attach(node);
  const retry = (generation: number) => frame.retry(generation);
</script>

{#if frame.denied}<p role="alert" class="m-0 text-sm text-muted-foreground">
    {vb.t("Você não tem acesso a esta sala.")}
  </p>{:else}{#key frame.generation}<iframe
      name={frame.name}
      use:attach
      sandbox="allow-scripts"
      loading="lazy"
      hidden={frame.failed}
      aria-busy={!frame.ready}
      {title}
      height={frame.height}
      class="w-full rounded-control border border-border"
    ></iframe>{/key}{/if}
{#if frame.failed}<p role="alert" class="m-0 text-sm text-muted-foreground">
    {frame.revoked
      ? vb.t("O app foi fechado.")
      : vb.t("Não deu para abrir o app.")}
  </p>
  {#if canRetry && !frame.denied}{#key frame.generation}<EmbedRetry
        generation={frame.generation}
        label={frame.revoked
          ? vb.t("Abrir app de novo")
          : vb.t("Tentar de novo")}
        {retry}
      />{/key}{/if}{/if}
