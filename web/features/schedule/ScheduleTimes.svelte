<script lang="ts">
  import { untrack } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { hourOf, quickTimes, shortDate, zoneName } from "./times";
  /** The times of "Programar envio", in the place of the + menu's items. A time that is too near leaves by itself when
   *  the minute turns, so a press is never for a time in the past. */
  let {
    t,
    locale,
    onpick,
    oncustom,
    onback,
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    locale: string;
    onpick: (at: number, event: Event) => void;
    oncustom: (event: Event) => void;
    onback: () => void;
  } = $props();
  let now = $state(Date.now()),
    first = $state.raw<HTMLElement | null>(null);
  const start = () => {
    first?.parentElement
      ?.querySelector<HTMLButtonElement>("[data-schedule-at]")
      ?.focus();
    const timer = setInterval(() => (now = Date.now()), 5_000);
    return () => clearInterval(timer);
  };
  $effect(() => untrack(start));
  const times = $derived(quickTimes(now));
  const monday = $derived(new Date(now).getDay() === 1);
  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onback();
  };
  const pick = (at: number) => (event: Event) => onpick(at, event);
</script>

<p
  bind:this={first}
  data-schedule-zone
  class="m-0 px-2 pt-1.5 pb-1 text-xs text-muted-foreground"
>
  {zoneName(locale, now)}
</p>
{#each times as time (time.key)}<Button
    variant="menu"
    role="menuitem"
    data-schedule-at={time.at}
    {onkeydown}
    onclick={pick(time.at)}
    ><Icon icon="clock" />{t(
      time.key === "today"
        ? "Hoje"
        : time.key === "tomorrow"
          ? "Amanhã"
          : monday
            ? "Próxima segunda"
            : "Segunda",
    )}<small class="ml-auto pl-6 text-sm tabular-nums max-md:text-base"
      >{time.key === "monday"
        ? `${shortDate(time.at, now, locale)}, `
        : ""}{hourOf(time.at)}</small
    ></Button
  >{/each}<Button
  variant="menu"
  role="menuitem"
  data-schedule-custom
  {onkeydown}
  onclick={oncustom}><Icon icon="calendar" />{t("Escolher data e hora")}</Button
>
