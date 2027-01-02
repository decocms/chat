<script lang="ts">
  import { untrack } from "svelte";
  import Snapshot from "../../../lib/components/Snapshot.svelte";
  import NavigationDialogLoading from "./NavigationDialogLoading.svelte";
  import type { HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import { createNavigationPresentation } from "../presentation";
  /** The bar's dialogs (search, a new room, a room's settings): their code comes with the first one you open. Until it
   *  is here, a dialog with the same title says that it loads. */
  let {
    controller,
    lang,
    loadDialogs = () =>
      import("../AppNavigationDialogs.svelte").then((module) => module.default),
    fallback,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    loadDialogs?: () => Promise<
      typeof import("../AppNavigationDialogs.svelte").default
    >;
    /** Where the focus goes when what opened the dialog is gone. */
    fallback: () => HTMLElement | null;
  } = $props();
  const presentation = untrack(() =>
    createNavigationPresentation(controller, loadDialogs),
  );
  const opening = presentation.state,
    module = presentation.module.state;
  const Dialogs = $derived(module.current.component);
  $effect(() => () => {
    presentation.dispose();
    controller.pageLeft();
  });
</script>

{#if Dialogs}<Dialogs
    {controller}
    {lang}
    {presentation}
    {fallback}
  />{:else if opening.current}{#key opening.current}<Snapshot
      value={opening.current}
      >{#snippet children(intent)}<NavigationDialogLoading
          {intent}
          {presentation}
          phase={module.current.phase}
          {lang}
          {fallback}
        />{/snippet}</Snapshot
    >{/key}{/if}
