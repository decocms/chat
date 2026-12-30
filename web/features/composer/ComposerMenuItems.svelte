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
  let {
    t,
    close,
    allowed = () => true,
    onattach,
    ondictate,
    onmention,
    onroom,
    onpoll,
    schedule,
    before,
  }: {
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
    scheduleItem = $state<HTMLElement | null>(null);
  async function back() {
    times = false;
    await tick();
    scheduleItem?.focus();
  }
  const run = (event: Event, action: () => void) => {
    if (!allowed(event)) return;
    close();
    action();
  };
</script>

{#if times && schedule}<ScheduleTimes
    {t}
    locale={schedule.locale}
    onpick={(at, event) => run(event, () => schedule.pick(at))}
    oncustom={(event) => run(event, schedule.custom)}
    onback={() => void back()}
  />{:else}{@render before?.()}<Button
    variant="menu"
    role="menuitem"
    onclick={(event) => run(event, onattach)}
    ><Icon icon="paperclip" />{t("Anexar arquivo")}
    <small class="max-md:hidden">{t("ou Cmd+V")}</small></Button
  >{#if ondictate}<Button
      variant="menu"
      role="menuitem"
      data-composer-dictate
      onclick={(event) => run(event, ondictate)}
      ><Icon icon="microphone-01" />{t("Ditar texto")}</Button
    >{/if}{#if onmention}<Button
      variant="menu"
      role="menuitem"
      onclick={(event) => run(event, onmention)}
      ><Icon icon="at-sign" />{t("Mencionar alguém")}</Button
    >{/if}{#if onroom}<Button
      variant="menu"
      role="menuitem"
      onclick={(event) => run(event, onroom)}
      ><Icon icon="hash-02" />{t("Mencionar sala")}</Button
    >{/if}{#if onpoll}<Button
      variant="menu"
      role="menuitem"
      onclick={(event) => run(event, onpoll)}
      ><Icon icon="bar-chart-square-02" />{t("Criar votação")}</Button
    >{/if}{#if schedule}<Button
      bind:ref={scheduleItem}
      variant="menu"
      role="menuitem"
      data-composer-schedule={schedule.off
        ? "off"
        : schedule.list
          ? "list"
          : "times"}
      aria-haspopup={schedule.off || schedule.list ? undefined : "menu"}
      aria-disabled={schedule.off ? "true" : undefined}
      class="aria-disabled:cursor-default aria-disabled:text-subtle-foreground aria-disabled:hover:bg-transparent aria-disabled:hover:text-subtle-foreground aria-disabled:[&_svg]:text-subtle-foreground!"
      onclick={(event) => {
        if (schedule.off) return;
        if (schedule.list) run(event, schedule.list);
        else if (allowed(event)) times = true;
      }}
      ><Icon icon="clock" />{t(
        schedule.list ? "Ver programadas" : "Programar envio",
      )}{#if schedule.off}<small class="ml-auto pl-6 text-sm max-md:text-base"
          >{schedule.off}</small
        >{/if}</Button
    >{/if}{/if}
