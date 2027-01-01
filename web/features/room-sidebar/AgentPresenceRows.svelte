<script lang="ts">
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { MediaQuery } from "svelte/reactivity";
  import type { Presence } from "./model";
  import { presenceRows } from "./model";
  import PresenceCard from "./team/PresenceCard.svelte";
  import PresenceRow from "./team/PresenceRow.svelte";
  import HoverCard from "../../lib/components/HoverCard.svelte";
  let {
    presence,
    email,
    me,
    t,
    name,
    ago,
    locale = "pt-BR",
    surface = "sidebar",
    large = false,
  }: {
    presence: Presence;
    email: string;
    /** You: your rows are the room's list of your agents (shared/callable.ts), not the processes it sees. */
    me?: string;
    t: (text: string, vars?: Record<string, string | number>) => string;
    name: (email: string) => string;
    ago: (ts: number) => string;
    locale?: string;
    /** The surface the rows sit on: sets the status dot's ring and the row hover tint. */
    surface?: "sidebar" | "background";
    /** The members pane: rows sized to sit under its 32px faces, lined up with the name. */
    large?: boolean;
  } = $props();
  const rows = $derived(presenceRows(presence, email, me));
  /** Beside the row on a wide sidebar; above it in the phone sheet, where there is no room to the right. */
  const narrow = new MediaQuery(MOBILE_QUERY);
</script>

{#each rows as agent (agent.key)}
  {#snippet row(props: Record<string, unknown>)}<PresenceRow
      {...props}
      {agent}
      {surface}
      {large}
      {t}
      {ago}
    />{/snippet}
  <HoverCard side={narrow.current ? "top" : "right"} trigger={row}
    ><PresenceCard {agent} person={name(email)} {t} {ago} {locale} /></HoverCard
  >
{/each}
