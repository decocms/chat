<script lang="ts">
  import { parseDate, type DateValue } from "@internationalized/date";
  import Button from "../../lib/studio/Button.svelte";
  import Calendar from "../../lib/studio/Calendar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { today, type Copy } from "./model";
  import { dueButtonText } from "./words";

  /** The optional due day: a calendar from today on, and the × that takes the day out. */
  let {
    due = $bindable(),
    open = $bindable(false),
    locked,
    lang,
    t,
  }: {
    /** YYYY-MM-DD. */
    due: string | null;
    open?: boolean;
    locked: boolean;
    lang: "pt" | "en";
    t: Copy;
  } = $props();
  const first = parseDate(today());
  const selected = $derived(due ? parseDate(due) : undefined);
  const past = (date: DateValue) => date.compare(first) < 0;
  const pick = (picked: DateValue | undefined) => {
    due = picked ? picked.toString() : null;
    open = false;
  };
  const clear = () => {
    due = null;
  };
</script>

<div class="flex items-center gap-1">
  <Popover bind:open>
    <PopoverTrigger>
      {#snippet child({ props })}<Button
          {...props}
          variant="outline"
          size="sm"
          data-broadcast-due={due ?? ""}
          disabled={locked}
          ><Icon icon="calendar" />{dueButtonText(due, lang, t)}</Button
        >{/snippet}
    </PopoverTrigger>
    <PopoverContent class="w-auto p-0" align="start">
      <Calendar
        mode="single"
        {selected}
        locale={lang === "en" ? "en-US" : "pt-BR"}
        disabled={past}
        onSelect={pick}
      />
    </PopoverContent>
  </Popover>
  {#if due}<IconButton
      size="icon-xs"
      variant="ghost"
      label={t("Tirar o prazo")}
      disabled={locked}
      onclick={clear}><Icon icon="x" /></IconButton
    >{/if}
</div>
