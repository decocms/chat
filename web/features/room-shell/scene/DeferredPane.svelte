<script lang="ts" generics="T">
  import { untrack, type Snippet } from "svelte";
  import type { createDeferredModule } from "../../deferred-view/module";
  import DeferredViewStatus from "../../deferred-view/DeferredViewStatus.svelte";

  /** A view whose code loads late: its loading state (or its failure), then the view. */
  const props: {
    view: ReturnType<typeof createDeferredModule<T>>;
    label: { en: string; pt: string };
    lang: "en" | "pt";
    current(): boolean;
    /** Draws the view. */
    children: Snippet<[T]>;
  } = $props();
  const code = untrack(() => props.view.state);
  const loaded = $derived(code.current);
  const retry = () => void props.view.retry();
</script>

{#if loaded.component}{@render props.children(
    loaded.component,
  )}{:else}<DeferredViewStatus
    phase={loaded.phase}
    lang={props.lang}
    label={props.label[props.lang]}
    {retry}
    current={props.current}
  />{/if}
