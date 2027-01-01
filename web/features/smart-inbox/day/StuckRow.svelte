<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import type { BriefRow } from "../brief";
  import type { RowLook } from "./look";
  import RowButton from "./RowButton.svelte";
  import RowFace from "./RowFace.svelte";
  import RemindConfirm from "./RemindConfirm.svelte";
  import type { Reminder } from "./reminder.svelte";
  /** A row of "Paradas": its title, who it waits for, and "Lembrar" with its confirm. */
  const props: {
    row: Extract<BriefRow, { group: "stuck" }>;
    look: RowLook;
    reminder: Reminder;
    onopen: (row: BriefRow) => void;
  } = $props();
  const row = $derived(props.row);
  const words = $derived(props.look.words);
  const asking = $derived(props.reminder.asking === row.key);
  const waits = () =>
    row.who ? `${words.t("espera {name}", { name: row.who.name })} · ` : "";
  const since = () => words.t("há {t}", { t: words.age(row.since) });
  const open = () => props.onopen(row);
  const ask = () => props.reminder.ask(row.key);
  const send = () => void props.reminder.send(row, words.remind(row));
</script>

<li data-brief-stuck={row.key}>
  <div class="flex min-w-0 items-center hover:bg-accent/40">
    <RowButton onclick={open}
      ><RowFace {row} look={props.look}
        ><span class="truncate text-xs text-muted-foreground"
          >{waits()}{since()}</span
        ></RowFace
      ></RowButton
    >{#if row.who && !asking}<span class="shrink-0 pr-3"
        ><Button
          variant="outline"
          size="xs"
          data-brief-remind={row.key}
          onclick={ask}>{words.t("Lembrar")}</Button
        ></span
      >{/if}
  </div>
  {#if asking}<RemindConfirm
      text={words.remind(row)}
      sending={props.reminder.sending}
      t={words.t}
      oncancel={props.reminder.cancel}
      onsend={send}
    />{/if}
</li>
