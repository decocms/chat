<script lang="ts">
  import { untrack, type ComponentProps } from "svelte";
  import type DocumentCard from "./DocumentCard.svelte";
  import { createDeferredModule } from "../deferred-view/module";
  import DeferredViewStatus from "../deferred-view/DeferredViewStatus.svelte";
  let {
    current,
    lang,
    ...props
  }: ComponentProps<typeof DocumentCard> & {
    current(): boolean;
    lang: string;
  } = $props();
  let active = true;
  const owns = untrack(() => current);
  const loader = createDeferredModule(
    () => import("./DocumentCard.svelte").then((module) => module.default),
    { current: () => active && owns() },
  );
  const view = loader.state;
  loader.ensure();
  const stop = () => {
    active = false;
    loader.dispose();
  };
  $effect(() => stop);
</script>

{#if view.current.component}{@const Card = view.current.component}<Card
    {...props}
  />{:else}<DeferredViewStatus
    phase={view.current.phase}
    label={lang === "en" ? "Document card" : "Card do documento"}
    {current}
    lang={lang === "en" ? "en" : "pt"}
    retry={() => loader.retry()}
  />{/if}
