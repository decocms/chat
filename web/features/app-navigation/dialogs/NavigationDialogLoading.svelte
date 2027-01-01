<script lang="ts">
  import TitledDialog from "../../../lib/components/TitledDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import DeferredViewStatus from "../../deferred-view/DeferredViewStatus.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type {
    createNavigationPresentation,
    NavigationDialogIntent,
  } from "../presentation";
  /** A dialog whose code is on its way, or did not come: its title, the state, and Cancelar. When the code is here, the
   *  real dialog takes its place, so this one neither closes the opening nor moves the focus. */
  let {
    intent,
    presentation,
    phase,
    lang,
    fallback,
  }: {
    intent: NavigationDialogIntent;
    presentation: ReturnType<typeof createNavigationPresentation<unknown>>;
    phase: "idle" | "loading" | "error" | "ready";
    lang: HomeLanguage;
    fallback: () => HTMLElement | null;
  } = $props();
  const title = () =>
    homeText(lang, intent.kind === "create" ? "new" : intent.kind);
  const close = () => {
    if (presentation.loading()) presentation.close(intent);
  };
  const openChange = (open: boolean) => {
    if (!open) close();
  };
  const cancel = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) close();
  };
  const returnFocus = () =>
    presentation.loading()
      ? presentation.returnFocus(intent, fallback())
      : null;
  const current = () => presentation.owns(intent);
  const retry = () => {
    if (presentation.owns(intent)) void presentation.module.retry();
  };
</script>

<TitledDialog
  open={presentation.owns(intent)}
  title={title()}
  closeLabel={homeText(lang, "close")}
  onOpenChange={openChange}
  {returnFocus}
  ><DeferredViewStatus
    {phase}
    {lang}
    label={title()}
    {current}
    {retry}
  /><Button variant="outline" onclick={cancel}
    >{homeText(lang, "cancel")}</Button
  ></TitledDialog
>
