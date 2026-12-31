<script lang="ts">
  import { untrack, tick } from "svelte";
  import { studioType } from "../../lib/components/type";
  import Button from "../../lib/studio/Button.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import DialogFooter from "../../lib/studio/DialogFooter.svelte";
  import DialogHeader from "../../lib/studio/DialogHeader.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import { registerDialog } from "../../lib/studio/dialogController";
  import CompanyRoomRow from "../app-navigation/CompanyRoomRow.svelte";
  import { createApplicationCopy } from "../application/copy";
  import { homeIssue, homeText } from "../home/copy";
  import OnboardingBanner from "./OnboardingBanner.svelte";
  import {
    checkHandle,
    normalizeHandle,
    cleanName,
    matchingRooms,
    ROOM_SEARCH_FROM,
    type OnboardingAction,
  } from "./model";
  import type { OnboardingSession } from "./session";
  /** The guided onboarding's two steps as one dialog over the real Home, the same as the deco.chat app's
   * (decocms/chat-desktop#111): "Antes de começar" (your name and @), then your company's rooms. The tour follows
   * (Tour.svelte). Escape passes the step on screen; there is no ✕, as in the app. */
  let {
    owner,
    lang,
  }: {
    owner: OnboardingSession;
    lang: "pt" | "en";
  } = $props();
  const view = untrack(() => owner.state),
    draft = untrack(() => owner.personal.draft),
    creator = untrack(() => owner.creator.state);
  const t = $derived(createApplicationCopy(lang));
  let content = $state<HTMLElement | null>(null),
    nameInput = $state<HTMLInputElement | null>(null),
    roomInput = $state<HTMLTextAreaElement | null>(null);
  const handleOk = $derived(checkHandle($view.handle));
  const nameBad = $derived(cleanName($view.name) === null);
  const hasOrg = $derived(!!$view.rooms?.length);
  // The field: always without company rooms, after "Criar uma sala" with them.
  const field = $derived($view.rooms !== null && (!hasOrg || $view.creating));
  const shown = $derived(matchingRooms($view.rooms ?? [], $view.search));
  const roomsLabel = $derived(
    $view.busy
      ? t("Criando…")
      : field && draft.current.create.trim()
        ? t("Criar e continuar")
        : t("Continuar"),
  );
  // Without company rooms the field opens by itself (the creator's draft).
  $effect(() => {
    if (
      $view.visible &&
      $view.step === "rooms" &&
      $view.rooms !== null &&
      !$view.rooms.length &&
      !$view.creatorBinding
    )
      untrack(() => owner.openCreate());
  });
  $effect(() => {
    const step = $view.visible ? $view.step : null;
    if (!step) return;
    void tick().then(() => {
      if (step === "welcome") nameInput?.focus();
      else if (field) roomInput?.focus();
      // the dialog itself, not the search: the list is read first
      else content?.focus();
    });
  });
  $effect(() => {
    if ($view.visible)
      return registerDialog(() => {
        if (owner.current()) owner.act("skip");
      });
  });
  const act = (action: OnboardingAction) => (event: Event) => {
    if (
      event.currentTarget instanceof HTMLElement &&
      event.currentTarget.isConnected
    )
      owner.act(action);
  };
  const people = (n: number) =>
    n === 1 ? t("1 pessoa") : t("{n} pessoas", { n });
  const features: readonly { icon: IconName; line: string }[] = [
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

<Dialog
  open={$view.visible}
  onOpenChange={(open) => {
    // Escape: this step is passed, as in the app.
    if (!open && owner.current() && $view.visible) owner.act("skip");
  }}
>
  <DialogContent
    bind:ref={content}
    data-onboarding
    data-onboarding-step={$view.step}
    closeButtonClassName="hidden"
    preventScroll={false}
    onInteractOutside={(event) => event.preventDefault()}
    onOpenAutoFocus={(event) => event.preventDefault()}
    class={[
      studioType,
      "flex max-h-[94dvh] flex-col gap-0 overflow-hidden bg-card backdrop-blur-none text-sm leading-6 text-foreground",
      $view.step === "rooms" ? "md:max-w-130" : "md:max-w-120",
    ].join(" ")}
  >
    <OnboardingBanner
      label={t("Passo {n} de 2", { n: $view.step === "welcome" ? 1 : 2 })}
    />
    {#if $view.step === "welcome"}
      <form
        id="onboarding-welcome"
        class="-mx-1 flex min-h-0 flex-col overflow-y-auto px-1 pb-1"
        onsubmit={(event) => {
          event.preventDefault();
          owner.act("continue");
        }}
      >
        <DialogHeader class="mt-6 gap-2.5 text-left md:text-left">
          <DialogTitle class="text-xl font-medium"
            >{t("Antes de começar")}</DialogTitle
          >
          <DialogDescription
            class="text-sm leading-[22px] text-muted-foreground"
            >{t(
              "Aqui você trabalha com seu time e com os agents. Cada projeto ganha uma sala, e seu Claude trabalha nela com você.",
            )}</DialogDescription
          >
        </DialogHeader>
        <ul class="m-0 mt-4 flex list-none flex-col p-0">
          {#each features as feature (feature.icon)}<li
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
            bind:ref={nameInput}
            value={$view.name}
            oninput={(event) => owner.editName(event.currentTarget.value)}
            placeholder={t("Nome e sobrenome")}
            autocomplete="name"
            maxlength={60}
            aria-invalid={nameBad && !!$view.name ? "true" : undefined}
            disabled={$view.busy}
          />
        </div>
        <div class="mt-4 flex flex-col gap-1.5">
          <Label for="onboarding-handle">{t("Seu @")}</Label>
          <Input
            id="onboarding-handle"
            value={$view.handle}
            oninput={(event) => owner.editHandle(event.currentTarget.value)}
            placeholder="ana-silva"
            autocomplete="off"
            autocapitalize="off"
            spellcheck={false}
            aria-invalid={$view.note ? "true" : undefined}
            aria-describedby="onboarding-handle-help"
            disabled={$view.busy}
          />
          <p
            id="onboarding-handle-help"
            role={$view.note ? "alert" : undefined}
            class={[
              "m-0 mt-0.5 text-xs leading-4",
              $view.note ? "text-destructive-text" : "text-muted-foreground",
            ]}
          >
            {#if $view.note === "taken"}{t("@{handle} já está em uso.", {
                handle: normalizeHandle($view.handle),
              })}{:else if $view.note === "reserved"}{t(
                "@{handle} é reservado pelo deco.chat.",
                { handle: normalizeHandle($view.handle) },
              )}{:else if $view.note === "invalid"}{t(
                "Use 2 a 24 letras, números, ponto, _ ou -.",
              )}{:else if handleOk.ok}{t(
                "Nas mensagens, te chamam de @{handle}. Esse @ é só seu.",
                { handle: handleOk.handle },
              )}{:else}{t(
                "É como te chamam nas mensagens. Esse @ é só seu.",
              )}{/if}
          </p>
        </div>
        {#if $view.error}<p
            role="alert"
            class="m-0 mt-2 text-xs leading-4 text-destructive-text"
          >
            {homeIssue(lang, $view.error, "Não deu para salvar.")}
          </p>{/if}
      </form>
      <DialogFooter class="mt-6 flex-row justify-end gap-2">
        <Button variant="ghost" disabled={$view.busy} onclick={act("skip")}
          >{t("Pular")}</Button
        >
        <Button
          type="submit"
          form="onboarding-welcome"
          disabled={nameBad || !handleOk.ok || $view.busy}
          >{$view.busy ? t("Salvando…") : t("Continuar")}</Button
        >
      </DialogFooter>
    {:else}
      <DialogHeader class="mt-6 gap-2.5 text-left md:text-left">
        <DialogTitle class="text-xl font-medium"
          >{hasOrg || $view.rooms === null
            ? t("Salas da sua empresa")
            : t("Sua primeira sala")}</DialogTitle
        >
        <DialogDescription class="text-sm leading-[22px] text-muted-foreground"
          >{#if $view.rooms === null}{t(
              "Carregando salas…",
            )}{:else if hasOrg}{t(
              "Quem tem e-mail @{domain} pode entrar nestas salas. Entre nas que fazem sentido pra você.",
              { domain: $view.domain },
            )}{:else}{t(
              "Conte o que é o projeto e com quem. Quem você citar recebe o convite.",
            )}{/if}</DialogDescription
        >
      </DialogHeader>
      {#if hasOrg}
        {#if ($view.rooms?.length ?? 0) >= ROOM_SEARCH_FROM}<Input
            class="mt-4 shrink-0"
            value={$view.search}
            oninput={(event) => owner.editSearch(event.currentTarget.value)}
            placeholder={t("Buscar sala")}
            aria-label={t("Buscar sala")}
          />{/if}
        {#if shown.length}<ul
            data-onboarding-rooms
            class="m-0 mt-1 flex min-h-0 max-h-130 list-none flex-col gap-1 overflow-y-auto overscroll-contain -mx-1 px-1 py-4 [mask-image:linear-gradient(to_bottom,transparent,black_1rem,black_calc(100%-1rem),transparent)]"
          >
            {#each shown as room (room.id)}{@const state = $view.joins[room.id]}
              {@const who = room.opened_by_name || room.opened_by}
              <CompanyRoomRow
                {room}
                lang={lang === "en" ? "en" : "pt"}
                hover={state !== "joined"}
                sub={who
                  ? `${people(room.people)} · ${t("aberta por {name}", { name: who })}`
                  : people(room.people)}
                failed={state === "failed"
                  ? t("Não deu para entrar na sala.")
                  : ""}
              >
                {#snippet action()}{#if state === "joined"}<span
                      data-onboarding-joined
                      class="flex shrink-0 items-center gap-1.5 pr-1 text-sm text-muted-foreground"
                      ><Icon icon="check" size={14} />{t("Na sala")}</span
                    >{:else}<Button
                      size="sm"
                      variant={state ? "outline" : "default"}
                      class="shrink-0"
                      disabled={state === "joining"}
                      onclick={() => owner.join(room.id)}
                      >{state === "joining"
                        ? t("Entrando…")
                        : state === "failed"
                          ? t("Tentar de novo")
                          : homeText(lang, "join")}</Button
                    >{/if}{/snippet}
              </CompanyRoomRow>{/each}
          </ul>{:else}<p class="m-0 py-6 text-xs text-muted-foreground">
            {t("Nenhuma sala com “{q}”.", { q: $view.search.trim() })}
          </p>{/if}
      {/if}
      {#if field}<div class="mt-4 flex flex-col gap-1.5">
          {#if hasOrg}<Label for="onboarding-room">{t("Criar uma sala")}</Label
            >{/if}
          <Textarea
            id="onboarding-room"
            bind:ref={roomInput}
            rows={2}
            value={draft.current.create}
            oninput={(event) => owner.editRoom(event.currentTarget.value)}
            aria-label={t("Sua primeira sala")}
            placeholder={t(
              "Ex.: viagem de avião pra SP com os dogs, eu e a Alexia",
            )}
            disabled={$creator.busy || !$view.creatorBinding}
            onkeydown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.isComposing
              ) {
                event.preventDefault();
                owner.act("continue");
              }
            }}
          />
        </div>{/if}
      {#if $view.error}<p
          role="alert"
          class="m-0 mt-2 text-xs leading-4 text-destructive-text"
        >
          {homeIssue(lang, $view.error, "Não deu para salvar.")}
        </p>{/if}
      <DialogFooter class="mt-6 flex-row justify-end gap-2">
        <Button variant="ghost" disabled={$view.busy} onclick={act("back")}
          >{t("Voltar")}</Button
        >
        {#if hasOrg && !$view.creating}<Button
            variant="outline"
            disabled={$view.busy}
            onclick={() => owner.openCreate()}>{t("Criar uma sala")}</Button
          >{/if}
        <Button disabled={$view.busy} onclick={act("continue")}
          >{roomsLabel}</Button
        >
      </DialogFooter>
    {/if}
  </DialogContent>
</Dialog>
