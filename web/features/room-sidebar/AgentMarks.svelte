<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import HoverCard from "../../lib/components/HoverCard.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { Ack } from "../../../shared/room";
  import { roomAgentText } from "../agents/roomCopy";
  import type { Presence } from "./model";
  import {
    PROVIDER_NAME,
    teamMarks,
    type TeamMark,
    type TeamMarkState,
  } from "./teamMarks";
  /**
   * A person's agents in Equipe, on the right of their row: one small mark each (its kind's tile), overlapped, with a
   * status dot (green listening, amber working, gray off or offline). Hover or focus (a tap on a phone) opens its card:
   * its @name and person, its client, and its status, model, machine and context. No switch here: your switches are in
   * "Seus agents" at the foot of the sidebar (Pamela, mock v3).
   */
  let {
    presence,
    acks = [],
    email,
    me,
    person,
    lang = "pt",
    ago,
  }: {
    presence: Presence;
    acks?: readonly Ack[];
    email: string;
    me?: string;
    /** The person's name, for the card's title. */
    person: string;
    lang?: "pt" | "en";
    ago: (ts: number) => string;
  } = $props();
  const text = (key: Parameters<typeof roomAgentText>[1]) =>
    roomAgentText(lang, key);
  const marks = $derived(teamMarks(presence, acks, email, me, Date.now()));
  const DOT: Record<TeamMarkState, string> = {
    listening: "bg-brand",
    working: "bg-warning",
    off: "bg-muted-foreground",
  };
  const status = (mark: TeamMark) =>
    mark.state === "working"
      ? text("stageWorking")
      : mark.state === "listening"
        ? text("rowListening")
        : !mark.on
          ? text("rowOff")
          : mark.seen_at
            ? text("footSeen").replace("{ago}", ago(mark.seen_at))
            : text("agentOffline");
  const title = (mark: TeamMark) =>
    `${mark.name ? `@${mark.name}` : PROVIDER_NAME[mark.provider]} · ${person}`;
</script>

{#snippet tile(mark: TeamMark, size: "sm" | "md")}<span
    class="relative inline-flex shrink-0"
    ><Avatar
      subject={{ kind: "agent", via: mark.via }}
      size="xs"
      class={cn(
        size === "sm"
          ? "size-5 rounded-md text-[0.625rem] ring-2 ring-background group-hover/member:ring-accent"
          : "size-7 text-xs",
        mark.state === "off" && size === "sm" && "opacity-70",
      )}
    /><span
      aria-hidden="true"
      data-team-mark-dot={mark.state}
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2",
        size === "sm"
          ? "ring-background group-hover/member:ring-accent"
          : "ring-popover",
        DOT[mark.state],
      )}
    ></span></span
  >{/snippet}

{#if marks.length}<span data-team-marks={email} class="flex shrink-0">
    <AvatarStack items={marks} key={(mark) => mark.key} size="sm">
      {#snippet face(mark)}
        {#snippet trigger(props: Record<string, unknown>)}<button
            {...props}
            type="button"
            data-team-mark={mark.state}
            data-agent-provider={mark.provider}
            aria-label={`${title(mark)} · ${status(mark)}`}
            class="flex cursor-default rounded-md border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >{@render tile(mark, "sm")}</button
          >{/snippet}
        <HoverCard side="left" {trigger}>
          <div data-team-mark-card class="flex min-w-0 items-center gap-2.5">
            {@render tile(mark, "md")}
            <span class="grid min-w-0">
              <span data-hover-title class="truncate font-medium"
                >{title(mark)}</span
              ><span class="truncate text-muted-foreground"
                >{PROVIDER_NAME[mark.provider]}</span
              >
            </span>
          </div>
          <dl
            class="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-t border-border pt-2.5"
          >
            <dt class="text-muted-foreground">{text("teamStatus")}</dt>
            <dd data-team-mark-status class="m-0 truncate text-right">
              {status(mark)}
            </dd>
            {#if mark.model}<dt class="text-muted-foreground">
                {text("teamModel")}
              </dt>
              <dd class="m-0 truncate text-right">
                {mark.model.replace(/^Claude\s+/i, "")}
              </dd>{/if}
            {#if mark.machine}<dt class="text-muted-foreground">
                {text("agentMachine")}
              </dt>
              <dd class="m-0 truncate text-right">{mark.machine}</dd>{/if}
            {#if mark.context !== null}<dt class="text-muted-foreground">
                {text("ctxContext")}
              </dt>
              <dd class="m-0 text-right tabular-nums">{mark.context}%</dd>{/if}
          </dl>
        </HoverCard>
      {/snippet}
    </AvatarStack>
  </span>{/if}
