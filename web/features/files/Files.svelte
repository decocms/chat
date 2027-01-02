<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import PaneEmpty from "../../lib/components/PaneEmpty.svelte";
  import PaneHeader from "../../lib/components/PaneHeader.svelte";
  import { paneIcons } from "../documents/paneIcons";
  import FilesBrowser from "./FilesBrowser.svelte";
  import FilesStatus from "./FilesStatus.svelte";
  import { filesModel } from "./model";
  import type { FilesProps } from "./types";
  let {
    room,
    vb,
    session,
    request,
    onopenfile,
    onfolderchange,
    ask,
    attach,
  }: FilesProps = $props();
  let picker = $state.raw<HTMLInputElement | null>(null);
  let mounted = false;
  const start = () => {
    mounted = true;
    return () => {
      mounted = false;
    };
  };
  $effect(() => untrack(start));
  const fileState = $derived(session.state.current);
  const view = $derived(filesModel(room, fileState));
  $effect(() => {
    session.sync(room);
  });
  const choose = () => picker?.click();
  const send = (event: Event & { currentTarget: HTMLInputElement }) => {
    const files = [...(event.currentTarget.files ?? [])];
    event.currentTarget.value = "";
    if (mounted && files.length) attach?.(files);
  };
  const retry = () => {
    if (mounted) void session.load(request);
  };
</script>

<section
  data-view="files"
  class="flex flex-col gap-3 p-3 font-sans text-sm text-foreground"
  aria-label={vb.t("Arquivos")}
>
  {#if attach}<input
      bind:this={picker}
      type="file"
      multiple
      hidden
      onchange={send}
    />{/if}
  {#snippet upload(small: boolean)}{#if attach}<Button
        variant={small ? "outline" : "default"}
        size={small ? "sm" : "default"}
        onclick={choose}
        ><Icon icon="upload-01" size={16} />{small
          ? vb.t("Enviar")
          : vb.t("Enviar arquivo")}</Button
      >{/if}{/snippet}
  {#snippet uploadSmall()}{@render upload(true)}{/snippet}
  {#snippet uploadLarge()}{@render upload(false)}{/snippet}
  <PaneHeader
    title={vb.t("Arquivos")}
    count={room.filesN ?? room.files?.length ?? 0}
    action={room.files?.length ? uploadSmall : undefined}
  />
  {#if room.files?.length}
    <FilesBrowser
      {room}
      {view}
      pending={fileState.pending}
      {vb}
      {session}
      {request}
      {onopenfile}
      {onfolderchange}
    />
  {:else if !fileState.loading && !fileState.loadError}<PaneEmpty
      icon={paneIcons.files}
      title={vb.t("Nenhum arquivo ainda")}
      description={vb.t(
        "Tudo que for compartilhado nesta sala fica aqui: imagens, PDFs, áudios, HTML. Você também pode colar ou arrastar no chat.",
      )}
      action={attach ? uploadLarge : undefined}
      ask={vb.t("Sobe nesta sala capturas de tela do que você já fez.")}
      askLabel={vb.t("Peça pro seu Claude")}
      onask={ask}
    />{/if}
  <FilesStatus
    load={fileState}
    filled={!!room.files?.length}
    {vb}
    onretry={retry}
  />
</section>
