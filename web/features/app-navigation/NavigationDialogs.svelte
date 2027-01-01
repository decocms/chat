<script lang="ts">
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import NavigationDialogLoading from "./NavigationDialogLoading.svelte";
  import type { createNavigationPresentation } from "./presentation";
  import type { AppNavigationProps } from "./types";
  /** The bar's dialogs (search, a new room, a room's settings): their code comes with the first one you open. Until it
   *  is here, a dialog with the same title says that it loads. */
  let {
    controller,
    lang,
    presentation,
    fallback,
  }: Pick<AppNavigationProps, "controller" | "lang"> & {
    presentation: ReturnType<
      typeof createNavigationPresentation<
        typeof import("./AppNavigationDialogs.svelte").default
      >
    >;
    /** Where the focus goes when what opened the dialog is gone. */
    fallback: () => HTMLElement | null;
  } = $props();
  const opening = $derived(presentation.state),
    module = $derived(presentation.module.state);
  const Dialogs = $derived($module.component);
</script>

{#if Dialogs}<Dialogs
    {controller}
    {lang}
    {presentation}
    {fallback}
  />{:else if $opening}{#key $opening}<Snapshot value={$opening}
      >{#snippet children(intent)}<NavigationDialogLoading
          {intent}
          {presentation}
          phase={$module.phase}
          {lang}
          {fallback}
        />{/snippet}</Snapshot
    >{/key}{/if}
