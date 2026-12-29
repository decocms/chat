<script lang="ts">
  import { onDestroy } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import ImagePicker from "../../lib/components/ImagePicker.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import { createApplicationCopy } from "../application/copy";
  import type { HomeLanguage } from "../home/copy";
  import IconIdeaTile from "./IconIdeaTile.svelte";
  import { iconIdeas, type IconIdea } from "./iconIdeas";
  import { ideaPng, roomIconPng } from "./images";
  /**
   * "Ícone da sala" (Pamela, mock 4, deco.chat room b1e9be13fb69, thread 13af137f). From top to bottom: the icon
   * now (or the one picked) with the room's name; "Criar com o seu agent" (the room only: a message to your own
   * agent, which draws three options on your machine and posts them here); three ideas the app draws itself and
   * "Gerar outras"; "Enviar imagem" and "Tirar ícone". A pick is a preview: "Salvar" saves it. In "Nova sala"
   * (`draft`) "Salvar" only keeps the picked image: the dialog uploads it after the room is made.
   */
  let {
    open,
    lang,
    title,
    tint = null,
    icon = null,
    draft = false,
    agent,
    agentBusy = false,
    agentMissing = false,
    saving = false,
    removing = false,
    issue = "",
    onagent,
    onagenton,
    onsave,
    onremove,
    onclose,
    returnFocus,
  }: {
    open: boolean;
    lang: HomeLanguage;
    /** The room's name (in "Nova sala", what the person wrote). */
    title: string;
    /** The room's color: the first idea's initials use it. */
    tint?: string | null;
    /** The icon now (its URL); in "Nova sala", the image already picked. */
    icon?: string | null;
    /** "Nova sala": no room yet, so no agent and no "Tirar ícone". */
    draft?: boolean;
    /** Your agent in this room: "on" asks it, "off" offers to switch it on. Absent: no agent row. */
    agent?: "on" | "off";
    /** The request or the switch is on its way. */
    agentBusy?: boolean;
    /** The switch did not find an agent of yours to turn on. */
    agentMissing?: boolean;
    saving?: boolean;
    removing?: boolean;
    /** A failure to show under the buttons, already in the person's language. */
    issue?: string;
    onagent?: () => void;
    onagenton?: () => void;
    /** Saves the picked image; true when it is saved (the dialog then closes). */
    onsave: (image: Blob) => Promise<boolean> | boolean;
    onremove?: () => void;
    onclose: () => void;
    returnFocus?: () => HTMLElement | null;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  let round = $state(0),
    picked = $state<{ key: string; image: Blob; url: string } | null>(null),
    working = $state(false),
    fileIssue = $state(""),
    input = $state<HTMLInputElement | null>(null);
  const ideas = $derived(iconIdeas(title, tint, round));
  const ideaKey = (idea: IconIdea, at: number) =>
    `${round}:${at}:${idea.kind}:${idea.text}:${idea.tint}`;
  function setPicked(next: typeof picked) {
    if (picked) URL.revokeObjectURL(picked.url);
    picked = next;
  }
  // Each opening starts again: no old pick, the first ideas.
  $effect(() => {
    if (!open) return;
    round = 0;
    fileIssue = "";
    return () => setPicked(null);
  });
  onDestroy(() => setPicked(null));
  async function pickIdea(idea: IconIdea, at: number) {
    const key = ideaKey(idea, at);
    working = true;
    fileIssue = "";
    try {
      const image = await ideaPng(idea);
      if (open) setPicked({ key, image, url: URL.createObjectURL(image) });
    } catch {
      fileIssue = t("Não deu para usar essa imagem.");
    } finally {
      working = false;
    }
  }
  async function pickFile(file: File) {
    working = true;
    fileIssue = "";
    try {
      const image = await roomIconPng(file);
      if (open)
        setPicked({ key: "file", image, url: URL.createObjectURL(image) });
    } catch {
      fileIssue = t("Não deu para usar essa imagem.");
    } finally {
      working = false;
    }
  }
  async function save() {
    if (!picked || saving) return;
    if (await onsave(picked.image)) onclose();
  }
  const busy = $derived(working || saving || removing);
  const shown = $derived(picked?.url ?? icon);
</script>

<TitledDialog
  {open}
  title={t("Ícone da sala")}
  closeLabel={t("Fechar")}
  onOpenChange={(next) => {
    if (!next) onclose();
  }}
  {returnFocus}
  class="md:max-w-md"
>
  <div data-room-icon-dialog={draft ? "draft" : "room"} class="space-y-4">
    <div class="flex min-w-0 items-center gap-3">
      <ImagePicker
        shape="square"
        label={t("Enviar imagem")}
        dropLabel={t("Solte para enviar")}
        accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
        busy={working}
        disabled={saving || removing}
        onfile={(file) => void pickFile(file)}
        ><Avatar
          subject={{ kind: "room", title, picture: shown }}
          size="xl"
        /></ImagePicker
      >
      <div class="min-w-0">
        <p data-room-icon-title class="m-0 truncate text-base font-semibold">
          {title.trim() || t("Nova sala")}
        </p>
        <p class="m-0 text-xs text-muted-foreground">
          {picked
            ? t("Prévia · salve para usar")
            : icon
              ? t("Todos da sala veem este ícone")
              : t("Sem ícone por enquanto")}
        </p>
      </div>
    </div>

    {#if agent}<!-- The agent's row, like the other offers (AppOffer): a glyph, what it does in one line, and a small
      button on the right. It comes first, so it stays the main way. -->
      <div
        data-room-icon-agent={agent}
        class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border px-3 py-2.5"
      >
        <span
          aria-hidden="true"
          class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground"
          ><Icon icon="stars-01" size={16} /></span
        >
        <div class="grid min-w-0 flex-1 basis-44">
          <span class="text-sm font-medium break-words"
            >{t("Criar com o seu agent")}</span
          >
          <span class="text-xs break-words text-muted-foreground"
            >{agent === "on"
              ? t("Ele desenha 3 opções na sua máquina e posta aqui.")
              : agentMissing
                ? t("Nenhum agent seu está conectado. Conecte em Seus agents.")
                : t("Seu agent está desligado nesta sala.")}</span
          >
        </div>
        {#if agent === "on"}<Button
            data-room-icon-agent-ask
            size="sm"
            class="ml-auto"
            disabled={agentBusy || busy}
            aria-busy={agentBusy || undefined}
            onclick={() => onagent?.()}
            >{#if agentBusy}<Spinner size="xs" />{/if}{t(
              "Pedir opções",
            )}</Button
          >{:else}<Button
            data-room-icon-agent-on
            size="sm"
            class="ml-auto"
            variant="outline"
            disabled={agentBusy || busy}
            aria-busy={agentBusy || undefined}
            onclick={() => onagenton?.()}
            >{#if agentBusy}<Spinner size="xs" />{/if}{t("Ligar agent")}</Button
          >{/if}
      </div>{/if}

    <div class="space-y-2">
      <p class="m-0 text-xs font-medium text-muted-foreground">
        {t("Ideias pra esta sala")}
      </p>
      <div data-room-icon-ideas class="grid grid-cols-4 gap-2">
        {#each ideas as idea, at (ideaKey(idea, at))}
          {@const key = ideaKey(idea, at)}
          <button
            type="button"
            data-room-icon-idea={idea.kind}
            aria-pressed={picked?.key === key}
            disabled={busy}
            class={cn(
              "flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-transparent bg-muted px-1 py-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60",
              picked?.key === key && "border-foreground bg-accent",
            )}
            onclick={() => void pickIdea(idea, at)}
            ><IconIdeaTile {idea} /><span
              class="max-w-full text-center leading-tight"
              >{idea.kind === "emoji" ? t("Emoji") : t("Iniciais")}</span
            ></button
          >
        {/each}
        <button
          type="button"
          data-room-icon-more
          disabled={busy}
          class="flex min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-1 py-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          onclick={() => {
            round += 1;
            if (picked && picked.key !== "file") setPicked(null);
          }}
          ><span class="grid size-12 place-items-center"
            ><Icon icon="refresh-cw-01" size={20} /></span
          ><span class="max-w-full text-center leading-tight"
            >{t("Gerar outras")}</span
          ></button
        >
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <input
        bind:this={input}
        type="file"
        class="hidden"
        accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
        onchange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void pickFile(file);
        }}
      /><Button
        data-room-icon-upload
        variant="outline"
        size="sm"
        disabled={busy}
        onclick={() => input?.click()}
        ><Icon icon="image-01" />{t("Enviar imagem")}</Button
      >{#if !draft && icon && onremove}<Button
          data-room-icon-remove
          variant="ghost-destructive"
          size="sm"
          disabled={busy}
          aria-busy={removing || undefined}
          onclick={() => onremove?.()}
          >{#if removing}<Spinner size="xs" />{:else}<Icon
              icon="trash-01"
            />{/if}{t("Tirar ícone")}</Button
        >{/if}
    </div>

    {#if fileIssue || issue}<p
        role="alert"
        class="m-0 text-sm break-words text-destructive-text"
      >
        {fileIssue || issue}
      </p>{/if}

    <div class="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onclick={() => onclose()}
        >{t("Cancelar")}</Button
      ><Button
        data-room-icon-save
        disabled={!picked || busy}
        aria-busy={saving || undefined}
        onclick={() => void save()}
        >{#if saving}<Spinner size="xs" />{/if}{draft
          ? t("Usar este ícone")
          : t("Salvar")}</Button
      >
    </div>
  </div>
</TitledDialog>
