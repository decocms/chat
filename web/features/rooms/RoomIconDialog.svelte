<script lang="ts">
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { createApplicationCopy } from "../application/copy";
  import type { RoomIconDialogProps } from "./iconDialog";
  import { createIconPick } from "./iconPick.svelte";
  import RoomIconAgent from "./RoomIconAgent.svelte";
  import RoomIconFile from "./RoomIconFile.svelte";
  import RoomIconIdeas from "./RoomIconIdeas.svelte";
  import RoomIconPreview from "./RoomIconPreview.svelte";
  /**
   * "Ícone da sala" (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f). From top to bottom: the icon
   * now (or the one picked) with the room's name; "Criar com o seu agent" (the room only: a message to your own
   * agent, which draws three options on your machine and posts them here); three ideas the app draws itself and
   * "Gerar outras"; "Enviar imagem" and "Tirar ícone". A pick is a preview: "Salvar" saves it. In "Nova sala"
   * (`draft`) "Salvar" only keeps the picked image: the dialog uploads it after the room is made.
   */
  const props: RoomIconDialogProps = $props();
  const t = $derived(createApplicationCopy(props.lang));
  const pick = createIconPick(() => props.open);
  const busy = () => !!(pick.working || props.saving || props.removing);
  const issue = () =>
    pick.failed ? t("Não deu para usar essa imagem.") : props.issue;
  const close = () => props.onclose();
  const openChange = (next: boolean) => {
    if (!next) close();
  };
  async function save() {
    if (!pick.picked || props.saving) return;
    if (await props.onsave(pick.picked.image)) close();
  }
</script>

<TitledDialog
  open={props.open}
  title={t("Ícone da sala")}
  closeLabel={t("Fechar")}
  onOpenChange={openChange}
  returnFocus={props.returnFocus}
  class="md:max-w-md"
>
  <div data-room-icon-dialog={props.draft ? "draft" : "room"} class="space-y-4">
    <RoomIconPreview
      title={props.title}
      icon={props.icon}
      disabled={!!(props.saving || props.removing)}
      {pick}
      {t}
    />

    {#if props.agent}<RoomIconAgent
        agent={props.agent}
        asking={!!props.agentBusy}
        missing={!!props.agentMissing}
        busy={busy()}
        onask={props.onagent}
        onturnon={props.onagenton}
        {t}
      />{/if}

    <RoomIconIdeas
      title={props.title}
      tint={props.tint}
      busy={busy()}
      {pick}
      {t}
    />

    <RoomIconFile
      busy={busy()}
      removing={!!props.removing}
      onfile={pick.pickFile}
      onremove={props.draft || !props.icon ? undefined : props.onremove}
      {t}
    />

    {#if issue()}<p
        role="alert"
        class="m-0 text-sm break-words text-destructive-text"
      >
        {issue()}
      </p>{/if}

    <div class="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onclick={close}>{t("Cancelar")}</Button><Button
        data-room-icon-save
        disabled={!pick.picked || busy()}
        aria-busy={props.saving || undefined}
        onclick={save}
        >{#if props.saving}<Spinner size="xs" />{/if}{props.draft
          ? t("Usar este ícone")
          : t("Salvar")}</Button
      >
    </div>
  </div>
</TitledDialog>
