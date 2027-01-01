<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { BriefRow } from "../brief";
  import { ACTIONS, type RowLook } from "./look";
  import RowButton from "./RowButton.svelte";
  import RowFace from "./RowFace.svelte";
  import RowAction from "./RowAction.svelte";
  /** A row of "Precisa de você": its title, "what · since", and Concluir, Adiar and Dispensar. */
  const props: {
    row: Extract<BriefRow, { group: "needs" }>;
    look: RowLook;
    onconclude: (row: BriefRow) => void;
    onsnooze: (row: BriefRow) => void;
    ondismiss: (row: BriefRow) => void;
  } = $props();
  const row = $derived(props.row);
  const words = $derived(props.look.words);
  const t = $derived(words.t);
  /** The last line, with who wrote it; else the title, which can be cut. */
  const hint = () => {
    if (!row.line) return row.title;
    return row.who ? `${row.who}: ${row.line}` : row.line;
  };
  /** A decision that waits for more than a day. */
  const late = () => row.verb === "decide" && Date.now() - row.since > 864e5;
  const since = () => t("há {t}", { t: words.age(row.since) });
</script>

<li
  data-brief-need={row.key}
  class="group flex min-w-0 items-center hover:bg-accent/40 has-focus-visible:bg-accent/40"
>
  <RowButton
    data-brief-row={row.key}
    title={hint()}
    {...props.look.press.on(row)}
    ><RowFace {row} look={props.look}
      ><span
        class={[
          "flex min-w-0 items-center gap-1 truncate text-xs",
          late() ? "text-destructive-text" : "text-muted-foreground",
        ]}
        >{words.verb(row.verb)} · {since()}{#if row.back}<span
            class="text-muted-foreground">·</span
          ><span
            data-brief-back={row.back}
            class="inline-flex min-w-0 items-center gap-1 truncate rounded-full bg-link/15 px-1.5 text-[11px] leading-4 text-link"
            ><Icon icon="reverse-left" size={11} />{props.look.wide
              ? `${t("voltou")}: ${words.back(row.back)}`
              : t("voltou")}</span
          >{/if}</span
      ></RowFace
    ></RowButton
  ><span class={ACTIONS}
    ><RowAction
      {row}
      label={t("Concluir (E)")}
      icon="check"
      good
      data-brief-need-conclude={row.key}
      run={props.onconclude}
    /><RowAction
      {row}
      label={t("Adiar até amanhã 9h (S)")}
      icon="clock"
      data-brief-need-snooze={row.key}
      run={props.onsnooze}
    /><RowAction
      {row}
      label={t("Dispensar até precisar de você (D)")}
      icon="bell-off-01"
      data-brief-need-dismiss={row.key}
      run={props.ondismiss}
    /></span
  >
</li>
