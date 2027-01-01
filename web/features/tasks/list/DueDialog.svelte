<script lang="ts">
  import { untrack } from "svelte";
  import type { Task } from "../../../app/panels";
  import ErrorState from "../../../lib/components/ErrorState.svelte";
  import Field from "../../../lib/components/Field.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Dialog from "../../../lib/studio/Dialog.svelte";
  import DialogContent from "../../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../../lib/studio/DialogDescription.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import type { Translate } from "../../../lib/translate";
  /** The day of a task, in the person's own words: the server reads it. */
  let {
    task,
    error,
    t,
    onsave,
    onclose,
  }: {
    task: Task;
    error: string;
    t: Translate;
    onsave: (task: Task, due: string) => void;
    onclose: () => void;
  } = $props();
  const uid = $props.id();
  let due = $state.raw(untrack(() => task.due ?? "")),
    input = $state.raw<HTMLInputElement | null>(null);
  function closed(open: boolean) {
    if (!open) onclose();
  }
  function focusField(event: Event) {
    if (!input) return;
    event.preventDefault();
    input.focus();
  }
  function save(event: SubmitEvent) {
    event.preventDefault();
    onsave(task, due);
  }
</script>

<Dialog open onOpenChange={closed}>
  <DialogContent
    class="font-sans text-sm text-foreground"
    closeLabel={t("Fechar")}
    preventScroll={false}
    preventBodyPointerEvents={false}
    preventOverflowTextSelection={false}
    onOpenAutoFocus={focusField}
  >
    <DialogHeader>
      <DialogTitle class="font-sans">{t("Prazo")}</DialogTitle>
      <DialogDescription
        >{t(
          "Prazo (ex.: sex, qua 23h, 06/11). Vazio tira o prazo:",
        )}</DialogDescription
      >
    </DialogHeader>
    <form class="grid grid-cols-1 gap-4" onsubmit={save}>
      <Field id={`${uid}-due`} label={t("Prazo")}>
        {#snippet children(attributes)}<Input
            {...attributes}
            bind:ref={input}
            bind:value={due}
          />{/snippet}
      </Field>
      {#if error}<ErrorState title={error} compact />{/if}
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onclick={onclose}>{t("Cancelar")}</Button
        ><Button type="submit">{t("Salvar")}</Button>
      </div>
    </form>
  </DialogContent>
</Dialog>
