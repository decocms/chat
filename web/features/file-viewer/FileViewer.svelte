<script lang="ts">
  import { untrack } from "svelte";
  import type { RichActions } from "../rich-text/types";
  import { holdNotice } from "../snackbar/store";
  import { viewerText } from "./copy";
  import FileStage from "./fullscreen/FileStage.svelte";
  import FilePreview from "./preview/FilePreview.svelte";
  import type { FileViewer } from "./session";
  import { keepLast } from "./view";
  /** An opened file: full screen, or (`inline`) beside the chat, whose panel header has the controls. */
  let {
    controller,
    lang = "pt",
    actions,
    iosStandalone = false,
    inline = false,
    onselect,
    onclose,
  }: {
    controller: FileViewer;
    lang?: "pt" | "en";
    actions: RichActions;
    iosStandalone?: boolean;
    inline?: boolean;
    onselect?(id: string): void;
    onclose?(): void;
  } = $props();
  const keep = untrack(() =>
    keepLast(controller.state.peek(), () => untrack(() => inline)),
  );
  const view = $derived(keep(controller.state.current));
  const close = () => (onclose ? onclose() : controller.closeUser());
  // The browser did not confirm the close: the snackbar "O arquivo não fechou." with "Recarregar" until it is solved
  // (catalogue C22).
  const askReload = () =>
    holdNotice(viewerText(lang, "closing"), {
      label: viewerText(lang, "reload"),
      run: () => location.reload(),
    });
  // Its own value: while the file is closed, `view` is a new object each time the room draws its scene again, and the
  // notice would go and come in a second time.
  const unconfirmed = $derived(view.closingUnconfirmed);
  $effect(() => {
    if (unconfirmed) return untrack(askReload);
  });
  const leave = () => controller.closeNavigation();
  $effect(() => leave);
</script>

{#if inline}<FilePreview
    {controller}
    {view}
    {lang}
    {actions}
    onclose={close}
  />{:else}<FileStage
    {controller}
    {view}
    {lang}
    {actions}
    {iosStandalone}
    {onselect}
    onclose={close}
  />{/if}
