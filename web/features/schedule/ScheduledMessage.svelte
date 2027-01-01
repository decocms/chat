<script lang="ts">
  import type { ScheduledItem } from "../../../shared/schedule";
  import type { ChatBridge } from "../../app/chatTypes";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import type { ScheduleDesk } from "./desk";
  import { upperFirst } from "./times";

  /** One scheduled message: its text (a press edits it), its time, "Enviar agora" and "Cancelar envio". */
  let {
    item,
    shown,
    when,
    busy,
    desk,
    t,
    onedit,
    oncancel,
  }: {
    item: ScheduledItem;
    /** The text as people read it. */
    shown: string;
    /** "amanhã, 09:00". */
    when: string;
    busy: boolean;
    desk: ScheduleDesk;
    t: ChatBridge["t"];
    onedit: () => void;
    oncancel: () => void;
  } = $props();
  const uid = $props.id();
  // Why, when "Enviar agora" cannot help.
  const why = () =>
    item.error === "thread_gone"
      ? t("a thread não existe mais")
      : item.error === "secret"
        ? t("parece ter um segredo")
        : "";
  const timeLabel = () => t("Mudar horário: {when}", { when });
  const retime = () => desk.open({ kind: "when", item });
  const sendNow = () => void desk.sendNow(item);
</script>

{#if item.state === "failed"}<p
    data-scheduled-failed
    class="m-0 mb-1 text-xs font-medium text-destructive-text"
  >
    {t("Não enviada")}{why() ? ` · ${why()}` : ""}
  </p>{/if}<button
  type="button"
  data-scheduled-edit
  title={t("Editar")}
  aria-labelledby={`${uid}-text`}
  class="group flex w-full cursor-pointer items-start gap-2 rounded-md border-0 bg-transparent p-0 text-left text-foreground focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 max-md:text-base max-md:leading-6"
  onclick={onedit}
  ><span
    id={`${uid}-text`}
    class="line-clamp-3 min-w-0 flex-1 break-words whitespace-pre-wrap"
    >{shown}</span
  ><Icon
    icon="pencil-01"
    size={16}
    class="mt-0.5 shrink-0 text-muted-foreground group-hover:text-foreground"
  /></button
>
<div class="mt-2.5 flex flex-wrap items-center gap-1 tabular-nums">
  <Button
    variant="outline"
    data-scheduled-time
    aria-label={timeLabel()}
    disabled={busy}
    onclick={retime}
    ><Icon icon="clock" class="text-muted-foreground" />{item.state === "failed"
      ? t("Mudar horário")
      : upperFirst(when)}</Button
  ><Button variant="ghost" data-scheduled-send disabled={busy} onclick={sendNow}
    >{t("Enviar agora")}</Button
  ><IconButton
    label={t("Cancelar envio")}
    size="icon"
    data-scheduled-cancel
    class="-mr-1.5 ml-auto text-muted-foreground max-md:size-11"
    disabled={busy}
    onclick={oncancel}><Icon icon="trash-01" size={16} /></IconButton
  >
</div>
