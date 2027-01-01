<script lang="ts" module>
  import type { IconName } from "../../../lib/studio/icons";

  const FEATURES: readonly { icon: IconName; line: string }[] = [
    {
      icon: "message-circle-01",
      line: "Cada sala tem conversa, doc e tarefas",
    },
    { icon: "at-sign", line: "Use @ pra chamar uma pessoa ou um agent" },
    {
      icon: "inbox-01",
      line: "O que precisa de você aparece na caixa de entrada",
    },
  ];
</script>

<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import DialogDescription from "../../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import { homeIssue } from "../../home/copy";
  import { checkHandle, cleanName } from "../model";
  import OnboardingHandle from "./OnboardingHandle.svelte";
  import type { OnboardingSession, OnboardingState } from "../session";
  /** "Antes de começar": your name and your @. */
  let {
    owner,
    view,
    lang,
  }: { owner: OnboardingSession; view: OnboardingState; lang: "pt" | "en" } =
    $props();
  const t = $derived(createApplicationCopy(lang));
  const nameBad = $derived(cleanName(view.name) === null);
  const editName = (event: Event & { currentTarget: HTMLInputElement }) =>
    owner.editName(event.currentTarget.value);
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    owner.act("continue");
  };
  const skip = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) owner.act("skip");
  };
</script>

<form
  id="onboarding-welcome"
  class="-mx-1 flex min-h-0 flex-col overflow-y-auto px-1 pb-1"
  onsubmit={save}
>
  <DialogHeader class="mt-6 gap-2.5 text-left md:text-left">
    <DialogTitle class="text-xl font-medium"
      >{t("Antes de começar")}</DialogTitle
    >
    <DialogDescription class="text-sm leading-[22px] text-muted-foreground"
      >{t(
        "Aqui você trabalha com seu time e com os agents. Cada projeto ganha uma sala, e seu Claude trabalha nela com você.",
      )}</DialogDescription
    >
  </DialogHeader>
  <ul class="m-0 mt-4 flex list-none flex-col p-0">
    {#each FEATURES as feature (feature.icon)}<li
        class="flex h-10.5 items-center gap-3"
      >
        <span
          class="grid size-7.5 shrink-0 place-items-center rounded-md bg-muted text-foreground"
          ><Icon icon={feature.icon} size={16} /></span
        >{t(feature.line)}
      </li>{/each}
  </ul>
  <div class="mt-6 flex flex-col gap-1.5">
    <Label for="onboarding-name">{t("Seu nome")}</Label>
    <Input
      id="onboarding-name"
      value={view.name}
      oninput={editName}
      placeholder={t("Nome e sobrenome")}
      autocomplete="name"
      maxlength={60}
      aria-invalid={nameBad && !!view.name ? "true" : undefined}
      disabled={view.busy}
    />
  </div>
  <OnboardingHandle
    handle={view.handle}
    note={view.note}
    disabled={view.busy}
    {t}
    onedit={owner.editHandle}
  />
  {#if view.error}<p
      role="alert"
      class="m-0 mt-2 text-xs leading-4 text-destructive-text"
    >
      {homeIssue(lang, view.error, "Não deu para salvar.")}
    </p>{/if}
</form>
<DialogFooter class="mt-6 flex-row justify-end gap-2">
  <Button variant="ghost" disabled={view.busy} onclick={skip}
    >{t("Pular")}</Button
  >
  <Button
    type="submit"
    form="onboarding-welcome"
    disabled={nameBad || !checkHandle(view.handle).ok || view.busy}
    >{view.busy ? t("Salvando…") : t("Continuar")}</Button
  >
</DialogFooter>
