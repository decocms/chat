<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";
  import type { CallSession } from "../session";
  import type { MeetLink } from "./meetLink.svelte";

  /** The month's screen sharing is spent: open a Google Meet and send its link to the room. */
  let {
    meet,
    call,
    open,
    t,
  }: {
    meet: MeetLink;
    call: CallSession;
    open: (url: string) => void;
    t: Translate;
  } = $props();
  const openMeet = () => open("https://meet.new");
  const dismiss = () => call.dismissLimit();
  const sendOnEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter") meet.send();
  };
</script>

<div
  data-call-limit
  class="mx-3 mt-2 space-y-2 rounded-xl bg-card p-3 text-card-foreground"
>
  <p class="m-0 text-xs text-muted-foreground">
    {t("Limite de tela do mês atingido.")}
  </p>
  <div class="flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" onclick={openMeet}
      ><Icon icon="link-external-01" size={14} />{t(
        "Abrir Google Meet",
      )}</Button
    >
    <input
      type="text"
      inputmode="url"
      bind:value={meet.typed}
      placeholder="https://meet.google.com/…"
      aria-label={t("Link do Google Meet")}
      class="h-7 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onkeydown={sendOnEnter}
    />
    <Button
      size="sm"
      disabled={!meet.ready}
      class="disabled:cursor-not-allowed"
      onclick={meet.send}>{t("Enviar link")}</Button
    >
    <IconButton label={t("Fechar")} onclick={dismiss}
      ><Icon icon="x" size={14} /></IconButton
    >
  </div>
</div>
