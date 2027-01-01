<script lang="ts">
  import type { RowLook } from "../day/look";
  import ActionButton from "./ActionButton.svelte";
  import type { TriageScreen } from "./screen.svelte";
  import SnoozeButton from "./SnoozeButton.svelte";
  /** Concluir, Adiar, Responder, Dispensar and Manter aberta, each off when the item does not let you. */
  let { screen, look }: { screen: TriageScreen; look: RowLook } = $props();
  const t = $derived(look.words.t);
  const wide = $derived(look.wide);
  /** M is for what looks done: elsewhere it shows, off, with why. */
  const keepHint = () =>
    screen.row?.group === "done"
      ? t("Manter aberta (M)")
      : t("M só vale para o que parece concluída");
</script>

{#snippet keep(label: string, look?: string)}<ActionButton
    key="M"
    icon="x"
    {label}
    {wide}
    aria-label={keepHint()}
    disabled={!screen.canKeep}
    class={look}
    onclick={screen.keep}
  />{/snippet}

<ActionButton
  key="E"
  icon="check"
  label={t("Concluir")}
  {wide}
  disabled={!screen.can("done")}
  onclick={screen.conclude}
/>
<SnoozeButton menu={screen.snooze} {look} disabled={!screen.can("snoozed")} />
<ActionButton
  key="R"
  icon="corner-down-right"
  label={t("Responder")}
  {wide}
  disabled={!screen.canReply}
  onclick={screen.answer}
/>
<ActionButton
  key="D"
  icon="bell-off-01"
  label={t("Dispensar")}
  {wide}
  disabled={!screen.can("dismissed")}
  title={wide
    ? t("Sai do seu Inbox e volta quando alguém precisar de você")
    : undefined}
  onclick={screen.dismiss}
/>
{#if wide}<span title={keepHint()} class="inline-flex"
    >{@render keep(
      t("Manter aberta"),
      "font-normal text-muted-foreground",
    )}</span
  >{:else}{@render keep(t("Manter"))}{/if}
