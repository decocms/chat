<script lang="ts">
  // Settings › Emoji: your company's custom emoji (src/customEmoji.ts), like Slack's. Anyone of the company adds one
  // (a picture and a :name:) and removes any: the company has no admin. Reactions show them (the picker's "Da empresa").
  import { onMount } from "svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import ImagePicker from "../../lib/components/ImagePicker.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import { customEmojiNameProblem } from "../../../shared/customEmoji";
  import ReactionEmoji from "../composer/ReactionEmoji.svelte";
  import {
    addCompanyEmoji,
    companyEmoji,
    refreshCompanyEmoji,
    removeCompanyEmoji,
  } from "../composer/companyEmoji";
  import { emojiImage } from "./image";
  let { lang }: { lang: "pt" | "en" } = $props();
  const en = $derived(lang === "en");
  onMount(() => void refreshCompanyEmoji());
  let picture = $state<Blob | null>(null),
    preview = $state<string | null>(null),
    name = $state(""),
    busy = $state(false),
    error = $state(""),
    removing = $state<string | null>(null),
    removeError = $state("");
  // The name a file suggests: its name in lowercase, with _ for anything a name cannot have.
  const suggest = (file: File) =>
    file.name
      .replace(/\.[^.]*$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9_+-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32);
  async function choose(file: File) {
    error = "";
    try {
      const blob = await emojiImage(file, () => true);
      if (preview) URL.revokeObjectURL(preview);
      picture = blob;
      preview = URL.createObjectURL(blob);
      if (!name) name = suggest(file);
    } catch {
      error = en
        ? "Use a PNG, JPEG or WebP image."
        : "Use uma imagem PNG, JPEG ou WebP.";
    }
  }
  const problem = $derived(name ? customEmojiNameProblem(name) : null);
  async function add() {
    if (!picture || !name || problem || busy) return;
    busy = true;
    error = "";
    try {
      const refused = await addCompanyEmoji(name, picture);
      if (refused) error = refused;
      else {
        if (preview) URL.revokeObjectURL(preview);
        picture = preview = null;
        name = "";
      }
    } catch {
      error = en
        ? "Could not save. Try again."
        : "Não deu para salvar. Tente de novo.";
    } finally {
      busy = false;
    }
  }
  async function remove() {
    if (!removing) return;
    busy = true;
    removeError = "";
    try {
      const failed = await removeCompanyEmoji(removing);
      if (failed) removeError = failed;
      else removing = null;
    } catch {
      removeError = en
        ? "Could not remove. Try again."
        : "Não deu para remover. Tente de novo.";
    } finally {
      busy = false;
    }
  }
</script>

<div data-custom-emoji-settings class="flex flex-col divide-y divide-border">
  {#if $companyEmoji && !$companyEmoji.org}<p
      class="m-0 px-4 py-3 text-xs leading-4 text-muted-foreground"
    >
      {en
        ? "Sign in with a company email to have your company's emoji."
        : "Entre com um email da empresa para ter os emojis da empresa."}
    </p>{:else}
    <div class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <ImagePicker
        label={en ? "Choose a picture" : "Escolher imagem"}
        dropLabel={en ? "Drop the image here" : "Solte a imagem aqui"}
        shape="square"
        disabled={busy}
        onfile={(file) => void choose(file)}
        ><span
          class="flex size-10 items-center justify-center rounded-md bg-muted text-muted-foreground"
          >{#if preview}<img
              src={preview}
              alt=""
              class="size-8 object-contain"
            />{:else}<Icon icon="image-01" size={20} />{/if}</span
        ></ImagePicker
      >
      <Input
        type="text"
        class="w-40"
        aria-label={en ? "Emoji name" : "Nome do emoji"}
        placeholder={en ? "name" : "nome"}
        value={name}
        oninput={(event) => {
          name = event.currentTarget.value.toLowerCase();
          error = "";
        }}
        onkeydown={(event) => {
          if (event.key === "Enter") void add();
        }}
      />
      <Button
        size="sm"
        disabled={!picture || !name || !!problem || busy}
        onclick={() => void add()}>{en ? "Add" : "Adicionar"}</Button
      >
      <span class="basis-full text-xs leading-4 text-muted-foreground"
        >{en
          ? "Everyone in your company can react with it as :name:, and remove it."
          : "Todos da empresa podem reagir com ele como :nome:, e removê-lo."}</span
      >
      {#if problem || error}<span
          role="alert"
          class="basis-full text-xs text-destructive">{error || problem}</span
        >{/if}
    </div>
    {#each $companyEmoji?.emoji ?? [] as emoji (emoji.name)}<div
        data-custom-emoji-row={emoji.name}
        class="flex items-center gap-3 px-4 py-2"
      >
        <ReactionEmoji emoji={emoji.key} class="size-8" />
        <span class="min-w-0 flex-1 truncate font-mono text-sm"
          >:{emoji.name}:</span
        >
        <IconButton
          label={en ? `Remove :${emoji.name}:` : `Remover :${emoji.name}:`}
          disabled={busy}
          onclick={() => {
            removeError = "";
            removing = emoji.name;
          }}><Icon icon="trash-01" size={16} /></IconButton
        >
      </div>{/each}
  {/if}
</div>
<ConfirmDialog
  open={!!removing}
  title={en ? `Remove :${removing}:?` : `Remover :${removing}:?`}
  description={en
    ? "Reactions with it show its :name: instead."
    : "As reações com ele passam a mostrar o :nome:."}
  confirmLabel={en ? "Remove" : "Remover"}
  cancelLabel={en ? "Cancel" : "Cancelar"}
  {busy}
  error={removeError}
  onconfirm={() => void remove()}
  onOpenChange={(open) => {
    if (!open) removing = null;
  }}
/>
