<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import DialogDescription from "../../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../../lib/studio/DialogTitle.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import { homeIssue } from "../../home/copy";
  import { roomFieldOpen } from "../model";
  import OnboardingCompany from "./OnboardingCompany.svelte";
  import OnboardingNewRoom from "./OnboardingNewRoom.svelte";
  import type { OnboardingSession, OnboardingState } from "../session";
  /** The rooms of your company and the field of a new one; without company rooms, "Sua primeira sala". */
  let {
    owner,
    view,
    lang,
  }: { owner: OnboardingSession; view: OnboardingState; lang: "pt" | "en" } =
    $props();
  const draft = untrack(() => owner.personal.draft);
  const t = $derived(createApplicationCopy(lang));
  const hasOrg = $derived(!!view.rooms?.length);
  const field = $derived(roomFieldOpen(view));
  function lead() {
    if (view.rooms === null) return t("Carregando salas…");
    return hasOrg
      ? t(
          "Quem tem e-mail @{domain} pode entrar nestas salas. Entre nas que fazem sentido pra você.",
          { domain: view.domain },
        )
      : t(
          "Conte o que é o projeto e com quem. Quem você citar recebe o convite.",
        );
  }
  function continueLabel(create: string) {
    if (view.busy) return t("Criando…");
    return field && create.trim() ? t("Criar e continuar") : t("Continuar");
  }
  type Press = MouseEvent & { currentTarget: HTMLElement };
  const goBack = (event: Press) => {
    if (event.currentTarget.isConnected) owner.act("back");
  };
  const goOn = (event: Press) => {
    if (event.currentTarget.isConnected) owner.act("continue");
  };
  const openField = () => owner.openCreate();
</script>

<DialogHeader class="mt-6 gap-2.5 text-left md:text-left">
  <DialogTitle class="text-xl font-medium"
    >{hasOrg || view.rooms === null
      ? t("Salas da sua empresa")
      : t("Sua primeira sala")}</DialogTitle
  >
  <DialogDescription class="text-sm leading-[22px] text-muted-foreground"
    >{lead()}</DialogDescription
  >
</DialogHeader>
{#if view.rooms?.length}<OnboardingCompany
    {owner}
    {view}
    rooms={view.rooms}
    {lang}
  />{/if}
{#if field}<OnboardingNewRoom
    {owner}
    labelled={hasOrg}
    ready={!!view.creatorBinding}
    {t}
  />{/if}
{#if view.error}<p
    role="alert"
    class="m-0 mt-2 text-xs leading-4 text-destructive-text"
  >
    {homeIssue(lang, view.error, "Não deu para salvar.")}
  </p>{/if}
<DialogFooter class="mt-6 flex-row justify-end gap-2">
  <Button variant="ghost" disabled={view.busy} onclick={goBack}
    >{t("Voltar")}</Button
  >
  {#if hasOrg && !view.creating}<Button
      variant="outline"
      disabled={view.busy}
      onclick={openField}>{t("Criar uma sala")}</Button
    >{/if}
  <Button disabled={view.busy} onclick={goOn}
    >{continueLabel(draft.current.create)}</Button
  >
</DialogFooter>
