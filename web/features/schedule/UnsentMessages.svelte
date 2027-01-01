<script lang="ts">
  import type { ScheduledItem } from "../../../shared/schedule";
  import { flatText } from "../../../shared/inline/flatten";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { copyChatText } from "../chat/clipboard";
  import { snackbar } from "../snackbar/store";
  /** You lost the room and a message was waiting there: it was not sent, and its text is yours to take (RoomStatus). */
  let {
    t,
    items,
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    items: readonly ScheduledItem[];
  } = $props();
  let copied = $state<string | null>(null),
    timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => clearTimeout(timer);
  $effect(() => stop);
  async function copy(item: ScheduledItem) {
    try {
      await copyChatText(flatText(item.text));
      copied = item.id;
      clearTimeout(timer);
      timer = setTimeout(() => (copied = null), 2_500);
    } catch (error) {
      snackbar.fail(error, "Não deu para copiar.");
    }
  }
  const copyOf = (item: ScheduledItem) => () => void copy(item);
</script>

{#each items as item (item.id)}<div
    data-schedule-unsent={item.id}
    class="w-full max-w-100 self-center rounded-xl bg-muted/50 px-4 py-3.5 text-left"
  >
    <p class="m-0 mb-1 text-xs font-medium text-destructive-text">
      {t("Mensagem programada não enviada")}
    </p>
    <p class="m-0 break-words whitespace-pre-wrap">{flatText(item.text)}</p>
    <Button variant="outline" class="mt-3" onclick={copyOf(item)}
      ><Icon icon={copied === item.id ? "check" : "copy-01"} />{t(
        copied === item.id ? "Copiado" : "Copiar texto",
      )}</Button
    >
  </div>{/each}
