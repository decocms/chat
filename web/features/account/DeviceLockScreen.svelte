<script lang="ts">
  import { Dialog } from "bits-ui";
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import type { DeviceLock } from "./device";
  import { say, type SettingsLanguage } from "./page/say";
  import { settingsText } from "./settings";
  let { owner, lang }: { owner: DeviceLock; lang: SettingsLanguage } = $props();
  const view = untrack(() => owner.state);
  let button = $state.raw<HTMLElement | null>(null);
  const stayLocked = (event: Event) => event.preventDefault();
  function focusButton(event: Event) {
    event.preventDefault();
    button?.focus();
  }
  const unlock = () => void owner.unlock();
</script>

<Dialog.Root open={$view.locked}>
  <Dialog.Portal>
    <Dialog.Content
      data-device-lock
      onEscapeKeydown={stayLocked}
      onInteractOutside={stayLocked}
      onOpenAutoFocus={focusButton}
      class="fixed inset-0 z-[9999] m-0 grid place-content-center justify-items-center gap-4 bg-background p-6 font-sans text-foreground outline-none"
    >
      <img
        src="/favicon.svg"
        width="64"
        height="64"
        alt=""
        class="rounded-control"
      />
      <Dialog.Title class="m-0 font-sans text-2xl font-semibold"
        >deco.chat</Dialog.Title
      >
      <Dialog.Description class="text-sm text-muted-foreground"
        >{say(
          lang,
          "Desbloqueie este aparelho para continuar.",
          "Unlock this device to continue.",
        )}</Dialog.Description
      >
      <Button
        bind:ref={button}
        disabled={$view.busy || !$view.supported}
        onclick={unlock}
        >{say(lang, "Desbloquear com Face ID", "Unlock with Face ID")}</Button
      >
      {#if !$view.supported}<p
          role="alert"
          class="text-sm text-destructive-text"
        >
          {settingsText(lang, "lockUnavailable")}
        </p>{/if}
      {#if $view.error}<p role="alert" class="text-sm text-destructive-text">
          {settingsText(lang, "unlockFailed")}
        </p>{/if}
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
