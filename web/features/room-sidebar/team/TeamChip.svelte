<script lang="ts">
  import { cn } from "../../../lib/studio/cn";
  import TeamMarkTile from "../TeamMarkTile.svelte";
  import type { TeamMark } from "../teamMarks";
  /** The chip of a person's agents: the lead's mark and how many more. The hover card's attributes come in `rest`. */
  let {
    lead,
    more,
    email,
    label,
    phone,
    ...rest
  }: {
    lead: TeamMark;
    /** How many agents besides the lead. */
    more: number;
    email: string;
    label: string;
    /** A tap opens a sheet. */
    phone: boolean;
    onclick?: (event: MouseEvent) => void;
    [key: string]: unknown;
  } = $props();
</script>

<button
  {...rest}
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
>
