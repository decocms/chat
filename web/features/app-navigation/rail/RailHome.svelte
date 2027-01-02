<script lang="ts">
  import { badge } from "../../../../shared/state/select";
  import { cn } from "../../../lib/studio/cn";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import RailCube from "../../home/RailCube.svelte";
  import { RAIL_COUNT_AT } from "../../rooms/railBadges";
  import StateBadge from "../../waits/StateBadge.svelte";
  import { agentsWorking, atHome } from "./place";
  import type { AppNavigationSession } from "../controller";
  import RailButton from "../RailButton.svelte";
  /** The cube opens the smart Inbox, or the last DM on a computer (services.ts `cube`); with no smart Inbox, the Home
   *  (Início; Gimenes's Inbox v3). It carries what waits on you in the Inbox (Gimenes #3967), and turns while an agent
   *  works. */
  let {
    controller,
    lang,
    named,
    inInbox,
    ref = $bindable(null),
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    named: boolean;
    /** The Inbox is the open place, a thread beside its list. */
    inInbox: boolean;
    ref?: HTMLButtonElement | null;
  } = $props();
  const {
    callbacks,
    personal: { state: personal, facts },
    state: nav,
  } = $derived(controller);
  const current = () =>
    inInbox ||
    atHome(personal.current.me, nav.current.roomId, !!callbacks.smartInbox);
  const working = $derived(
    agentsWorking(personal.current.me, personal.current.now),
  );
  const name = () =>
    callbacks.smartInbox ? "Inbox" : homeText(lang, "startTitle");
  const home = () => callbacks.home();
  function open(event: MouseEvent & { currentTarget: HTMLElement }) {
    if (!event.currentTarget.isConnected) return;
    // The smart Inbox's first open makes the room: if it fails, the Home opens. On a computer, out of your DMs, the cube
    // reopens the DM you had open last (services.ts `cube`).
    if (callbacks.smartInbox)
      void (callbacks.cube ?? callbacks.smartInbox)().catch(home);
    else home();
  }
</script>

{#snippet inboxCount()}<StateBadge
    input={{ count: badge(facts.current, "threads") }}
    {lang}
    size="tray"
    class={cn("pointer-events-none", RAIL_COUNT_AT)}
  />{/snippet}

<!-- Desktop: the logo sits in a band as tall as a room's header; the divider below it keeps 8px above and below (mock "rail-ajuste", A). -->
<span class="max-md:hidden md:flex md:h-[51px] md:shrink-0 md:items-center"
  ><span class={cn("relative flex", named && "w-full")} data-tour="inbox"
    ><RailButton
      bind:ref
      label={working
        ? `${name()} · ${homeText(lang, "agentsWorking")}`
        : name()}
      name={named ? name() : undefined}
      current={current()}
      onclick={open}
      badge={inboxCount}><RailCube {working} /></RailButton
    ></span
  ></span
>
