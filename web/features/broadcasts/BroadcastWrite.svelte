<script lang="ts">
  import {
    BROADCAST_BODY_MAX,
    BROADCAST_TITLE_MAX,
  } from "../../../shared/broadcast";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import ToggleGroup from "../../lib/studio/ToggleGroup.svelte";
  import ToggleGroupItem from "../../lib/studio/ToggleGroupItem.svelte";
  import BroadcastDue from "./BroadcastDue.svelte";
  import BroadcastSend from "./BroadcastSend.svelte";
  import type { BroadcastDraft } from "./draft.svelte";
  import type { Copy } from "./model";
  import type { BroadcastSending } from "./sending.svelte";

  /**
   * Step 2, "Mensagem": title, text, Feito or Ciente, an optional due day. "Enviar" waits 5 s with "Desfazer" (only
   * the app knows about it), then sends once: the draft's client_id makes a retry return the first broadcast.
   */
  let {
    draft,
    sending,
    count,
    lang,
    t,
  }: {
    draft: BroadcastDraft;
    sending: BroadcastSending;
    count: number;
    lang: "pt" | "en";
    t: Copy;
  } = $props();
  const mode = () => draft.mode;
</script>

<div class="flex flex-col gap-1.5">
  <Label for="broadcast-title">{t("Título")}</Label>
  <Input
    id="broadcast-title"
    bind:value={draft.title}
    maxlength={BROADCAST_TITLE_MAX}
    disabled={sending.locked}
    placeholder={t("Ex.: Ligar o 2FA até sexta")}
  />
</div>
<div class="flex flex-col gap-1.5">
  <Label for="broadcast-body">{t("Mensagem")}</Label>
  <Textarea
    id="broadcast-body"
    bind:value={draft.body}
    rows={5}
    maxlength={BROADCAST_BODY_MAX}
    disabled={sending.locked}
    placeholder={t("O que cada pessoa precisa saber ou fazer")}
  />
</div>
<div class="flex flex-wrap items-center gap-3">
  <ToggleGroup
    type="single"
    variant="segmented"
    size="sm"
    aria-label={t("O que cada pessoa marca")}
    data-broadcast-mode={draft.mode}
    disabled={sending.locked}
    bind:value={mode, draft.setMode}
    ><ToggleGroupItem value="done" class="px-3 text-xs"
      >{t("Feito")}</ToggleGroupItem
    ><ToggleGroupItem value="ack" class="px-3 text-xs"
      >{t("Ciente")}</ToggleGroupItem
    ></ToggleGroup
  >
  <BroadcastDue
    bind:due={draft.due}
    bind:open={draft.dueOpen}
    locked={sending.locked}
    {lang}
    {t}
  />
</div>
<p class="m-0 text-xs text-muted-foreground">
  {draft.mode === "ack"
    ? t("Cada pessoa confirma com Ciente que leu.")
    : t("Cada pessoa marca Feito quando terminar.")}
  {t(
    "Cada uma recebe na DM com você e é avisada uma vez. As respostas ficam só entre vocês dois.",
  )}
</p>
<BroadcastSend {draft} {sending} {count} {t} />
