<script lang="ts" module>
  import type { Ack } from "../../../shared/room";
  import type { Presence } from "./model";
  type AgentMarksProps = {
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
  };
  const NO_ACKS: readonly Ack[] = [];
</script>

<script lang="ts">
  import HoverCard from "../../lib/components/HoverCard.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import { roomAgentText } from "../agents/roomCopy";
  import TeamAgentsCard from "./TeamAgentsCard.svelte";
  import TeamChip from "./team/TeamChip.svelte";
  import { byActivity, chipLabel, teamMarks } from "./teamMarks";
  /**
   * A person's agents in Equipe, on the right of their row, as one chip (Pamela, mock "B" v3): the lead agent's mark
   * (the most active: working, then listening, then off) with one status dot, and a muted "+N" when there are more.
   * No chip without agents. Hover or focus opens "Agents de <Nome> · N" beside it (TeamAgentsCard); on a phone a tap
   * opens the same card as a bottom sheet. The card has no switch: on your own row (`onself`) a tap or click on the chip
   * opens "Seus agents" with their switches, as the row does (Gui: on a phone the card was a dead end for an agent
   * that is off).
   */
  const props: AgentMarksProps = $props();
  const lang = () => props.lang ?? "pt";
  const marks = $derived(
    byActivity(
      teamMarks(
        props.presence,
        props.acks ?? NO_ACKS,
        props.email,
        props.me,
        Date.now(),
      ),
    ),
  );
  let sheet = $state(false);
  const self = (event: MouseEvent) => {
    const chip = event.currentTarget as HTMLElement;
    props.onself?.(chip.closest<HTMLElement>("[data-person]") ?? chip);
  };
  const tap = (event: MouseEvent) => {
    if (props.onself) self(event);
    else sheet = true;
  };
  /** On a computer a click on your own chip also does what the hover card does with it. */
  const press = (trigger: Record<string, unknown>) => (event: MouseEvent) => {
    (trigger.onclick as ((event: MouseEvent) => void) | undefined)?.(event);
    self(event);
  };
</script>

{#snippet chip(trigger: Record<string, unknown>)}<TeamChip
    {...trigger}
    lead={marks[0]!}
    more={marks.length - 1}
    email={props.email}
    label={chipLabel(marks, props.person, lang())}
    phone={!!props.phone}
  />{/snippet}

{#snippet own(trigger: Record<string, unknown>)}{@render chip({
    ...trigger,
    onclick: press(trigger),
  })}{/snippet}

{#snippet card(inSheet: boolean)}<TeamAgentsCard
    {marks}
    person={props.person}
    mine={!!props.me && props.email === props.me}
    lang={lang()}
    ago={props.ago}
    sheet={inSheet}
  />{/snippet}

{#if marks.length}<span data-team-marks={props.email} class="flex shrink-0">
    {#if props.phone}{@render chip({ onclick: tap })}
      <Drawer bind:open={sheet}
        ><DrawerContent
          side="bottom"
          closeLabel={roomAgentText(lang(), "close")}
          data-team-agents-sheet={props.email}
          class="overflow-y-auto px-4 pt-1 pb-4 font-sans text-xs text-foreground"
          >{@render card(true)}</DrawerContent
        ></Drawer
      >{:else}<HoverCard
        side="left"
        trigger={props.onself ? own : chip}
        class="max-h-(--bits-tooltip-content-available-height) w-80 overflow-y-auto p-2"
        >{@render card(false)}</HoverCard
      >{/if}
  </span>{/if}
