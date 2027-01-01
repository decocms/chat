<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { roomsOnly, switcherDms } from "../home/model";
  import type { AppNavigationSession } from "./controller";
  import RoomSwitcher from "./RoomSwitcher.svelte";
  /** Phones: the bar starts with "Início ▾" (the ▾ opens every room), or with only the back of a page (`onback`). */
  let {
    controller,
    lang,
    onback,
    ref = $bindable(null),
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    onback?: () => void;
    ref?: HTMLElement | null;
  } = $props();
  const {
    personal: { state: personal, facts },
    state: nav,
  } = $derived(controller);
  const { me, now } = $derived(personal.current);
  /** The list of every room is open. */
  let switcher = $state(false);
  const openSwitcher = () => {
    switcher = true;
  };
  const back = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) onback?.();
  };
</script>

{#if onback}<IconButton
    bind:ref
    label={homeText(lang, "back")}
    data-phone-back
    size="icon"
    class="size-10 rounded-full md:hidden"
    onclick={back}><Icon icon="arrow-left" size={20} /></IconButton
  >{:else}<Button
    bind:ref
    variant="ghost"
    data-room-switcher
    aria-haspopup="dialog"
    aria-expanded={switcher}
    class="min-w-0 flex-1 justify-start gap-1 px-2 text-base font-semibold md:hidden"
    onclick={openSwitcher}
    ><span class="truncate">{homeText(lang, "startTitle")}</span><Icon
      icon="chevron-down"
      class="shrink-0 text-muted-foreground"
    /></Button
  >{/if}
{#if me}<RoomSwitcher
    bind:open={switcher}
    rooms={roomsOnly(me.books)}
    dms={switcherDms(me)}
    facts={facts.current}
    {now}
    current={$nav.roomId}
    {lang}
    onhome={controller.callbacks.home}
    onnavigate={controller.callbacks.navigate}
  />{/if}
