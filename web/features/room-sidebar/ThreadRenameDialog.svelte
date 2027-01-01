<script lang="ts">
  import { untrack } from "svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import { renamedTitle } from "./threadActions";
  /**
   * "Renomear thread" as a dialog: one field with the title, "Cancelar" and
   * "Salvar" (only for a new title). The phone's ⋮ and a computer's with no
   * hover open it for the open thread (RoomHeader), and the thread menu
   * (ThreadMenu) for any thread of the room. A computer with hover renames the
   * open thread in the top bar too (RoomBarTitle).
   */
  let {
    open = $bindable(false),
    title,
    t,
    onsave,
  }: {
    open?: boolean;
    /** The title as drawn: the field starts with it, and an unchanged title saves nothing. */
    title: string;
    t: (text: string) => string;
    /** The new title (renamedTitle: trimmed, not the same). */
    onsave: (title: string) => void;
  } = $props();
  let draft = $state(""),
    field = $state<HTMLInputElement | null>(null);
  // Each open starts from the title as drawn (a live rename while it is open does not take the draft).
  $effect.pre(() => {
    if (open) draft = untrack(() => title);
  });
  function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault();
    if (!event.currentTarget.isConnected) return;
    const next = renamedTitle(draft, title);
    open = false;
    if (next) onsave(next);
  }
  function cancel(
    event: MouseEvent & { currentTarget: EventTarget & Element },
  ) {
    if (event.currentTarget.isConnected) open = false;
  }
</script>

<TitledDialog
  bind:open
  title={t("Renomear thread")}
  closeLabel={t("Fechar")}
  initialFocus={() => field}
>
  <form data-thread-rename-form class="space-y-3" onsubmit={save}>
    <Input
      bind:ref={field}
      bind:value={draft}
      data-thread-rename-input
      aria-label={t("Nome da thread")}
      required
      maxlength={200}
      autocomplete="off"
    />
    <div class="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onclick={cancel}>{t("Cancelar")}</Button><Button
        type="submit"
        disabled={!renamedTitle(draft, title)}>{t("Salvar")}</Button
      >
    </div>
  </form>
</TitledDialog>
