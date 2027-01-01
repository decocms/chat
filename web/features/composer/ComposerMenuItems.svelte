<script module lang="ts">
  /** What "Programar envio" does now: `off` says why it cannot, `list` opens the scheduled ones (an empty box). */
  export type ScheduleMenu = {
    locale: string;
    off?: string;
    list?: () => void;
    pick: (at: number) => void;
    custom: () => void;
  };
</script>

<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import ScheduleTimes from "../schedule/ScheduleTimes.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /**
   * The + menu of a chat box: attach a file, mention someone, create a poll.
   * The room's composer and the Home's ask box both show it; the ask puts its
   * own items first (`before`) and leaves out mention and poll: it isn't in a
   * room yet, so there's no one to mention and nowhere to vote. An item shows
   * only when its action is given. `allowed` fences a click before the menu
   * closes and the action runs.
   */
  const props: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    close: () => void;
    allowed?: (event: Event) => boolean;
    onattach: () => void;
    /** "Ditar texto": what you say goes into the field. None when the browser cannot dictate. */
    ondictate?: () => void;
    /** "Mencionar alguém" (@): the room's composer has it; the Home's ask doesn't. */
    onmention?: () => void;
    /** "Mencionar sala" (#): the room's composer has it; the Home's ask doesn't. */
    onroom?: () => void;
    /** "Criar votação": the room's composer has it; the Home's ask doesn't. */
    onpoll?: () => void;
    /** "Programar envio", the last one: the room's composer has it. */
    schedule?: ScheduleMenu;
    before?: Snippet;
  } = $props();
  let times = $state(false),
    scheduleItem = $state.raw<HTMLElement | null>(null);
  async function back() {
    times = false;
    await tick();
    scheduleItem?.focus();
  }
  const run = (event: Event, action: () => void) => {
    if (props.allowed && !props.allowed(event)) return;
    props.close();
    action();
  };
  const pick = (action: () => void) => (event: Event) => run(event, action);
  const goBack = () => void back();
  const pickTime = (at: number, event: Event) =>
    run(event, () => props.schedule?.pick(at));
  const pickCustom = (event: Event) =>
    run(event, () => props.schedule?.custom());
  function openSchedule(event: Event) {
    const { schedule } = props;
    if (!schedule || schedule.off) return;
    if (schedule.list) run(event, schedule.list);
    else if (!props.allowed || props.allowed(event)) times = true;
  }
</script>

{#if times && props.schedule}<ScheduleTimes
    t={props.t}
    locale={props.schedule.locale}
    onpick={pickTime}
    oncustom={pickCustom}
    onback={goBack}
  />{:else}{@render props.before?.()}<Button
    variant="menu"
    role="menuitem"
    onclick={pick(props.onattach)}
    ><Icon icon="paperclip" />{props.t("Anexar arquivo")}
    <small class="max-md:hidden">{props.t("ou Cmd+V")}</small></Button
  >{#if props.ondictate}<Button
      variant="menu"
      role="menuitem"
      data-composer-dictate
      onclick={pick(props.ondictate)}
      ><Icon icon="microphone-01" />{props.t("Ditar texto")}</Button
    >{/if}{#if props.onmention}<Button
      variant="menu"
      role="menuitem"
      onclick={pick(props.onmention)}
      ><Icon icon="at-sign" />{props.t("Mencionar alguém")}</Button
    >{/if}{#if props.onroom}<Button
      variant="menu"
      role="menuitem"
      onclick={pick(props.onroom)}
      ><Icon icon="hash-02" />{props.t("Mencionar sala")}</Button
    >{/if}{#if props.onpoll}<Button
      variant="menu"
      role="menuitem"
      onclick={pick(props.onpoll)}
      ><Icon icon="bar-chart-square-02" />{props.t("Criar votação")}</Button
    >{/if}{#if props.schedule}<Button
      bind:ref={scheduleItem}
      variant="menu"
      role="menuitem"
      data-composer-schedule={props.schedule.off
        ? "off"
        : props.schedule.list
          ? "list"
          : "times"}
      aria-haspopup={props.schedule.off || props.schedule.list
        ? undefined
        : "menu"}
      aria-disabled={props.schedule.off ? "true" : undefined}
      class="aria-disabled:cursor-default aria-disabled:text-subtle-foreground aria-disabled:hover:bg-transparent aria-disabled:hover:text-subtle-foreground aria-disabled:[&_svg]:text-subtle-foreground!"
      onclick={openSchedule}
      ><Icon icon="clock" />{props.t(
        props.schedule.list ? "Ver programadas" : "Programar envio",
      )}{#if props.schedule.off}<small
          class="ml-auto pl-6 text-sm max-md:text-base"
          >{props.schedule.off}</small
        >{/if}</Button
    >{/if}{/if}
