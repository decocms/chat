<script lang="ts">
  import HoverCard from "../../lib/components/HoverCard.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { Ack } from "../../../shared/room";
  import { roomAgentText } from "../agents/roomCopy";
  import type { Presence } from "./model";
  import TeamAgentsCard from "./TeamAgentsCard.svelte";
  import TeamMarkTile from "./TeamMarkTile.svelte";
  import {
    byActivity,
    markStatus,
    PROVIDER_NAME,
    teamMarks,
  } from "./teamMarks";
  /**
   * A person's agents in Equipe, on the right of their row, as one chip (Pamela, mock "B" v3): the lead agent's mark
   * (the most active: working, then listening, then off) with one status dot, and a muted "+N" when there are more.
   * No chip without agents. Hover or focus opens "Agents de <Nome> · N" beside it (TeamAgentsCard); on a phone a tap
   * opens the same card as a bottom sheet. The card has no switch: on your own row (`onself`) a tap or click on the chip
   * opens "Seus agents" with their switches, as the row does (Gui: on a phone the card was a dead end for an agent
   * that is off).
   */
  let {
    presence,
    acks = [],
    email,
    me,
    person,
    lang = "pt",
    ago,
    phone = false,
    onself,
  }: {
    presence: Presence;
    acks?: readonly Ack[];
    email: string;
    me?: string;
    /** The person's name, for the card's title. */
    person: string;
    lang?: "pt" | "en";
    ago: (ts: number) => string;
    /** A phone: a tap opens the card as a bottom sheet. */
    phone?: boolean;
    /** Your own row: the chip opens your agents with their switches (`anchor`: the row), not the card. */
    onself?: (anchor: HTMLElement) => void;
  } = $props();
  const self = (event: MouseEvent) => {
    const chip = event.currentTarget as HTMLElement;
    onself?.(chip.closest<HTMLElement>("[data-person]") ?? chip);
  };
  const marks = $derived(
    byActivity(teamMarks(presence, acks, email, me, Date.now())),
  );
  const lead = $derived(marks[0]);
  const more = $derived(marks.length - 1);
  let sheet = $state(false);
  const label = $derived(
    lead
      ? [
          roomAgentText(lang, "teamAgentsOf").replace("{person}", person),
          String(marks.length),
          `${lead.name ? `@${lead.name}` : PROVIDER_NAME[lead.provider]} ${markStatus(lead, lang)}`,
        ].join(" · ")
      : "",
  );
</script>

{#snippet chip(props: Record<string, unknown>)}<button
    {...props}
    type="button"
    data-team-chip={email}
    data-team-mark={lead.state}
    data-agent-provider={lead.provider}
    data-team-chip-more={more || undefined}
    aria-label={label}
    aria-haspopup={phone ? "dialog" : undefined}
    class={cn(
      "flex h-7 shrink-0 cursor-default items-center gap-1 rounded-md border border-transparent bg-transparent px-1 font-sans transition-colors duration-150 hover:border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
      more && "border-border pr-1.5",
      phone && "cursor-pointer",
    )}
    ><TeamMarkTile mark={lead} size="sm" />{#if more}<span
        class="text-xs tabular-nums text-muted-foreground">+{more}</span
      >{/if}</button
  >{/snippet}

{#snippet desk(props: Record<string, unknown>)}{@render chip({
    ...props,
    onclick: (event: MouseEvent) => {
      (props.onclick as ((event: MouseEvent) => void) | undefined)?.(event);
      self(event);
    },
  })}{/snippet}

{#snippet card(inSheet: boolean)}<TeamAgentsCard
    {marks}
    {person}
    mine={!!me && email === me}
    {lang}
    {ago}
    sheet={inSheet}
  />{/snippet}

{#if lead}<span data-team-marks={email} class="flex shrink-0">
    {#if phone}{@render chip({
        onclick: (event: MouseEvent) => (onself ? self(event) : (sheet = true)),
      })}
      <Drawer bind:open={sheet}
        ><DrawerContent
          side="bottom"
          closeLabel={roomAgentText(lang, "close")}
          data-team-agents-sheet={email}
          class="overflow-y-auto px-4 pt-1 pb-4 font-sans text-xs text-foreground"
          >{@render card(true)}</DrawerContent
        ></Drawer
      >{:else}<HoverCard
        side="left"
        trigger={onself ? desk : chip}
        class="max-h-(--bits-tooltip-content-available-height) w-80 overflow-y-auto p-2"
        >{@render card(false)}</HoverCard
      >{/if}
  </span>{/if}
