<script lang="ts">
  import { untrack } from "svelte";
  import Dialog from "../../../lib/studio/Dialog.svelte";
  import DialogContent from "../../../lib/studio/DialogContent.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import type { DeferredModuleState } from "../../deferred-view/module";
  import DeferredViewStatus from "../../deferred-view/DeferredViewStatus.svelte";
  import { VIEW_LABEL } from "./look";
  import type { OpenedRoom } from "./openRoom";

  /** The dialog of a file while the viewer's code loads, or when it did not load. */
  const {
    room,
    target,
    phase,
    name,
  }: {
    room: OpenedRoom;
    /** The file that it opened for. */
    target: object;
    phase: DeferredModuleState<unknown>["phase"];
    name: string | null | undefined;
  } = $props();
  const { file } = untrack(() => ({ file: room.owner.viewer.state }));
  const lang = $derived(room.services.language === "en" ? "en" : "pt");
  /** Another file did not take the viewer since. */
  const current = () => room.current() && file.peek().target === target;
  const change = (open: boolean) => {
    if (!open && !loaded() && current()) room.owner.viewer.closeUser();
  };
  const loaded = () => phase === "ready";
  const focusBack = (event: Event) => {
    const from = room.owner.viewer.returnFocus();
    if (!from?.isConnected) return;
    event.preventDefault();
    from.focus();
  };
  const retry = () => void room.views.viewer.retry();
</script>

<Dialog open onOpenChange={change}>
  <DialogContent
    class="inset-2 top-2 left-2 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-auto md:max-w-none font-sans text-sm text-foreground"
    closeLabel={lang === "en" ? "Close file" : "Fechar arquivo"}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
    onCloseAutoFocus={focusBack}
  >
    <DialogHeader>
      <DialogTitle class="pr-8 font-sans"
        >{name || VIEW_LABEL.viewer[lang]}</DialogTitle
      >
    </DialogHeader><DeferredViewStatus
      {phase}
      {lang}
      label={VIEW_LABEL.viewer[lang]}
      {retry}
      {current}
    />
  </DialogContent>
</Dialog>
