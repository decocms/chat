<script lang="ts">
  import Calendar from "../../../lib/studio/Calendar.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../../lib/studio/PopoverTrigger.svelte";
  import type { RowLook } from "../day/look";
  import ActionButton from "./ActionButton.svelte";
  import type { SnoozeMenu } from "./snooze.svelte";
  import SnoozeOption from "./SnoozeOption.svelte";
  /** S: "Adiar" and its menu. */
  let {
    menu,
    look,
    disabled,
  }: { menu: SnoozeMenu; look: RowLook; disabled: boolean } = $props();
  const t = $derived(look.words.t);
  const options = () => [t("Amanhã 9h"), t("Segunda 9h"), t("Escolher…")];
</script>

<Popover bind:open={menu.open}
  ><PopoverTrigger
    >{#snippet child({ props })}<ActionButton
        {...props}
        key="S"
        icon="clock"
        label={t("Adiar")}
        wide={look.wide}
        {disabled}
        class={look.wide ? "font-normal" : "font-medium"}
      />{/snippet}</PopoverTrigger
  ><PopoverContent
    align="start"
    side="top"
    class={menu.picking ? "flex w-auto flex-col p-1" : "flex w-56 flex-col p-1"}
    data-triage-snooze
    >{#if menu.picking}<Calendar
        mode="single"
        locale={look.lang === "en" ? "en-US" : "pt-BR"}
        initialFocus
        onSelect={menu.pick}
      />{:else}{#each options() as label, i (label)}<SnoozeOption
          option={i + 1}
          {label}
          wide={look.wide}
          onchoose={menu.choose}
        />{/each}{/if}</PopoverContent
  ></Popover
>
